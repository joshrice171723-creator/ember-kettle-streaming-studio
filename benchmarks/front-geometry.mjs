import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import vm from "node:vm";
import path from "node:path";
import { createDeformer } from "../live2d-work/preview/deform.mjs";
import { neutralPose } from "../live2d-work/preview/tracking.mjs";

const input = process.argv[2], output = process.argv[3];
if (!input || !output) throw new Error("Supply the pose-render report and an output JSON path.");
const report = JSON.parse(await readFile(path.resolve(input), "utf8"));
const sdk = path.join(process.env.LOCALAPPDATA, "WoW Broadcast/Live2D/CubismCore.js");
const context = vm.createContext({ console, setTimeout, clearTimeout, atob });
vm.runInContext(await readFile(sdk, "utf8"), context);
const api = context.Live2DCubismCore;
for (let attempt = 0; ; attempt++) {
  try { api.Version.csmGetVersion(); break; } catch (error) {
    if (attempt >= 100) throw error;
    await wait(20);
  }
}
const bytes = await readFile(new URL("../live2d-work/runtime/Ember Kettle/Ember Kettle.moc3", import.meta.url));
const moc = api.Moc.fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const model = api.Model.fromMoc(moc);
model.update();
const { drawables, parameters } = model;
const core = {
  getDrawableVertices: index => drawables.vertexPositions[index],
  getDrawableDynamicFlagVertexPositionsDidChange: () => false,
  getDrawableOpacity: index => drawables.opacities[index],
  getDrawableId: index => drawables.ids[index], getDrawableCount: () => drawables.count,
  getDrawableIndex: id => drawables.ids.indexOf(id),
};
const rest = Array.from({ length: drawables.count }, (_, index) => drawables.vertexPositions[index].slice());
const deformer = createDeformer(core);
const faceIndex = core.getDrawableIndex("Face_Skin_and_Beard");
const lipsIndex = core.getDrawableIndex("Neutral_Lips");
assert.ok(faceIndex >= 0 && lipsIndex >= 0);

function boundsCenter(vertices) {
  const xs = [], ys = [];
  for (let i = 0; i < vertices.length; i += 2) { xs.push(vertices[i]); ys.push(vertices[i + 1]); }
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}
function nearest(vertices, x, y) {
  let best = Infinity, found = 0;
  for (let i = 0; i < vertices.length; i += 2) {
    const distance = (vertices[i] - x) ** 2 + (vertices[i + 1] - y) ** 2;
    if (distance < best) { best = distance; found = i; }
  }
  return found;
}
function area(vertices, a, b, c) {
  return (vertices[b * 2] - vertices[a * 2]) * (vertices[c * 2 + 1] - vertices[a * 2 + 1]) -
    (vertices[b * 2 + 1] - vertices[a * 2 + 1]) * (vertices[c * 2] - vertices[a * 2]);
}
function distance(vertices, a, b) { return Math.hypot(vertices[a] - vertices[b], vertices[a + 1] - vertices[b + 1]); }
const [lipX, lipY] = boundsCenter(rest[lipsIndex]);
const lip = nearest(rest[faceIndex], lipX, lipY);
const chin = nearest(rest[faceIndex], lipX, lipY - .06);
const restLength = distance(rest[faceIndex], lip, chin);
assert.ok(restLength > .01);

const headPart = name => !["Shirt_and_Waistcoat", "Sleeve_L", "Sleeve_R", "Neck_and_Chest_Underpaint", "Chain", "Pendant"].includes(name);
const rows = [];
try {
  for (const [sampleIndex, frame] of report.frames.entries()) {
    const pose = { ...neutralPose, ...frame.renderedPose };
    for (const [id, value] of Object.entries(pose)) {
      const index = parameters.ids.indexOf(id);
      if (index >= 0 && parameters.keyCounts[index] > 1) {
        parameters.values[index] = Math.max(parameters.minimumValues[index], Math.min(parameters.maximumValues[index], value));
      }
    }
    model.update();
    let captured;
    for (let tick = 0; tick < 90; tick++) {
      deformer.render(pose, sampleIndex * 5000 + tick * 1000 / 60, () => {
        if (tick === 89) captured = Array.from({ length: drawables.count }, (_, index) => core.getDrawableVertices(index).slice());
      }, frame.projection, "head");
    }
    assert.ok(captured, "The front head was not rendered for " + frame.name);
    const parts = [];
    for (let index = 0; index < drawables.count; index++) {
      const name = drawables.ids[index];
      if (!headPart(name)) continue;
      const triangles = drawables.indices[index];
      let tested = 0, inverted = 0, minimumAreaRatio = Infinity;
      for (let i = 0; i < triangles.length; i += 3) {
        const ids = [triangles[i], triangles[i + 1], triangles[i + 2]];
        const original = area(rest[index], ...ids);
        if (Math.abs(original) < 1e-10) continue;
        const ratio = area(captured[index], ...ids) / original;
        tested++;
        if (ratio <= 0) inverted++;
        minimumAreaRatio = Math.min(minimumAreaRatio, ratio);
      }
      parts.push({ name, tested, inverted, minimumAreaRatio: tested ? minimumAreaRatio : null });
    }
    rows.push({ name: frame.name, input: frame.input, renderedPose: frame.renderedPose,
      frontHeadOpacity: frame.projection.head, frontBodyOpacity: frame.projection.body,
      lowerFaceLengthRatio: distance(captured[faceIndex], lip, chin) / restLength,
      invertedTriangles: parts.reduce((sum, part) => sum + part.inverted, 0), parts });
  }
} finally { model.release(); moc._release(); }
const result = { scope: "Synthetic front Cubism meshes in held poses. All mesh triangles are counted.",
  limitations: ["Transparent or masked triangles are included, so inversion counts are not a visible-quality score.",
    "The lip and chin are nearest mesh points, not manually labelled anatomy.",
    "The source video does not contain the user's face or measured model parameters."],
  samples: { lip: [rest[faceIndex][lip], rest[faceIndex][lip + 1]], chin: [rest[faceIndex][chin], rest[faceIndex][chin + 1]], restLength }, rows };
await writeFile(path.resolve(output), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ poses: rows.length, totalInverted: rows.reduce((sum, row) => sum + row.invertedTriangles, 0),
  minimumLowerFaceRatio: Math.min(...rows.map(row => row.lowerFaceLengthRatio)),
  maximumInvertedInPose: Math.max(...rows.map(row => row.invertedTriangles)) }));
