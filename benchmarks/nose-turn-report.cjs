const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("../live2d-work/tools/node_modules/sharp");

const base = path.join(__dirname, "nose-repair-20261129-");
const folders = { before: base + "before", after: base + "after" };
const names = ["neutral", ...[-1, 1].flatMap(sign => [30, 32, 33, 34, 35, 36, 38, 45, 90]
  .map(angle => "head-" + sign * angle).concat(["pitch-roll-" + sign, "speaking-" + sign]))];
const round = n => Math.round(n * 10000) / 10000;
const sha = data => crypto.createHash("sha256").update(data).digest("hex");
const regions = {
  head: { left: 450, top: 45, width: 380, height: 280 },
  body: { left: 380, top: 370, width: 520, height: 280 },
  faceLeft: { left: 580, top: 185, width: 60, height: 75 },
  faceRight: { left: 640, top: 185, width: 60, height: 75 },
  eyeLeft: { left: 565, top: 180, width: 70, height: 30 },
  eyeRight: { left: 645, top: 180, width: 70, height: 30 },
};
async function raw(buffer, area) { return sharp(buffer).extract(area).ensureAlpha().raw().toBuffer(); }
function diff(a, b) {
  let total = 0, changed = 0, newlyTransparent = 0;
  const background = [32, 30, 35];
  for (let i = 0; i < a.length; i += 4) {
    let max = 0;
    for (let c = 0; c < 3; c++) {
      const left = (a[i + c] * a[i + 3] + background[c] * (255 - a[i + 3])) / 255;
      const right = (b[i + c] * b[i + 3] + background[c] * (255 - b[i + 3])) / 255;
      const d = Math.abs(left - right); total += d; max = Math.max(max, d);
    }
    if (max >= 16) changed++;
    if (a[i + 3] >= 250 && b[i + 3] < 240) newlyTransparent++;
  }
  return { meanAbsoluteRgb: round(total / (a.length / 4 * 3)), changedPixels16: changed, newlyTransparentPixels: newlyTransparent };
}
function landmark(frame) {
  const entry = Object.entries(frame.landmarks || {})[0];
  if (!entry) return null;
  const [id, points] = entry;
  const sign = id.startsWith("left") ? -1 : 1;
  const tipAheadOfLip = sign * (points.tip[0] - points.lip[0]);
  const faceScale = Math.hypot(points.bridge[0] - points.lip[0], points.bridge[1] - points.lip[1]);
  return { view: id, tip: points.tip.map(round), bridge: points.bridge.map(round), lip: points.lip.map(round),
    tipAheadOfLipPx: round(tipAheadOfLip), bridgeToLipPx: round(faceScale), normalizedProjection: round(tipAheadOfLip / faceScale) };
}
function label(value, width) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="32"><rect width="100%" height="100%" fill="#242229"/><text x="${width / 2}" y="22" text-anchor="middle" fill="white" font-family="Arial" font-size="15">${value}</text></svg>`);
}
(async () => {
  const reports = {};
  const frames = {};
  for (const variant of ["before", "after"]) {
    reports[variant] = JSON.parse(await fs.readFile(path.join(folders[variant], "report.json"), "utf8"));
    frames[variant] = Object.fromEntries(reports[variant].frames.map(item => [item.name, item]));
  }
  const cache = new Map();
  const read = async (variant, name) => {
    const key = variant + ":" + name;
    if (!cache.has(key)) cache.set(key, await fs.readFile(path.join(folders[variant], frames[variant][name].file)));
    return cache.get(key);
  };
  const result = {
    source: "Camera-off deterministic replay; profile landmarks are projected source coordinates, not automated image recognition.",
    anchors: { leftTip: [463, 495], rightTip: [873, 495], leftBridge: [505, 445], rightBridge: [831, 445], lip: "center of artwork mouth bounds" },
    limitations: ["Held poses freeze hair and pendant dynamics. They do not replay Joshua's live tracking.", "The remaining two-painting face seam is not fully repaired."],
    fingerprints: Object.fromEntries(["before", "after"].map(variant => [variant, reports[variant].fingerprints])),
    webgl: Object.fromEntries(["before", "after"].map(variant => [variant, reports[variant].webgl])),
    errors: Object.fromEntries(["before", "after"].map(variant => [variant, reports[variant].errors])),
    regions, landmarks: {}, matchingPosePixels: {}, neighborSteps: {}, endpoints: {},
  };
  for (const name of names) {
    const before = frames.before[name], after = frames.after[name];
    const left = landmark(before), right = landmark(after);
    if (left && right) result.landmarks[name] = { before: left, after: right,
      tipShiftPx: round(Math.hypot(right.tip[0] - left.tip[0], right.tip[1] - left.tip[1])),
      lipShiftPx: round(Math.hypot(right.lip[0] - left.lip[0], right.lip[1] - left.lip[1])),
      bridgeShiftPx: round(Math.hypot(right.bridge[0] - left.bridge[0], right.bridge[1] - left.bridge[1])) };
    if (["head--33", "head-33", "pitch-roll--1", "pitch-roll-1", "speaking--1", "speaking-1"].includes(name)) {
      const negative = name.includes("--") || name.endsWith("--1");
      const buffers = await Promise.all([read("before", name), read("after", name)]);
      const comparisons = {};
      for (const [kind, area] of Object.entries({ body: regions.body, faceCore: negative ? regions.faceLeft : regions.faceRight,
        eye: negative ? regions.eyeLeft : regions.eyeRight })) {
        const [a, b] = await Promise.all(buffers.map(buffer => raw(buffer, area)));
        comparisons[kind] = diff(a, b);
      }
      result.matchingPosePixels[name] = comparisons;
    }
    if (["neutral", "head--45", "head-45", "head--90", "head-90"].includes(name)) {
      const a = await read("before", name), b = await read("after", name);
      result.endpoints[name] = { beforeSha256: sha(a), afterSha256: sha(b), identicalPng: sha(a) === sha(b) };
    }
  }
  for (const variant of ["before", "after"]) {
    result.neighborSteps[variant] = {};
    for (const sign of [-1, 1]) {
      const steps = [];
      for (let magnitude = 32; magnitude < 36; magnitude++) {
        const first = "head-" + sign * magnitude, second = "head-" + sign * (magnitude + 1);
        const [a, b] = await Promise.all([read(variant, first), read(variant, second)].map(async p => raw(await p, regions.head)));
        steps.push({ from: sign * magnitude, to: sign * (magnitude + 1), ...diff(a, b) });
      }
      result.neighborSteps[variant][sign < 0 ? "negative" : "positive"] = { steps,
        peak: steps.reduce((a, b) => a.meanAbsoluteRgb > b.meanAbsoluteRgb ? a : b) };
    }
  }
  const visualNames = ["head--33", "head-33", "head--34", "head-34", "pitch-roll--1", "pitch-roll-1", "speaking--1", "speaking-1"];
  const layers = [];
  for (const [row, name] of visualNames.entries()) for (const [column, variant] of ["before", "after"].entries()) {
    const image = await sharp(await read(variant, name)).extract(regions.head).resize(570, 420).flatten({ background: "#201e23" }).png().toBuffer();
    layers.push({ input: image, left: column * 570, top: row * 452 });
    layers.push({ input: label(variant + " " + name, 570), left: column * 570, top: row * 452 + 420 });
  }
  await sharp({ create: { width: 1140, height: 452 * visualNames.length, channels: 3, background: "#201e23" } })
    .composite(layers).png().toFile(base + "comparison.png");
  result.visualComparison = path.basename(base + "comparison.png");
  await fs.writeFile(base + "report.json", JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({ negative33: result.landmarks["head--33"], positive33: result.landmarks["head-33"],
    endpoints: result.endpoints, neighborSteps: result.neighborSteps, matchingPosePixels: result.matchingPosePixels }, null, 2));
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
