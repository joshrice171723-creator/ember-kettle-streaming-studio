import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { headAngleFilter, shoulderLift, trackingDefaults } from "../live2d-work/preview/tracking.mjs";

const filter = headAngleFilter();
let time = 0;
filter(0, time, trackingDefaults.smoothing);
const rows = [];
for (let i = 0; i < 10; i++) {
  time += 150;
  const meters = i % 2 ? -.012 : .012;
  const raw = shoulderLift(meters, 0);
  rows.push({ timeMs: time, meters, raw, filtered: filter(raw, time, trackingDefaults.smoothing) });
}
const rms = values => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
const rawRms = rms(rows.map(row => row.raw));
const filteredRms = rms(rows.map(row => row.filtered));
time += 150;
const liftRaw = shoulderLift(.054, 0);
const liftFiltered = filter(liftRaw, time, trackingDefaults.smoothing);
assert.ok(filteredRms < rawRms * Math.sqrt(.8));
assert.ok(liftFiltered > .55);
const hash = async file => createHash("sha256").update(await readFile(new URL(file, import.meta.url))).digest("hex");
const report = {
  scope: "Synthetic shoulder samples at 150 ms intervals. This does not measure a live camera.",
  smoothing: trackingDefaults.smoothing, rawRms, filteredRms,
  rmsReductionPercent: (1 - filteredRms / rawRms) * 100,
  deliberateLift: { meters: .054, raw: liftRaw, filtered: liftFiltered }, rows,
  sources: { trackingSha256: await hash("../live2d-work/preview/tracking.mjs"),
    cameraSha256: await hash("../live2d-work/preview/camera.mjs") },
};
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ rawRms, filteredRms, rmsReductionPercent: report.rmsReductionPercent,
  deliberateLift: report.deliberateLift }));
