import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "../live2d-work/preview/tracking.mjs";

function measure(module, hz) {
  const angularFilter = (module.headAngleFilter ?? module.adaptiveFilter)(), head = module.headMotion();
  const shown = { ...module.neutralPose };
  const frames = [];
  const tick = 1000 / 60, captureEvery = Math.round(60 / hz);
  let lastReceived = 0, index = 0;
  function movement(t) {
    if (t < 1500) return 0;
    if (t < 3000) return (t - 1500) * 32 / 1500;
    if (t < 3750) return 32;
    if (t < 4150) return 32 - (t - 3750) * 56 / 400;
    return -24;
  }
  for (let frame = 0; frame < 400; frame++) {
    const t = frame * tick, physical = movement(t);
    if (frame % captureEvery === 0 && !(t >= 4850 && t < 5500)) {
      const noise = .48 * Math.sin(++index * 1.70) + .15 * Math.cos(index * 2.93);
      lastReceived = 10000 + t;
      const observed = angularFilter(physical + noise, lastReceived, .45);
      head.observe({ ...module.neutralPose, ParamAngleX: observed }, lastReceived);
    }
    const pose = { ...module.neutralPose };
    head.apply(pose, 10000 + t, lastReceived);
    module.followPose(shown, pose, tick);
    frames.push({ t, physical, x: shown.ParamAngleX });
  }
  const window = (start, stop) => frames.filter(f => f.t >= start && f.t < stop);
  const rounded = v => Math.round(v * 100) / 100;
  const hold = window(250, 1500);
  const rms = samples => Math.sqrt(samples.reduce((n, f) => n + (f.x - f.physical) ** 2, 0) / samples.length);
  const settle = (start, stop, reference) => {
    const region = window(start, stop);
    const i = region.findIndex((_, i) => region.slice(i, i + 5).length === 5 && region.slice(i, i + 5).every(f => Math.abs(f.x - reference) < 1));
    return i < 0 ? null : rounded(region[i].t - start);
  };
  const slow = window(1650, 2870);
  const occlusion = window(4860, 5440);
  const maxStep = Math.max(...occlusion.slice(1).map((f, i) => Math.abs(f.x - occlusion[i].x)));
  return { samplesPerSecond: hz, heldYawRmsDegrees: rounded(rms(hold)), slowTurnRmsDegrees: rounded(rms(slow)),
    stopSettleMs: settle(3000, 3650, 32), reverseSettleMs: settle(4150, 4800, -24),
    largestStepDuringLossDegrees: rounded(maxStep), reacquireWithinOneDegreeMs: settle(5500, 6400, -24) };
}

const entry = process.argv[2];
const baseline = entry ? await import(pathToFileURL(resolve(entry, "tracking.mjs"))) : null;
const compare = mod => [15, 30].map(rate => measure(mod, rate));
const results = { method: "Generated yaw, 60 Hz render, 0.63 degree bounded input noise, 650 ms tracking loss. Filter response only.",
  before: baseline ? compare(baseline) : null, after: compare(current) };
for (const row of results.after) {
  assert.ok(row.heldYawRmsDegrees < .65);
  assert.ok(row.largestStepDuringLossDegrees < 2);
  assert.ok(row.stopSettleMs !== null && row.reverseSettleMs !== null && row.reacquireWithinOneDegreeMs !== null);
}
const output = process.argv[3] ?? new URL("./motion-stability-results.json", import.meta.url);
await writeFile(output, JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify(results));
