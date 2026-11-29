import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { neutralPose } from "../live2d-work/preview/tracking.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const preview = path.join(root, "live2d-work/preview");
const artwork = path.join(root, "live2d-work/runtime/Ember Kettle/turns");
const manifest = JSON.parse(await readFile(path.join(artwork, "artwork.json"), "utf8"));
const sharp = createRequire(path.join(root, "live2d-work/tools/package.json"))("sharp");

class Container { children = []; addChild(item) { this.children.push(item); return item; } }
class Texture {
  constructor(baseTexture, rectangle) { this.baseTexture = baseTexture; this.rectangle = rectangle; }
  static from(url) { return { valid: true, url, baseTexture: {} }; }
}
class Mesh {
  constructor(texture, vertices, uvs, indices) { Object.assign(this, { texture, vertices, uvs, indices, rest: vertices.slice() }); }
}
class Graphics { clear() {} }
class Filter { constructor(vertex, fragment, uniforms) { this.uniforms = uniforms; } }
class Rectangle { constructor(...values) { this.values = values; } }
const PIXI = { Container, Texture, SimpleMesh: Mesh, Graphics, Filter, Rectangle };
globalThis.fetch = async () => ({ ok: true, json: async () => manifest });
const images = new Map(await Promise.all(manifest.views.map(async view => [view.id,
  await sharp(path.join(artwork, view.id + "-body.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true })])));

function area(vertices, a, b, c) {
  return (vertices[b * 2] - vertices[a * 2]) * (vertices[c * 2 + 1] - vertices[a * 2 + 1]) -
    (vertices[b * 2 + 1] - vertices[a * 2 + 1]) * (vertices[c * 2] - vertices[a * 2]);
}
function nearest(vertices, x, y) {
  let found = 0, best = Infinity;
  for (let i = 0; i < vertices.length; i += 2) {
    const distance = (vertices[i] - x) ** 2 + (vertices[i + 1] - y) ** 2;
    if (distance < best) { found = i; best = distance; }
  }
  return found;
}
function measure(mesh, view) {
  const image = images.get(view.id), [x0, y0, width, height] = view.body;
  const inverted = [];
  let paintedTriangles = 0, minimumAreaRatio = Infinity;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = Array.from(mesh.indices.subarray(i, i + 3));
    const x = ids.reduce((sum, id) => sum + mesh.rest[id * 2], 0) / 3;
    const y = ids.reduce((sum, id) => sum + mesh.rest[id * 2 + 1], 0) / 3;
    const px = Math.round(x - x0), py = Math.round(y - y0);
    if (px < 0 || py < 0 || px >= image.info.width || py >= image.info.height ||
        image.data[(py * image.info.width + px) * 4 + 3] < 128) continue;
    const ratio = area(mesh.vertices, ...ids) / area(mesh.rest, ...ids);
    paintedTriangles++;
    minimumAreaRatio = Math.min(minimumAreaRatio, ratio);
    if (ratio <= 0) inverted.push(i / 3);
  }
  const point = nearest(mesh.rest, x0 + width * .5, y0 + height * .22);
  return { paintedTriangles, inverted, minimumAreaRatio,
    shoulderProbe: { rest: [mesh.rest[point], mesh.rest[point + 1]],
      posed: [mesh.vertices[point], mesh.vertices[point + 1]] } };
}

const shoulderPoses = [
  ["rest", 0, 0], ["left", .65, 0], ["right", 0, .65],
  ["both", .65, .65], ["opposed", .5, -.5], ["full", 1, 1], ["opposed-full", 1, -1],
];
async function inspect(file) {
  const source = await readFile(file, "utf8");
  const rewritten = source.replace(/from "\.\/(.*?)"/g,
    (_, name) => "from " + JSON.stringify(pathToFileURL(path.join(preview, name)).href));
  const { loadProfiles } = await import("data:text/javascript;base64," + Buffer.from(rewritten).toString("base64"));
  const rows = [];
  for (const body of [-90, -45, 45, 90]) for (const [name, left, right] of shoulderPoses) {
    const rig = await loadProfiles(PIXI);
    const pose = { ...neutralPose, ParamAngleX: body, ParamBodyAngleX: body / 9,
      ParamShoulderLeft: left, ParamShoulderRight: right };
    let projection;
    for (let frame = 0; frame < 90; frame++) projection = rig.render(pose, frame * 1000 / 60);
    for (const layer of rig.bodyLayer.children) {
      if (!layer.visible) continue;
      const mesh = layer.children[0], id = path.basename(mesh.texture.url, "-body.png");
      rows.push({ name: `b${body}_${name}`, view: id, projection, ...measure(mesh, manifest.views.find(view => view.id === id)) });
    }
  }
  return { sourceSha256: createHash("sha256").update(source).digest("hex"), rows };
}

const candidate = process.argv[2], output = process.argv[3];
if (!candidate || !output) throw new Error("Supply a candidate profile module and output JSON path.");
const baseline = await inspect(path.join(preview, "profiles.mjs"));
const proposed = await inspect(path.resolve(candidate));
assert.equal(baseline.rows.length, proposed.rows.length);
let newlyInverted = 0;
for (let i = 0; i < baseline.rows.length; i++) {
  const before = baseline.rows[i], after = proposed.rows[i];
  assert.equal(before.name + before.view, after.name + after.view);
  assert.ok(before.paintedTriangles > 0 && after.paintedTriangles > 0);
  newlyInverted += after.inverted.filter(index => !before.inverted.includes(index)).length;
}
const report = { scope: "Paint-alpha-filtered profile body mesh triangles in held shoulder poses.",
  limitations: ["This does not evaluate front Cubism meshes, live tracking, animation timing, or visual quality.",
    "The shoulder point is a grid probe, not a labelled anatomical landmark."],
  baseline, proposed, newlyInverted };
await writeFile(path.resolve(output), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ rows: baseline.rows.length, newlyInverted,
  minimumAreaRatio: [Math.min(...baseline.rows.map(row => row.minimumAreaRatio)),
    Math.min(...proposed.rows.map(row => row.minimumAreaRatio))] }));
if (newlyInverted) process.exitCode = 1;
