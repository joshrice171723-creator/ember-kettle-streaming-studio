const degrees = Math.PI / 180;

const faceLimits = {
  yaw: [-32, 32], pitch: [-22, 22], roll: [-24, 24],
  gazeX: [-1, 1], gazeY: [-1, 1],
  blinkLeft: [0, 1], blinkRight: [0, 1],
  browLeft: [-1, 1], browRight: [-1, 1],
  jaw: [0, 1], round: [0, 1], stretch: [0, 1], smile: [0, 1],
};
const bodyLimits = {
  twist: [-24, 24], lean: [-15, 15], shrug: [-1, 1],
  armLeft: [-15, 105], armRight: [-15, 105],
  liftLeft: [-28, 62], liftRight: [-28, 62],
  elbowLeft: [0, 103], elbowRight: [0, 103],
};

const clamp = (v, low, high) => Math.max(low, Math.min(high, Number.isFinite(v) ? v : 0));
const blend = (value, target, seconds, response) => value + (target - value) * (1 - Math.exp(-seconds / response));
const defaults = Object.fromEntries([...Object.keys(faceLimits), ...Object.keys(bodyLimits)].map(key => [key, 0]));

export function createMotion(rig) {
  const value = { ...defaults };
  let blinkLeftUntil = 0;
  let blinkRightUntil = 0;

  function update(pose, now, seconds) {
    const face = pose?.face || {};
    const body = pose?.body || {};
    for (const [key, limits] of Object.entries(faceLimits)) {
      const response = key.startsWith("blink") ? .026 : key === "jaw" ? .043 : .068;
      value[key] = blend(value[key], clamp(face[key], ...limits), seconds, response);
    }
    for (const [key, limits] of Object.entries(bodyLimits)) {
      value[key] = blend(value[key], clamp(body[key], ...limits), seconds, .15);
    }
    if (face.blinkLeft > .66) blinkLeftUntil = now + 48;
    if (face.blinkRight > .66) blinkRightUntil = now + 48;
    value.blinkLeft = Math.max(value.blinkLeft, now < blinkLeftUntil ? .78 : 0);
    value.blinkRight = Math.max(value.blinkRight, now < blinkRightUntil ? .78 : 0);

    rig.torso.rotation.set(0, value.twist * degrees, value.lean * degrees);
    rig.head.rotation.set(-value.pitch * degrees, value.yaw * degrees, value.roll * degrees);
    for (const [i, arm] of rig.arms.entries()) {
      const side = i === 0 ? -1 : 1;
      const key = i === 0 ? "Left" : "Right";
      arm.shoulder.position.y = 1.23 + value.shrug * .095;
      arm.upper.rotation.set((-17 - value["lift" + key]) * degrees, 0,
        side * (11 + value["arm" + key]) * degrees);
      arm.elbow.rotation.x = (-27 - value["elbow" + key] * .61) * degrees;
    }
    for (const [i, eye] of rig.eyes.entries()) {
      eye.gaze.position.x = value.gazeX * .103;
      eye.gaze.position.y = value.gazeY * .068;
      const brow = value[i === 0 ? "browLeft" : "browRight"];
      eye.brow.position.y = .257 + brow * .065;
      eye.brow.rotation.z = brow * (i === 0 ? .10 : -.10);
      eye.lid(value[i === 0 ? "blinkLeft" : "blinkRight"]);
    }

    // Video gives mouth shape. The microphone reinforces speech or drives a fallback.
    const voice = pose?.muted ? 0 : clamp(pose?.voice, 0, 1);
    const visibleJaw = Math.max(0, value.jaw - .045) * 1.34;
    const jaw = pose?.muted ? 0 : clamp(Math.max(visibleJaw, voice * (pose?.face ? .28 : .88)), 0, 1);
    const round = pose?.muted ? 0 : value.round;
    const stretch = pose?.muted ? 0 : value.stretch;
    rig.mouth(jaw, round, stretch, value.smile);
  }
  return { update };
}
