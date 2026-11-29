import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  coupleOpposingTurns, limitBodyMovement, limitHeadMovement, softClampHeadAngle,
} from "../live2d-work/preview/tracking.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root));
const round = value => Math.round(value * 1000) / 1000;
const percentile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  return round(sorted[Math.ceil(sorted.length * fraction) - 1]);
};
const mean = values => round(values.reduce((total, value) => total + value, 0) / values.length);
const magnitude = (poses, id) => poses.map(pose => Math.abs(pose[id] ?? 0));

const report = JSON.parse(await read("benchmarks/pose-300-20261129/after/report.json"));
const rows = report.variants.baseline.rows;
assert.equal(rows.length, 300, "The existing 300-pose set must stay complete.");
const studioPath = join(process.env.LOCALAPPDATA, "WoW Broadcast", "Live2D", "Studio.json");
const studio = JSON.parse(await readFile(studioPath, "utf8"));
const saved = studio.tracking;
const before = { headMovementScale: .30, bodyMovementScale: .30, headTurnMaxX: 15, headTurnMaxY: 15 };
const after = {
  headMovementScale: saved.headMovementScale,
  bodyMovementScale: saved.bodyMovementScale,
  headTurnMaxX: saved.headTurnMaxX,
  headTurnMaxY: saved.headTurnMaxY,
};
assert.deepEqual(after, { headMovementScale: .45, bodyMovementScale: .45, headTurnMaxX: 18, headTurnMaxY: 18 });
assert.deepEqual([saved.bodyFollowRatioX, saved.bodyFollowRatioY, saved.bodyFollowRatioZ], [0, 0, 0]);

function mapPose(row, settings) {
  const pose = { ...row.profilePose };
  coupleOpposingTurns(pose);
  limitHeadMovement(pose, settings.headMovementScale);
  limitBodyMovement(pose, settings.bodyMovementScale);
  const profile = {
    yaw: pose.ParamAngleX,
    pitch: pose.ParamAngleY,
    roll: pose.ParamAngleZ,
  };
  return {
    ...pose,
    profileYaw: profile.yaw,
    frontYaw: softClampHeadAngle(profile.yaw, settings.headTurnMaxX),
    frontPitch: softClampHeadAngle(profile.pitch, settings.headTurnMaxY),
    profilePitch: profile.pitch,
    profileRoll: profile.roll,
  };
}

function measure(settings) {
  const poses = rows.map(row => mapPose(row, settings));
  const yaw = magnitude(poses, "profileYaw");
  const pitch = magnitude(poses, "profilePitch");
  const bodyYaw = magnitude(poses, "ParamBodyAngleX");
  const bodyPitch = magnitude(poses, "ParamBodyAngleY");
  const bodyRoll = magnitude(poses, "ParamBodyAngleZ");
  const shoulder = [...magnitude(poses, "ParamShoulderLeft"), ...magnitude(poses, "ParamShoulderRight")];
  const max = values => round(Math.max(...values));
  return {
    heldPoses: poses.length,
    meanAbsProfileYawDeg: mean(yaw),
    p95AbsProfileYawDeg: percentile(yaw, .95),
    maxAbsProfileYawDeg: max(yaw),
    maxAbsFrontYawDeg: max(magnitude(poses, "frontYaw")),
    maxAbsFrontPitchDeg: max(magnitude(poses, "frontPitch")),
    meanAbsHeadPitchDeg: mean(pitch),
    maxAbsHeadRollDeg: max(magnitude(poses, "profileRoll")),
    meanAbsBodyYaw: mean(bodyYaw),
    maxAbsBodyYaw: max(bodyYaw),
    maxAbsBodyPitch: max(bodyPitch),
    maxAbsBodyRoll: max(bodyRoll),
    maxAbsShoulderLift: max(shoulder),
  };
}

const baseline = measure(before);
const candidate = measure(after);
assert.ok(candidate.meanAbsProfileYawDeg > baseline.meanAbsProfileYawDeg);
assert.ok(candidate.meanAbsBodyYaw > baseline.meanAbsBodyYaw);
assert.ok(candidate.maxAbsFrontYawDeg <= after.headTurnMaxX);
assert.ok(candidate.maxAbsFrontPitchDeg <= after.headTurnMaxY);
assert.ok(candidate.maxAbsBodyYaw <= 10 * after.bodyMovementScale);

const result = {
  generatedAtUtc: new Date().toISOString(),
  method: "300 fixed poses passed through the production turn-coupling, movement-scale, and soft-clamp functions.",
  sourceSha256: createHash("sha256").update(await read("benchmarks/pose-300-20261129/after/report.json")).digest("hex"),
  settings: { before, after, smoothing: saved.smoothing, bodyFollowRatio: [saved.bodyFollowRatioX, saved.bodyFollowRatioY, saved.bodyFollowRatioZ] },
  baseline,
  candidate,
  limits: [
    "This replay measures parameter range, not rendered image quality or anatomical accuracy.",
    "The 300 inputs are held synthetic poses. They are not webcam recordings.",
    "Smoothing is unchanged. This replay does not measure latency or rest jitter.",
  ],
};
const destination = new URL("benchmarks/movement-scale-replay-results.json", root);
await writeFile(destination, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ destination: destination.pathname, settings: result.settings, baseline, candidate }, null, 2));
