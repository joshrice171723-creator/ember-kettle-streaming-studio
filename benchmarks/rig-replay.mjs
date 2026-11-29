import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { setTimeout as pause } from "node:timers/promises";

// Run from any directory with node benchmarks/rig-replay.mjs.
// This replay uses generated inputs. It measures software response and geometry.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const installed = join(process.env.LOCALAPPDATA, "WoW Broadcast", "Live2D");
const currentFolder = join(root, "live2d-work", "preview");
const baselineFolder = process.env.EMBER_BASELINE_PREVIEW ||
  join(installed, "Rig-backup-20261128-191150", "preview");
const referenceFolder = process.env.EMBER_REFERENCE_MODEL ||
  join(tmpdir(), "ember-pro-bench", "Hiyori");
const step = 1000 / 60;
const round = n => Math.round(n * 1000) / 1000;
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rest = {
  headBasis: identity, blinkLeft: 0, blinkRight: 0, gazeX: 0, gazeY: 0,
  jaw: 0, lipGap: .008, lipWidth: .6, lipRound: 0, lipSpread: 0,
};

async function digest(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]);
}

function rotation(yaw, pitch, roll) {
  const [a, b, c] = [yaw, pitch, roll].map(v => v * Math.PI / 180);
  const cy = Math.cos(a), sy = Math.sin(a), cp = Math.cos(b), sp = Math.sin(b);
  const cr = Math.cos(c), sr = Math.sin(c);
  return [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp,
    cp * sr, cp * cr, -sp,
    -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp];
}

function runSignals(api) {
  const value = { ...api.neutralPose };
  let samples = 0;
  function advance(face, microphone, frames, check) {
    const target = { ...api.neutralPose, ...api.faceToPose(face, rest) };
    target.ParamMouthOpenY = api.speechMouth(target.ParamMouthOpenY, microphone, 1, 1);
    let first = null;
    for (let frame = 0; frame < frames; frame++) {
      api.followPose(value, target, step);
      samples++;
      if (first === null && check?.(value)) first = (frame + 1) * step;
    }
    return first;
  }
  const closing = [], opening = [];
  const openFace = { ...rest, lipGap: .033, jaw: .15 };
  const closedFace = { ...rest, jaw: .15 };
  advance(rest, 0, 30);
  for (let cycle = 0; cycle < 20; cycle++) {
    const rise = advance(openFace, .55, 6, p => p.ParamMouthOpenY >= .20);
    if (rise !== null) opening.push(rise);
    const fall = advance(closedFace, .55, 6, p => p.ParamMouthOpenY <= .05);
    if (fall !== null) closing.push(fall);
  }
  let blinkCount = 0;
  let unwantedLinkedBlinks = 0;
  for (const channel of ["blinkLeft", "blinkRight"]) {
    const own = channel === "blinkLeft" ? "ParamEyeLOpen" : "ParamEyeROpen";
    const other = channel === "blinkLeft" ? "ParamEyeROpen" : "ParamEyeLOpen";
    for (let cycle = 0; cycle < 20; cycle++) {
      advance(rest, 0, 6);
      const closed = advance({ ...rest, [channel]: 1 }, 0, 6, p => p[own] <= .1);
      if (closed !== null) blinkCount++;
      if (value[other] < .9) unwantedLinkedBlinks++;
    }
  }
  advance(rest, 0, 60);
  let falseSilenceFrames = 0;
  for (let frame = 0; frame < 600; frame++) {
    advance(rest, 0, 1);
    if (value.ParamMouthOpenY > .05) falseSilenceFrames++;
  }
  const gaze = [
    ["left", "gazeX", -1, "ParamEyeBallX"],
    ["right", "gazeX", 1, "ParamEyeBallX"],
    ["up", "gazeY", 1, "ParamEyeBallY"],
    ["down", "gazeY", -1, "ParamEyeBallY"],
  ].map(([direction, input, sign, output]) => {
    advance({ ...rest, [input]: sign }, 0, 30);
    return { direction, output: round(value[output]), correct: Math.sign(value[output]) === sign };
  });
  const small = api.faceToPose({ ...rest, lipGap: .017 }, rest).ParamMouthOpenY;
  const rounded = api.faceToPose({ ...openFace, lipRound: .65, lipWidth: .53 }, rest);
  const wide = api.faceToPose({ ...openFace, lipSpread: .45, lipWidth: .72 }, rest);
  const turns = [[-20, 0, 0], [20, 0, 0], [0, -20, 0], [0, 20, 0], [0, 0, -20], [0, 0, 20]]
    .map(([yaw, pitch, roll]) => {
      const pose = api.faceToPose({ ...rest, headBasis: rotation(yaw, pitch, roll) }, rest);
      return { yaw, pitch, roll, mapped: [pose.ParamAngleX, pose.ParamAngleY, pose.ParamAngleZ].map(round) };
    });
  return {
    frames: samples,
    mouthOpenings: { intended: 20, reachedThreshold: opening.length, medianMs: percentile(opening, .5), p95Ms: percentile(opening, .95) },
    mouthClosuresWithVoiceAndLoweredJaw: { intended: 20, reachedThreshold: closing.length, medianMs: percentile(closing, .5), p95Ms: percentile(closing, .95) },
    independentBlinks: { intendedPerEye: 20, totalIntended: 40, detected: blinkCount, unwantedOtherEyeClosures: unwantedLinkedBlinks },
    tenSecondSilence: { frames: 600, falseMouthOpenFrames: falseSilenceFrames },
    smallLipOpening: round(small),
    vowelForm: { rounded: round(rounded.ParamMouthForm), wide: round(wide.ParamMouthForm) },
    gaze,
    turns,
    microphoneFallback: { closedCameraWithVoice: round(api.speechMouth(0, .55, 1, 1)), missingCameraWithVoice: round(api.speechMouth(0, .55, 1, 0)) },
  };
}

async function loadCore() {
  const context = vm.createContext({ console, setTimeout, clearTimeout, atob });
  vm.runInContext(await readFile(join(installed, "CubismCore.js"), "utf8"), context);
  const api = context.Live2DCubismCore;
  for (let tries = 0; ; tries++) {
    try { api.Version.csmGetVersion(); return api; } catch (error) {
      if (tries >= 150) throw error;
      await pause(20);
    }
  }
}

function delta(a, b, pixelsPerUnit) {
  let sum = 0, count = 0, max = 0, opacityChanges = 0;
  for (let mesh = 0; mesh < a.length; mesh++) {
    if (Math.abs(a[mesh].opacity - b[mesh].opacity) > .01) opacityChanges++;
    if (Math.max(a[mesh].opacity, b[mesh].opacity) < .01) continue;
    const first = a[mesh].vertices, second = b[mesh].vertices;
    for (let i = 0; i < first.length; i += 2) {
      const d = Math.hypot(first[i] - second[i], first[i + 1] - second[i + 1]) * pixelsPerUnit;
      assert.ok(Number.isFinite(d), "Rendered vertex coordinates must be finite.");
      sum += d * d;
      max = Math.max(max, d);
      count++;
    }
  }
  return { comparedVertices: count, rmsPx: round(Math.sqrt(sum / Math.max(count, 1))), maxPx: round(max), changedOpacities: opacityChanges };
}

async function measureRig(api, folder, manifestName, track, deform) {
  const definition = JSON.parse(await readFile(join(folder, manifestName), "utf8"));
  const file = join(folder, definition.FileReferences.Moc);
  const bytes = await readFile(file);
  const moc = api.Moc.fromArrayBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  assert.ok(moc, "Cubism must accept the model.");
  const model = api.Model.fromMoc(moc);
  const { parameters: p, drawables: d } = model;
  model.update();
  const defaults = p.values.slice();
  const core = {
    getDrawableVertices: i => d.vertexPositions[i],
    getDrawableDynamicFlagVertexPositionsDidChange: () => false,
    getDrawableOpacity: i => d.opacities[i],
    getDrawableId: i => d.ids[i],
    getDrawableCount: () => d.count,
    getDrawableIndex: id => d.ids.indexOf(id),
  };
  const renderer = deform?.createDeformer(core);
  function render(input, capture = true) {
    const pose = { ...track.neutralPose, ...input };
    p.values.set(defaults);
    for (const [id, value] of Object.entries(pose)) {
      const i = p.ids.indexOf(id);
      if (i < 0 || p.keyCounts[i] < 2) continue;
      const range = id === "ParamAngleX" ? [-30, 30, 0] : track.parameterLimits[id];
      const [min, max] = range;
      let mapped;
      if (renderer && id === "ParamAngleX") mapped = track.softClampHeadAngle(value, 24);
      else if (renderer && id === "ParamAngleY") mapped = track.softClampHeadAngle(value, 24);
      else mapped = p.minimumValues[i] + (value - min) / (max - min) * (p.maximumValues[i] - p.minimumValues[i]);
      p.values[i] = Math.max(p.minimumValues[i], Math.min(p.maximumValues[i], mapped));
    }
    model.update();
    let result;
    const snapshot = () => {
      result = Array.from({ length: d.count }, (_, i) => ({
        opacity: core.getDrawableOpacity(i), vertices: Array.from(core.getDrawableVertices(i)),
      }));
    };
    if (capture) {
      // Keep breathing and physics time fixed while comparing authored geometry.
      if (renderer) renderer.render(pose, 0, snapshot);
      else snapshot();
    }
    return result;
  }
  try {
    const neutral = render({});
    const wide = render({ ParamMouthOpenY: .55, ParamMouthForm: .8 });
    const rounded = render({ ParamMouthOpenY: .55, ParamMouthForm: -.8 });
    const scenarios = [
      ["mouth open", { ParamMouthOpenY: .55 }],
      ["left blink", { ParamEyeLOpen: 0 }],
      ["right blink", { ParamEyeROpen: 0 }],
      ["gaze left", { ParamEyeBallX: -1 }],
      ["gaze right", { ParamEyeBallX: 1 }],
      ["gaze down", { ParamEyeBallY: -1 }],
      ["gaze up", { ParamEyeBallY: 1 }],
      ["yaw left", { ParamAngleX: -25 }],
      ["yaw right", { ParamAngleX: 25 }],
      ["pitch down", { ParamAngleY: -20 }],
      ["pitch up", { ParamAngleY: 20 }],
      ["roll left", { ParamAngleZ: -20 }],
      ["roll right", { ParamAngleZ: 20 }],
    ];
    const geometry = scenarios.map(([name, pose]) => ({ name, ...delta(neutral, render(pose), model.canvasinfo.PixelsPerUnit) }));
    const playback = { mouthClosures: 0, mouthOpenings: 0, independentBlinks: 0, modelUpdates: 0 };
    const displayed = { ...track.neutralPose };
    function play(target, count) {
      for (let frame = 0; frame < count; frame++) {
        track.followPose(displayed, { ...track.neutralPose, ...target }, step);
        render(displayed, false);
        playback.modelUpdates++;
      }
    }
    function normalized(id) {
      const i = p.ids.indexOf(id);
      if (i < 0 || p.keyCounts[i] < 2) return null;
      return (p.values[i] - p.minimumValues[i]) / (p.maximumValues[i] - p.minimumValues[i]);
    }
    for (let repeat = 0; repeat < 20; repeat++) {
      play({ ParamMouthOpenY: .55 }, 6);
      if (normalized("ParamMouthOpenY") >= .50) playback.mouthOpenings++;
      play({}, 6);
      if (normalized("ParamMouthOpenY") <= .05) playback.mouthClosures++;
    }
    for (const id of ["ParamEyeLOpen", "ParamEyeROpen"]) {
      const other = id === "ParamEyeLOpen" ? "ParamEyeROpen" : "ParamEyeLOpen";
      for (let repeat = 0; repeat < 20; repeat++) {
        play({}, 6);
        play({ [id]: 0 }, 6);
        if (normalized(id) <= .1 && normalized(other) >= .9) playback.independentBlinks++;
      }
    }
    play({}, 600);
    playback.silenceFinalMouth = round(normalized("ParamMouthOpenY"));
    return {
      manifest: manifestName,
      mocSha256: await digest(file),
      drawables: d.count,
      nativeMouthParameters: p.ids.flatMap((id, i) => id.includes("Mouth") ? [{
        id, keys: p.keyCounts[i], min: p.minimumValues[i], max: p.maximumValues[i], default: defaults[i],
      }] : []),
      usesEmberRuntimeDeformer: Boolean(renderer),
      normalizedParameterPlayback: playback,
      roundedVersusWide: delta(rounded, wide, model.canvasinfo.PixelsPerUnit),
      geometry,
      responsiveScenarios: geometry.filter(g => g.maxPx > .1 || g.changedOpacities > 0).length,
      scenarioCount: geometry.length,
    };
  } finally { model.release(); moc._release(); }
}

async function main() {
  const started = performance.now();
  const current = await import(pathToFileURL(join(currentFolder, "tracking.mjs")));
  const baseline = await import(pathToFileURL(join(baselineFolder, "tracking.mjs")));
  const deform = await import(pathToFileURL(join(currentFolder, "deform.mjs")));
  const api = await loadCore();
  const output = {
    generatedAtUtc: new Date().toISOString(),
    repeatCommand: "node benchmarks/rig-replay.mjs",
    scope: "Deterministic generated face controls through actual mapping, microphone mixing, 60 Hz response filtering and Cubism geometry.",
    limitations: [
      "Timing starts when a synthetic face control reaches the application. It excludes webcam exposure, inference, transport and display.",
      "The replay does not establish accuracy on a person's speech, visible artwork quality, physical latency or OBS and gameplay performance.",
      "Geometry displacement shows parameter response at fixed physics and breathing time. Different artwork and mesh counts prevent interpreting pixel magnitudes as quality scores.",
      "Cross-rig replay counts use Cubism's normalized parameter readback. They do not score the rendered eye or lip contours.",
      "Ember uses its web runtime deformer. Hiyori uses native keyed parameters with each model's parameter ranges.",
      "Common input minima and maxima map linearly to native minima and maxima. This covers Hiyori's mouth-form range of -2 to +1.",
      "Head geometry probes use a shared front-view range of -30 to +30. Ember applies its configured 24-degree soft cap. Full-profile artwork has a separate test.",
      "Native side profile transitions require the separate rendered continuity test.",
    ],
    protocol: {
      outputHz: 60, mouthThresholds: { open: .20, closed: .05 },
      mouthCycle: "100 ms open, then 100 ms lips closed with a lowered jaw and voice level 0.55. Repeat 20 times.",
      eyeCycle: "100 ms open, then 100 ms closed. Repeat 20 times on each eye independently.",
      silence: "10 seconds with closed lips, resting jaw and zero voice.",
      referenceSource: "https://github.com/Live2D/CubismWebSamples/tree/develop/Samples/Resources/Hiyori",
    },
    revisions: {
      baselineTrackingSha256: await digest(join(baselineFolder, "tracking.mjs")),
      currentTrackingSha256: await digest(join(currentFolder, "tracking.mjs")),
      currentDeformSha256: await digest(join(currentFolder, "deform.mjs")),
    },
    baselineSignals: runSignals(baseline),
    currentSignals: runSignals(current),
    rigs: {
      ember: await measureRig(api, join(root, "live2d-work", "runtime", "Ember Kettle"), "Ember Kettle.model3.json", current, deform),
      hiyori: await measureRig(api, referenceFolder, "Hiyori.model3.json", current),
    },
  };
  const s = output.currentSignals;
  assert.equal(s.mouthClosuresWithVoiceAndLoweredJaw.reachedThreshold, 20);
  assert.equal(s.mouthOpenings.reachedThreshold, 20);
  assert.equal(s.independentBlinks.detected, 40);
  assert.equal(s.independentBlinks.unwantedOtherEyeClosures, 0);
  assert.equal(s.tenSecondSilence.falseMouthOpenFrames, 0);
  assert.ok(s.gaze.every(v => v.correct));
  assert.ok(s.vowelForm.rounded < -.5 && s.vowelForm.wide > .5);
  assert.equal(s.microphoneFallback.closedCameraWithVoice, 0);
  assert.ok(s.microphoneFallback.missingCameraWithVoice > .3);
  for (const rig of Object.values(output.rigs)) {
    assert.equal(rig.normalizedParameterPlayback.mouthOpenings, 20);
    assert.equal(rig.normalizedParameterPlayback.mouthClosures, 20);
    assert.equal(rig.normalizedParameterPlayback.independentBlinks, 40);
    assert.equal(rig.normalizedParameterPlayback.silenceFinalMouth, 0);
    assert.equal(rig.responsiveScenarios, rig.scenarioCount);
  }
  output.elapsedWallMs = round(performance.now() - started);
  output.acceptance = { deterministicSignalsPassed: true, physicalAndVisualAcceptance: "Unmeasured by this replay" };
  const destination = process.argv[2] ? resolve(process.argv[2]) : join(root, "benchmarks", "rig-replay-results.json");
  await writeFile(destination, JSON.stringify(output, null, 2) + "\n");
  console.log(JSON.stringify({ destination, baseline: output.baselineSignals.mouthClosuresWithVoiceAndLoweredJaw,
    current: s.mouthClosuresWithVoiceAndLoweredJaw, blinks: s.independentBlinks, silence: s.tenSecondSilence,
    geometry: Object.fromEntries(Object.entries(output.rigs).map(([name, rig]) => [name, { responsive: rig.responsiveScenarios, scenarios: rig.scenarioCount, vowels: rig.roundedVersusWide }])) }, null, 2));
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
