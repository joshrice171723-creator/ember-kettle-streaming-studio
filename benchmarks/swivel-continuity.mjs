import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import * as current from "../live2d-work/preview/tracking.mjs";

const baselinePath = process.argv[2], output = process.argv[3];
if (!baselinePath || !output) throw new Error("Supply a baseline tracking module and output JSON path.");
const baseline = await import(pathToFileURL(path.resolve(baselinePath)).href);
const hash = async file => createHash("sha256").update(await readFile(file)).digest("hex");

function sweep(api, sign, head) {
  const frames = [];
  for (let i = 0; i <= 240; i++) {
    const body = sign * (i <= 120 ? i : 240 - i) * .75;
    const pose = { ...api.neutralPose, ParamAngleX: head * sign, ParamBodyAngleX: body / 9 };
    api.coupleOpposingTurns(pose);
    frames.push({ head: pose.ParamAngleX, body: pose.ParamBodyAngleX * 9 });
  }
  const maximumStep = key => Math.max(...frames.slice(1).map((frame, i) => Math.abs(frame[key] - frames[i][key])));
  return { requestedHead: head * sign, maximumRelativeYaw: Math.max(...frames.map(frame => Math.abs(frame.head - frame.body))),
    maximumHeadStep: maximumStep("head"), maximumBodyStep: maximumStep("body"), fullSwivel: frames[120] };
}
const before = [], after = [];
for (const sign of [-1, 1]) for (const head of [-5, 0, 5]) {
  before.push(sweep(baseline, sign, head));
  after.push(sweep(current, sign, head));
}
for (const sample of after) {
  assert.ok(sample.maximumRelativeYaw < 84);
  assert.ok(Math.abs(sample.fullSwivel.body) > 80);
  assert.ok(sample.maximumHeadStep < .75 && sample.maximumBodyStep <= .750001);
}
const report = { scope: "Synthetic two-second swivel and return at 60 parameter updates per second.",
  limitations: ["This tests the angle constraint, not image quality, webcam speed, or rendered frame rate."],
  baselineSha256: await hash(path.resolve(baselinePath)),
  currentSha256: await hash(new URL("../live2d-work/preview/tracking.mjs", import.meta.url)), before, after };
await writeFile(path.resolve(output), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ baselineMaximumRelativeYaw: Math.max(...before.map(x => x.maximumRelativeYaw)),
  currentMaximumRelativeYaw: Math.max(...after.map(x => x.maximumRelativeYaw)),
  currentMaximumHeadStep: Math.max(...after.map(x => x.maximumHeadStep)),
  currentMaximumBodyStep: Math.max(...after.map(x => x.maximumBodyStep)) }));
