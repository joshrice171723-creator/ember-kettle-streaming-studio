import * as THREE from "three";

const { clamp, degToRad, smoothstep } = THREE.MathUtils;
const down = new THREE.Vector3(0, -1, 0);
const toward = new THREE.Vector3(),
  local = new THREE.Vector3(),
  inverse = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const presets = {
  laugh: { smile: 0.83, open: 0.53, brow: 0.32 },
  surprise: { open: 0.62, brow: 0.86 },
  frustration: { brow: -0.66 },
  concentration: { brow: -0.38 },
};
const dead = (n, zone) => Math.sign(n) * Math.max(0, Math.abs(n) - zone);
const finite = (value, defaultValue = 0) => (Number.isFinite(value) ? value : defaultValue);

function direction(bone) {
  return (
    Array.isArray(bone?.direction) &&
    bone.direction.length === 3 &&
    bone.direction.every(Number.isFinite) &&
    finite(bone.weight) > 0.05
  );
}

function armPose(arm, tracking, shrug, dt, instant) {
  const blend = instant ? 1 : 1 - Math.exp(-11 * dt);
  const upper = tracking?.upper,
    lower = tracking?.lower;
  const hasWrist = direction(lower) && lower.weight >= 0.4;
  toward.copy(arm.rest);
  if (direction(upper)) {
    const lift = hasWrist
      ? smoothstep(upper.direction[1], -0.78, -0.26)
      : smoothstep(upper.direction[1], -0.3, 0.08);
    toward.lerp(local.fromArray(upper.direction).normalize(), clamp(upper.weight * lift, 0, 1)).normalize();
  }
  arm.upper.lerp(toward, blend).normalize();
  arm.shoulder.position.y = arm.y + 0.035 * shrug;
  arm.shoulder.quaternion.setFromUnitVectors(down, arm.upper);
  toward.copy(arm.upper);
  if (hasWrist) {
    const lift = Math.max(smoothstep(arm.upper.y, -0.68, -0.26), smoothstep(lower.direction[1], -0.8, -0.1));
    toward.lerp(local.fromArray(lower.direction).normalize(), clamp(lower.weight * lift, 0, 1)).normalize();
  }
  arm.lower.lerp(toward, blend).normalize();
  inverse.copy(arm.shoulder.quaternion).invert();
  local.copy(arm.lower).applyQuaternion(inverse);
  arm.elbow.quaternion.setFromUnitVectors(down, local);
  // The camera supplies segment directions. Use a relaxed wrist flex when the hand reaches forward.
  arm.wrist.rotation.x = -0.2 * smoothstep(arm.lower.z, 0.23, 0.9);
}

export function makeRig(model) {
  const part = (name) => {
    const obj = model.getObjectByName(name);
    if (!obj) throw new Error("Missing model part " + name);
    return obj;
  };
  const hips = part("Hips"),
    spine = part("Spine"),
    head = part("Head"),
    pony = part("Ponytail");
  const arms = {},
    eyes = {};
  for (const [side, sg] of [
    ["L", -1],
    ["R", 1],
  ]) {
    const shoulder = part("Shoulder_" + side);
    const rest = new THREE.Vector3(sg * 0.13, -1, 0.045).normalize();
    arms[side] = {
      shoulder,
      elbow: part("Elbow_" + side),
      wrist: part("Wrist_" + side),
      rest,
      upper: rest.clone(),
      lower: rest.clone(),
      y: shoulder.position.y,
    };
    eyes[side] = {
      iris: part("Amber_iris_" + side),
      lid: part("Upper_lid_" + side),
      lash: part("Upper_lash_" + side),
      brow: part("Brow_" + side),
      open: 1,
      hold: 0,
    };
  }
  const mouths = ["cavity", "tongue", "upper", "lower"].map((s) => part("Mouth_" + s));
  const joints = [hips, spine, head, pony];
  const faces = [mouths[0]];
  for (const s of ["L", "R"]) {
    joints.push(arms[s].shoulder, arms[s].elbow, arms[s].wrist, eyes[s].brow);
    faces.push(eyes[s].lid, eyes[s].iris);
  }
  const sampled = new Float32Array(
    joints.length * 7 + faces.reduce((n, m) => n + m.morphTargetInfluences.length, 0),
  );
  const displayed = new Float32Array(sampled.length).fill(Infinity);
  function changedSinceDraw() {
    let i = 0;
    for (const joint of joints) {
      joint.position.toArray(sampled, i);
      i += 3;
      joint.quaternion.toArray(sampled, i);
      i += 4;
    }
    for (const face of faces) for (const weight of face.morphTargetInfluences) sampled[i++] = weight;
    if (!sampled.some((v, index) => Math.abs(v - displayed[index]) > 0.0015)) return false;
    displayed.set(sampled);
    return true;
  }
  const state = {},
    zero = spine.position.y;
  const influence = (mesh, key, value) => {
    mesh.morphTargetInfluences[mesh.morphTargetDictionary[key]] = value;
  };
  const mix = (key, n, speed, dt, instant) =>
    (state[key] = instant ? n : (state[key] ?? 0) + (n - (state[key] ?? 0)) * (1 - Math.exp(-speed * dt)));
  return (pose = {}, options = {}) => {
    const { dt = 1 / 30, instant = false, now = performance.now(), idle = false, expression } = options;
    const exp = presets[expression] ?? {};
    const get = (name, fallback = 0) => finite(pose[name], fallback);
    const follow = (key, n, speed = 13) => mix(key, n, speed, dt, instant);
    const yaw = follow("yaw", clamp(dead(get("ParamAngleX"), 5) * 0.85, -67, 67));
    const pitch = follow("pitch", clamp(dead(get("ParamAngleY"), 3) * 0.85, -27, 27));
    const roll = follow("roll", clamp(dead(get("ParamAngleZ"), 3) * 0.85, -24, 24));
    const bodyYaw = follow("by", clamp(dead(get("ParamBodyAngleX"), 0.45) * 2.8, -32, 32), 11);
    const bodyPitch = follow("bp", clamp(dead(get("ParamBodyAngleY"), 0.45) * 1.1, -12, 12), 11);
    const bodyRoll = follow("br", clamp(dead(get("ParamBodyAngleZ"), 0.45) * 1.1, -14, 14), 11);
    hips.rotation.y = degToRad(bodyYaw * 0.31);
    spine.rotation.set(
      degToRad(-0.49 * bodyPitch),
      degToRad(bodyYaw * 0.75),
      degToRad(-0.64 * bodyRoll),
      "YXZ",
    );
    spine.position.y = zero + (instant ? 0 : Math.sin(now * 0.0024) * 0.0025);
    euler.set(degToRad(-pitch), degToRad(yaw), degToRad(-roll));
    head.quaternion
      .copy(hips.quaternion)
      .multiply(spine.quaternion)
      .invert()
      .multiply(inverse.setFromEuler(euler));
    pony.rotation.z = follow("pony", clamp(-yaw * 0.0027 - roll * 0.004, -0.22, 0.22), 8);
    const gx = get("ParamChibiGazeX", get("ParamEyeBallX")),
      gy = get("ParamChibiGazeY", get("ParamEyeBallY"));
    const idlePhase = now % 4700;
    const idleOpen = idlePhase < 116 ? idlePhase / 116 : idlePhase > 4580 ? (4700 - idlePhase) / 120 : 1;
    const openness = ["L", "R"].map((s) => (idle ? idleOpen : clamp(get("ParamEye" + s + "Open", 1), 0, 1)));
    const safe = Math.min(...openness) > 0.3;
    const gazeX = safe ? follow("gx", clamp(dead(gx, 0.18), -0.72, 0.72), 8) : (state.gx ?? 0);
    const gazeY = safe ? follow("gy", clamp(dead(gy, 0.18), -0.68, 0.68), 8) : (state.gy ?? 0);
    for (const [i, s] of ["L", "R"].entries()) {
      const eye = eyes[s],
        raw = openness[i],
        other = openness[1 - i];
      if (!instant && !idle && ((raw < 0.23 && other < 0.23) || (raw < 0.13 && other > 0.45)))
        eye.hold = now + 104;
      const target = instant || idle ? raw : now < eye.hold ? 0 : raw > 0.64 ? 1 : eye.open;
      eye.open = instant ? target : eye.open + clamp(target - eye.open, -dt / 0.113, dt / 0.148);
      const blink = 1 - eye.open * (1 - clamp(get("ParamEye" + s + "Smile", exp.smile ?? 0), 0, 1) * 0.2);
      influence(eye.lid, "Blink", blink);
      influence(eye.lash, "Blink", blink);
      influence(eye.iris, "LookLeft", Math.max(0, -gazeX) / 0.72);
      influence(eye.iris, "LookRight", Math.max(0, gazeX) / 0.72);
      influence(eye.iris, "LookUp", Math.max(0, gazeY) / 0.68);
      influence(eye.iris, "LookDown", Math.max(0, -gazeY) / 0.68);
      eye.brow.position.y = follow(
        "brow" + s,
        clamp(get("ParamBrow" + s + "Y") + (exp.brow ?? 0), -1, 1) * 0.024,
        16,
      );
      const shrug = follow(
        "shrug" + s,
        dead(get(s === "L" ? "ParamShoulderLeft" : "ParamShoulderRight"), 0.12),
      );
      armPose(arms[s], pose.boromarArms?.[s === "L" ? "left" : "right"], shrug, dt, instant);
    }
    const open = follow("mouth", clamp(Math.max(get("ParamMouthOpenY"), exp.open ?? 0), 0, 1), 27);
    for (const m of mouths) influence(m, "Speak", open);
    return changedSinceDraw();
  };
}
