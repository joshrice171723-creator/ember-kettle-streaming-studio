import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createPose, drawOrder } from "./pose.mjs";

const map = JSON.parse(await readFile(new URL("./art.json", import.meta.url)));
const instant = { instant: true };
const steps = map.expressionSteps;

test("the neutral and expression poses use all 100 published layers", () => {
  const step = createPose();
  const neutral = drawOrder(step({}, instant), steps);
  assert.equal(neutral.length, 95);
  const used = new Set(neutral);
  for (let frame = 0; frame <= steps; frame++) {
    const t = frame / steps;
    const pose = step({ ParamEyeLOpen: 1 - t, ParamEyeROpen: 1 - t, ParamMouthOpenY: t }, instant);
    for (const key of drawOrder(pose, steps)) {
      assert.ok(map.sprites[key], String(key));
      if (Number.isInteger(key)) used.add(key);
    }
  }
  assert.deepEqual(
    [...used].sort((a, b) => a - b),
    Array.from({ length: 100 }, (_, i) => i + 1),
  );
});

test("small calibrated gaze movements stay centered while one eyelid closes", () => {
  const step = createPose();
  step({}, instant);
  let pose;
  for (let i = 0; i < 8; i++) {
    pose = step(
      { ParamChibiGazeX: i % 2 ? 0.15 : -0.15, ParamChibiGazeY: 0.12, ParamEyeLOpen: 0, ParamEyeROpen: 0.92 },
      { dt: 1 / 30, now: (i * 1000) / 30 },
    );
  }
  assert.deepEqual(pose.face.slice(0, 2).map(Math.abs), [0, 0]);
  assert.deepEqual(pose.lids, [1, 0]);
  const order = drawOrder(pose, steps);
  assert.ok(order.includes(66) && order.includes(73) && order.includes(74));
  assert.ok(!order.includes(63) && !order.includes(64) && !order.includes(76));
});

test("one tracked reach moves that arm, then settles when the landmarks disappear", () => {
  const step = createPose();
  const bone = (direction) => ({ direction, weight: 1 });
  const reach = { upper: bone([-0.68, -0.05, 0.74]), lower: bone([0.48, 0.21, 0.85]) };
  let pose = step({ boromarArms: { left: reach } }, instant);
  assert.ok(pose.arms[0][0] > 0.9 && Math.abs(pose.arms[0][1]) > 0.6);
  assert.deepEqual(pose.arms[1], [0, 0, 0, 0]);
  assert.ok(drawOrder(pose, steps).includes("leftArmOver"));
  for (let i = 0; i < 90; i++) pose = step({}, { dt: 1 / 30, now: (i * 1000) / 30 });
  assert.ok(pose.arms.flat().every((value) => Math.abs(value) < 0.0001));
  assert.deepEqual(pose.front, [false, false]);
});
