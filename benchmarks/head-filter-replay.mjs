// Compare the production head filter with a committed revision at matched timestamps.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import * as current from "../live2d-work/preview/tracking.mjs";

const sourcePath = "live2d-work/preview/tracking.mjs";
const [revision, destination] = process.argv.slice(2);
assert.ok(revision && destination, "Supply a Git baseline revision and an output path.");
const baselineRevision = execFileSync("git", ["rev-parse", "--verify", "--end-of-options", revision + "^{commit}"], {
  encoding: "utf8",
}).trim();
const priorSource = execFileSync("git", ["show", baselineRevision + ":" + sourcePath]);
const baseline = await import("data:text/javascript;base64," + priorSource.toString("base64"));

const phases = [0, .9, 2.1, 3];
const tick = 1000 / 60;
const irregular = {
  intervals: [56, 67, 136, 92, 235, 80, 61, 73, 152],
  delays: [28, 44, 65, 30, 110, 28, 27, 35, 50],
};
const regular = [5, 10, 15, 30].map(hz => ({ name: String(hz) + " Hz", intervals: [1000 / hz], delays: [28] }));

function yaw(time) {
  if (time < 1600) return 0;
  if (time < 3400) return 1.25 * Math.sin((time - 1600) * Math.PI / 900);
  if (time < 4900) return (time - 3400) * 32 / 1500;
  if (time < 5650) return 32;
  if (time < 6050) return 32 - (time - 5650) * 56 / 400;
  return -24;
}

function samples({ intervals, delays }, phase) {
  const result = [];
  let time = 0;
  for (let index = 0; time < 8300; index++) {
    const noise = .48 * Math.sin((index + 1) * 1.70 + phase) + .15 * Math.cos((index + 1) * 2.93 + phase);
    if (time < 6650 || time >= 7300) {
      result.push({ time, arrives: time + delays[index % delays.length], angle: yaw(time) + noise });
    }
    time += intervals[index % intervals.length];
  }
  return result.sort((a, b) => a.arrives - b.arrives);
}

function replay(module, cadence, phase) {
  const input = samples(cadence, phase);
  const filter = (module.headAngleFilter ?? module.adaptiveFilter)();
  const head = module.headMotion();
  const shown = { ...module.neutralPose };
  const frames = [];
  let index = 0, captured = -1, received = 0;
  for (let frame = 0; frame < 500; frame++) {
    const time = frame * tick;
    while (input[index]?.arrives <= time) {
      const sample = input[index++];
      if (sample.time <= captured) continue;
      captured = sample.time;
      received = 10000 + sample.arrives;
      const angle = filter(sample.angle, 10000 + captured, module.trackingDefaults.smoothing);
      head.observe({ ...module.neutralPose, ParamAngleX: angle }, 10000 + captured);
    }
    const pose = { ...module.neutralPose };
    head.apply(pose, 10000 + time, received);
    module.followPose(shown, pose, tick);
    frames.push({ time, yaw: shown.ParamAngleX, target: yaw(time) });
  }
  const window = (start, end) => frames.filter(frame => frame.time >= start && frame.time < end);
  const rms = (start, end) => {
    const region = window(start, end);
    return Math.sqrt(region.reduce((sum, frame) => sum + (frame.yaw - frame.target) ** 2, 0) / region.length);
  };
  const settle = (start, end) => {
    const region = window(start, end);
    const index = region.findIndex((_, at) => region.length - at >= 5 &&
      region.slice(at, at + 5).every(frame => Math.abs(frame.yaw - frame.target) < 1));
    assert.notEqual(index, -1, "The head did not settle after the reversal or gap.");
    return region[index].time - start;
  };
  return {
    idleRmsDegrees: rms(350, 1600),
    subtleRmsDegrees: rms(1700, 3350),
    slowTurnRmsDegrees: rms(3550, 4700),
    reversalRmsDegrees: rms(5750, 6030),
    reversalSettlingMs: settle(6050, 6600),
    reacquisitionMs: settle(7300, 8150),
  };
}

function measure(module, cadence) {
  const rows = phases.map(phase => replay(module, cadence, phase));
  return Object.fromEntries(Object.keys(rows[0]).map(key => [
    key, Number((rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(3)),
  ]));
}

const results = [...regular, { name: "Irregular", ...irregular }].map(cadence => ({
  cadence: cadence.name, baseline: measure(baseline, cadence), current: measure(current, cadence),
}));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const report = {
  scope: "Generated yaw with bounded 0.63-degree input noise and a 650 ms tracking gap. 60 Hz render simulation.",
  metrics: "Each result averages four input noise phases. This measures response to labelled software inputs.",
  baselineRevision, baselineTrackingSha256: hash(priorSource),
  currentTrackingSha256: hash(await readFile(new URL("../" + sourcePath, import.meta.url))),
  results,
};
await writeFile(destination, JSON.stringify(report, null, 2) + "\n");
for (const { cadence, baseline, current } of results) {
  assert.ok(current.idleRmsDegrees <= baseline.idleRmsDegrees, cadence + " idle jitter increased.");
  assert.ok(current.subtleRmsDegrees <= baseline.subtleRmsDegrees + .03, cadence + " subtle-motion error increased.");
  assert.ok(current.slowTurnRmsDegrees <= baseline.slowTurnRmsDegrees + .06, cadence + " slow-turn error increased.");
  assert.ok(current.reversalRmsDegrees <= baseline.reversalRmsDegrees + .1, cadence + " reversal error increased.");
  assert.ok(current.reversalSettlingMs <= baseline.reversalSettlingMs + 17, cadence + " settling took more than one extra frame.");
  assert.ok(current.reacquisitionMs <= baseline.reacquisitionMs + 17, cadence + " reacquisition took more than one extra frame.");
}
console.table(results.map(({ cadence, baseline, current }) => ({ cadence,
  idleBefore: baseline.idleRmsDegrees, idleAfter: current.idleRmsDegrees,
  reversalBefore: baseline.reversalRmsDegrees, reversalAfter: current.reversalRmsDegrees,
})));
