const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const dead = (v, width) => Math.sign(v) * Math.max(0, Math.abs(v) - width);
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function smooth(low, high, value) {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}
const expressions = {
  laugh: { brow: 0.32, smile: 0.75, open: 0.5 },
  surprise: { brow: 0.8, open: 0.57 },
  frustration: { brow: -0.65 },
  concentration: { brow: -0.37 },
};

function segment(bone) {
  if (
    !Array.isArray(bone?.direction) ||
    bone.direction.length !== 3 ||
    !bone.direction.every(Number.isFinite) ||
    !Number.isFinite(bone.weight)
  )
    return null;
  const [x, y, z] = bone.direction;
  const length = Math.hypot(x, y, z);
  if (length < 0.15 || bone.weight < 0.05) return null;
  return { x: x / length, y: y / length, z: z / length, weight: clamp(bone.weight, 0, 1) };
}

function armTargets(tracking, side) {
  const upper = segment(tracking?.upper),
    lower = segment(tracking?.lower);
  const wrist = lower && lower.weight > 0.32;
  const rest = side * 0.13;
  let lift = 0,
    shortUpper = 0,
    bend = 0,
    shortLower = 0,
    depth = 0;
  if (upper) {
    const confidence = upper.weight * (wrist ? smooth(-0.93, -0.46, upper.y) : smooth(-0.6, -0.05, upper.y));
    let outward = Math.atan2(-side * upper.x, -upper.y);
    if (outward < -2.4) outward += Math.PI * 2;
    lift = (side * clamp(outward, -0.78, 2.88) - rest) * confidence;
    shortUpper = 0.52 * Math.abs(upper.z) ** 2 * confidence;
  }
  if (wrist) {
    const follow =
      lower.weight *
      Math.max(smooth(-0.88, -0.3, lower.y), smooth(0.12, 0.85, Math.abs(lift)), smooth(0.45, 0.9, lower.z));
    const aim = Math.atan2(-lower.x, -lower.y);
    bend = clamp(delta(aim - rest - lift), -2.25, 2.25) * follow;
    shortLower = 0.48 * Math.abs(lower.z) ** 2 * follow;
    depth = Math.max(lower.z, (upper?.z ?? 0) * 0.7) * follow;
  }
  return [lift, bend, shortUpper, shortLower, depth];
}

export function createPose() {
  const last = Object.create(null),
    hold = [0, 0],
    front = [false, false];
  function step(packet = {}, options = {}) {
    const { dt = 1 / 30, now = 1000, instant = false, idle = false } = options;
    const get = (key, fallback = 0) => finite(packet?.[key], fallback);
    function ease(key, target, rate) {
      const previous = last[key] ?? 0;
      return (last[key] = instant ? target : previous + (target - previous) * (1 - Math.exp(-rate * dt)));
    }
    const style = expressions[options.expression] ?? {};
    const yaw = ease("yaw", clamp(dead(get("ParamAngleX"), 4) / 43, -1, 1), 10);
    const pitch = ease("pitch", clamp(dead(get("ParamAngleY"), 3) / 24, -1, 1), 10);
    const roll = ease("roll", clamp(dead(get("ParamAngleZ"), 2.4) * 0.012, -0.235, 0.235), 12);
    const bodyYaw = ease("bodyYaw", clamp(dead(get("ParamBodyAngleX"), 0.45) / 9, -1, 1), 9);
    const lean = ease("lean", clamp(dead(get("ParamBodyAngleZ"), 0.5) * 0.011, -0.125, 0.125), 10);
    const bodyPitch = ease("bodyPitch", clamp(dead(get("ParamBodyAngleY"), 0.5) / 9, -1, 1), 9);
    const breathing = instant ? 0 : 1.8 * Math.sin(now * 0.00205);
    const beat = (now + 1700) % 4820;
    const restingLid = beat < 115 ? 1 - beat / 115 : beat > 4700 ? (beat - 4700) / 120 : 0;
    const lids = [],
      brows = [],
      arms = [],
      shrugs = [];
    for (const [index, letter, side, name] of [
      [0, "L", 1, "left"],
      [1, "R", -1, "right"],
    ]) {
      const raw = clamp(get("ParamEye" + letter + "Open", 1), 0, 1);
      const smile = Math.max(get("ParamEye" + letter + "Smile"), style.smile ?? 0);
      if (!instant && !idle && raw < 0.2) hold[index] = now + 82;
      let closing = idle ? restingLid : 1 - smooth(0.18, 0.73, raw);
      if (instant) closing = 1 - raw;
      else if (!idle && now < hold[index]) closing = 1;
      closing = Math.max(closing, clamp(smile, 0, 1) * 0.16);
      const key = "lid" + index,
        previous = last[key] ?? 0;
      const value = instant ? closing : previous + clamp(closing - previous, -dt / 0.155, dt / 0.092);
      lids.push((last[key] = value));
      brows.push(ease("brow" + index, clamp(get("ParamBrow" + letter + "Y") + (style.brow ?? 0), -1, 1), 12));
      const target = armTargets(packet?.boromarArms?.[name], side);
      const a = target.map((number, j) => ease(name + j, number, j === 4 ? 8 : 11));
      front[index] = a[4] > (front[index] ? 0.32 : 0.52);
      arms.push(a.slice(0, 4));
      shrugs.push(
        ease(
          "shrug" + index,
          clamp(dead(get(index ? "ParamShoulderRight" : "ParamShoulderLeft"), 0.18), -1, 1),
          10,
        ),
      );
    }
    const gaze = (axis, maxPixels) => {
      const key = "gaze" + axis;
      if (Math.max(...lids) > 0.54 && !instant) return last[key] ?? 0;
      const value = get("ParamChibiGaze" + axis, get("ParamEyeBall" + axis));
      return ease(key, clamp(dead(value, 0.19) / 0.76, -1, 1) * maxPixels, 7);
    };
    const mouth = ease("mouth", clamp(Math.max(get("ParamMouthOpenY"), style.open ?? 0), 0, 1), 25);
    const pony = ease("pony", clamp(-yaw * 0.07 - roll * 0.24, -0.12, 0.12), 5);
    return {
      head: [yaw, pitch, roll, pony],
      body: [bodyYaw, bodyPitch, lean, breathing],
      face: [gaze("X", 23), -gaze("Y", 7), ...brows],
      lids,
      mouth,
      arms,
      shrugs,
      front: [...front],
    };
  }
  return step;
}

export function drawOrder(pose, steps) {
  const sequence = [];
  const put = (start, end) => {
    for (let i = start; i <= end; i++) sequence.push(i);
  };
  const frontArms = [];
  put(1, 32);
  if (pose.front[0]) frontArms.push("leftArmOver");
  if (pose.front[1]) frontArms.push("rightArmOver");
  put(33, 53);
  const mouth = Math.round(pose.mouth * steps);
  if (mouth === 0) put(54, 56);
  else sequence.push(mouth === steps ? 57 : "mouth" + mouth);
  for (const [side, base, prefix] of [
    [0, 58, "left"],
    [1, 68, "right"],
  ]) {
    put(base, base + 4);
    const lid = Math.round(pose.lids[side] * steps);
    if (lid === 0) put(base + 5, base + 6);
    else if (lid === steps / 2) sequence.push(base + 7);
    else if (lid === steps) sequence.push(base + 8);
    else sequence.push(prefix + lid);
    sequence.push(base + 9);
  }
  put(78, 100);
  return sequence.concat(frontArms);
}
