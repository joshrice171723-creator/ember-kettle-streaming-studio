import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { neutralPose } from "../live2d-work/preview/tracking.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const preview = path.join(root, "live2d-work/preview");
const manifest = JSON.parse(await readFile(path.join(root, "live2d-work/runtime/Ember Kettle/turns/artwork.json"), "utf8"));

class Container {
  children = [];
  addChild(item) { this.children.push(item); return item; }
}
class Texture {
  constructor(baseTexture, rectangle) { this.baseTexture = baseTexture; this.rectangle = rectangle; }
  static from(url) { return { valid: true, url, baseTexture: {} }; }
}
class Mesh {
  constructor(texture, vertices, uvs, indices) { Object.assign(this, { texture, vertices, uvs, indices }); }
}
class Graphics { clear() {} }
class Filter { constructor(vertex, fragment, uniforms) { this.uniforms = uniforms; } }
class Rectangle { constructor(...args) { this.values = args; } }
const PIXI = { Container, Texture, SimpleMesh: Mesh, Graphics, Filter, Rectangle };
globalThis.fetch = async () => ({ ok: true, json: async () => manifest });

async function makeRig(file) {
  const source = await readFile(file, "utf8");
  const rewritten = source.replace(/from "\.\/(.*?)"/g,
    (_, name) => "from " + JSON.stringify(pathToFileURL(path.join(preview, name)).href));
  const { loadProfiles } = await import("data:text/javascript;base64," + Buffer.from(rewritten).toString("base64"));
  const rig = await loadProfiles(PIXI);
  const sizes = {};
  for (const [kind, layer] of [["head", rig.headLayer], ["body", rig.bodyLayer]]) {
    sizes[kind] = layer.children.map(container => {
      const mesh = container.children[0];
      return { view: path.basename(mesh.texture.url, `-${kind}.png`),
        vertices: mesh.vertices.length / 2, triangles: mesh.indices.length / 3 };
    });
  }
  return { rig, sizes, sourceSha256: createHash("sha256").update(source).digest("hex") };
}

const candidate = process.argv[2];
const output = process.argv[3];
if (!candidate || !output) throw new Error("Supply a candidate profile module and output JSON path.");
const reference = await makeRig(path.join(preview, "profiles.mjs"));
const dense = await makeRig(path.resolve(candidate));
const poses = Array.from({ length: 240 }, (_, i) => ({ ...neutralPose,
  ParamAngleX: 88 * Math.sin(i / 39), ParamAngleY: 14 * Math.sin(i / 23),
  ParamAngleZ: 12 * Math.sin(i / 27), ParamBodyAngleX: 9 * Math.sin(i / 51),
  ParamShoulderLeft: .30 * Math.sin(i / 31), ParamShoulderRight: .30 * Math.sin(i / 37),
  ParamMouthOpenY: i % 80 < 24 ? .35 : 0,
}));
function batch(item) {
  const start = performance.now();
  for (const [i, pose] of poses.entries()) item.rig.render(pose, i * 1000 / 60);
  return (performance.now() - start) / poses.length;
}
batch(reference);
batch(dense);
const samples = { reference: [], dense: [] };
for (let round = 0; round < 6; round++) {
  for (const name of round % 2 ? ["dense", "reference"] : ["reference", "dense"]) {
    samples[name].push(batch(name === "reference" ? reference : dense));
  }
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const total = (item, key) => Object.values(item.sizes).flat().reduce((sum, mesh) => sum + mesh[key], 0);
assert.ok(total(dense, "vertices") > total(reference, "vertices"));
const result = {
  scope: "CPU-only profile pose updates with stubbed drawing. This is not OBS or GPU frame timing.",
  framesPerBatch: poses.length, measuredBatches: 6, samplesMsPerPose: samples,
  reference: { sourceSha256: reference.sourceSha256, sizes: reference.sizes,
    vertices: total(reference, "vertices"), triangles: total(reference, "triangles"), medianMsPerPose: median(samples.reference) },
  dense: { sourceSha256: dense.sourceSha256, sizes: dense.sizes,
    vertices: total(dense, "vertices"), triangles: total(dense, "triangles"), medianMsPerPose: median(samples.dense) },
};
result.vertexRatio = result.dense.vertices / result.reference.vertices;
result.cpuTimeRatio = result.dense.medianMsPerPose / result.reference.medianMsPerPose;
await writeFile(path.resolve(output), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ vertices: [result.reference.vertices, result.dense.vertices],
  vertexRatio: result.vertexRatio, medianMs: [result.reference.medianMsPerPose, result.dense.medianMsPerPose],
  cpuTimeRatio: result.cpuTimeRatio }));
