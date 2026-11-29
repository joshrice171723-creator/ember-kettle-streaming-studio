import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';
import { neutralPose } from '../live2d-work/preview/tracking.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const preview = path.join(root, 'live2d-work/preview');
const artwork = path.join(root, 'live2d-work/runtime/Ember Kettle/turns');
const manifest = JSON.parse(await readFile(path.join(artwork, 'artwork.json'), 'utf8'));
const sharp = createRequire(path.join(root, 'live2d-work/tools/package.json'))('sharp');

class Container {
  children = [];
  addChild(item) { this.children.push(item); return item; }
}
class Texture {
  constructor(baseTexture, rectangle) { this.baseTexture = baseTexture; this.rectangle = rectangle; }
  static from(url) { return { valid: true, url, baseTexture: {} }; }
}
class Mesh {
  constructor(texture, vertices, uvs, indices) {
    Object.assign(this, { texture, vertices, uvs, indices, rest: vertices.slice() });
  }
}
class Graphics { clear() {} }
class Filter { constructor(vertex, fragment, uniforms) { this.uniforms = uniforms; } }
class Rectangle { constructor(...args) { this.values = args; } }
const PIXI = { Container, Texture, SimpleMesh: Mesh, Graphics, Filter, Rectangle };
globalThis.fetch = async () => ({ ok: true, json: async () => manifest });

const textures = new Map(await Promise.all(manifest.views.map(async view => {
  const decoded = await sharp(path.join(artwork, view.id + '-head.png')).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  return [view.id, decoded];
})));

function signedArea(vertices, a, b, c) {
  return ((vertices[b * 2] - vertices[a * 2]) * (vertices[c * 2 + 1] - vertices[a * 2 + 1]) -
    (vertices[b * 2 + 1] - vertices[a * 2 + 1]) * (vertices[c * 2] - vertices[a * 2])) / 2;
}

function nearest(points, x, y) {
  let best = 0, distance = Infinity;
  for (let i = 0; i < points.length; i += 2) {
    const d = (points[i] - x) ** 2 + (points[i + 1] - y) ** 2;
    if (d < distance) { distance = d; best = i / 2; }
  }
  return best;
}

function measure(mesh, view) {
  const [x1, y1, x2, y2] = view.mouth;
  const mouthX = (x1 + x2) / 2, mouthY = (y1 + y2) / 2;
  const picture = textures.get(view.id);
  let triangles = 0, inverted = 0, smallestRatio = Infinity;
  const badSourceTriangles = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ids = Array.from(mesh.indices.subarray(i, i + 3));
    const x = ids.reduce((s, j) => s + mesh.rest[j * 2], 0) / 3;
    const y = ids.reduce((s, j) => s + mesh.rest[j * 2 + 1], 0) / 3;
    if (Math.abs(x - mouthX) > 100 || y < mouthY - 16 || y > mouthY + 85) continue;
    const px = Math.round(x - view.head[0]), py = Math.round(y - view.head[1]);
    if (px < 0 || py < 0 || px >= picture.info.width || py >= picture.info.height ||
        picture.data[(py * picture.info.width + px) * 4 + 3] < 128) continue;
    const original = signedArea(mesh.rest, ...ids);
    const current = signedArea(mesh.vertices, ...ids);
    const ratio = current / original;
    triangles++;
    smallestRatio = Math.min(smallestRatio, ratio);
    if (ratio <= 0) {
      inverted++;
      if (badSourceTriangles.length < 8) badSourceTriangles.push({ vertexIds: ids, x, y, ratio,
        source: ids.map(j => [mesh.rest[j * 2], mesh.rest[j * 2 + 1]]),
        posed: ids.map(j => [mesh.vertices[j * 2], mesh.vertices[j * 2 + 1]]) });
    }
  }
  const lip = nearest(mesh.rest, mouthX, mouthY);
  const chin = nearest(mesh.rest, mouthX, mouthY + 60);
  const originalLength = Math.hypot(mesh.rest[chin * 2] - mesh.rest[lip * 2], mesh.rest[chin * 2 + 1] - mesh.rest[lip * 2 + 1]);
  const length = Math.hypot(mesh.vertices[chin * 2] - mesh.vertices[lip * 2], mesh.vertices[chin * 2 + 1] - mesh.vertices[lip * 2 + 1]);
  return { triangles, inverted, smallestAreaRatio: smallestRatio, lowerFaceLengthRatio: length / originalLength,
    lowerFaceRestPixels: originalLength, lowerFacePosedPixels: length,
    badSourceTriangles, sourceLip: [mesh.rest[lip * 2], mesh.rest[lip * 2 + 1]],
    sourceChin: [mesh.rest[chin * 2], mesh.rest[chin * 2 + 1]],
    posedLip: [mesh.vertices[lip * 2], mesh.vertices[lip * 2 + 1]],
    posedChin: [mesh.vertices[chin * 2], mesh.vertices[chin * 2 + 1]] };
}

const poses = [
  ['left down roll', -65, -28, -22], ['right down roll', 65, -28, 22],
  ['left up roll', -65, 28, -22], ['right up roll', 65, 28, 22],
  ['left down counter-roll', -65, -28, 22], ['right down counter-roll', 65, -28, -22],
  ['left quarter neutral', -45, 0, 0], ['right quarter neutral', 45, 0, 0],
  ['left intermediate neutral', -33, 0, 0], ['right intermediate neutral', 33, 0, 0],
  ['left intermediate tilted', -33, -15, -15], ['right intermediate tilted', 33, 15, 15],
  ['left intermediate speaking', -33, 0, 0, .55], ['right intermediate speaking', 33, 0, 0, .55],
];

async function inspect(file) {
  const source = await readFile(file, 'utf8');
  const rewritten = source.replace(/from "\.\/(.*?)"/g, (_, name) => 'from ' + JSON.stringify(pathToFileURL(path.join(preview, name)).href));
  const { loadProfiles } = await import('data:text/javascript;base64,' + Buffer.from(rewritten).toString('base64'));
  const samples = [];
  for (const [name, yaw, pitch, roll, mouth = 0] of poses) {
    const rig = await loadProfiles(PIXI);
    const pose = { ...neutralPose, ParamAngleX: yaw, ParamAngleY: pitch, ParamAngleZ: roll,
      ParamMouthOpenY: mouth };
    for (let frame = 0; frame < 90; frame++) rig.render(pose, frame * 1000 / 60);
    for (const layer of rig.headLayer.children) {
      if (!layer.visible) continue;
      const mesh = layer.children[0];
      const id = path.basename(mesh.texture.url, '-head.png');
      const view = manifest.views.find(item => item.id === id);
      samples.push({ name, yaw, pitch, roll, view: id, opacity: layer.alpha, ...measure(mesh, view) });
    }
  }
  return { sourceSha256: createHash('sha256').update(source).digest('hex'), samples,
    invertedTriangles: samples.reduce((n, s) => n + s.inverted, 0),
    minimumLowerFaceLengthRatio: Math.min(...samples.map(s => s.lowerFaceLengthRatio)),
    pass: samples.every(s => s.triangles > 0 && s.inverted === 0 && s.lowerFaceLengthRatio >= .55) };
}

const report = process.argv[3] ? pathToFileURL(path.resolve(process.argv[3])) : new URL('neck-geometry-results.json', import.meta.url);
const before = process.argv[2];
let prior = null;
if (before) prior = await inspect(path.resolve(before));
else {
  try { prior = JSON.parse(await readFile(report, 'utf8')).before; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const results = { scope: 'CPU-only actual profile meshes, paint-alpha-filtered mouth/chin triangle centroids.',
  limitations: ['This checks geometry. Pixel colour, compositing filters, visual continuity and timing need separate rendered checks.',
    'Mouth/chin sample vertices are nearest grid vertices, not manually authored anatomical anchors.'],
  acceptance: { invertedTriangles: 0, minimumLowerFaceLengthRatio: .55 },
  before: prior, beforeSource: before ? 'Rerun from the supplied module.' : 'Prior measurement, if available.',
  current: await inspect(path.join(preview, 'profiles.mjs')) };
await writeFile(report, JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify({ before: prior && { inverted: prior.invertedTriangles, minimumHeight: prior.minimumLowerFaceLengthRatio, pass: prior.pass },
  current: { inverted: results.current.invertedTriangles, minimumHeight: results.current.minimumLowerFaceLengthRatio, pass: results.current.pass } }));
if (!results.current.pass) process.exitCode = 1;
