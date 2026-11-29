import * as THREE from "three";

const pi = Math.PI;
const softBall = new THREE.SphereGeometry(1, 20, 14);
const pin = new THREE.SphereGeometry(1, 10, 6);
const ring = new THREE.TorusGeometry(1, 0.07, 8, 32);
const jointRing = new THREE.TorusGeometry(1, 0.13, 8, 24);

function surface(color, metalness, roughness, emissive = 0, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity });
}

const iron = surface(0x41404a, 0.72, 0.30);
const gunmetal = surface(0x272631, 0.66, 0.40);
const steel = surface(0x66646a, 0.73, 0.27);
const copper = surface(0xc27240, 0.76, 0.30);
const gold = surface(0xefaf63, 0.66, 0.24);
const blackened = surface(0x28161a, 0.38, 0.49);
const grip = surface(0x623a2b, 0.19, 0.57);
const fire = surface(0xffa226, 0.14, 0.28, 0xff7919, 0.88);
const fireCore = surface(0xffd574, 0.09, 0.25, 0xffa440, 0.85);
const iris = surface(0xff8b19, 0.06, 0.31, 0xf56807, 0.57);
const pupil = surface(0x261218, 0.12, 0.28, 0x351008, 0.15);
const highlight = new THREE.MeshBasicMaterial({ color: 0xfff2d3, toneMapped: false });

function group(parent, x = 0, y = 0, z = 0) {
  const child = new THREE.Group();
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function mesh(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const child = new THREE.Mesh(geometry, material);
  child.position.set(x, y, z);
  child.scale.set(sx, sy, sz);
  parent.add(child);
  return child;
}

function oval(parent, material, x, y, z, sx, sy, sz) {
  return mesh(parent, softBall, material, x, y, z, sx, sy, sz);
}

function bolt(parent, x, y, z, radius = 0.04, material = copper) {
  return mesh(parent, pin, material, x, y, z, radius, radius, radius * 0.45);
}

function lathe(parent, profile, material, x, y, z, depth = 1) {
  const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 48);
  return mesh(parent, geometry, material, x, y, z, 1, 1, depth);
}

function collar(parent, material, y, radius, depth, band = 1) {
  const trim = mesh(parent, ring, material, 0, y, 0, radius, radius * depth, band);
  trim.rotation.x = pi / 2;
  return trim;
}

function curve(points) {
  return new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
}

function tubing(parent, path, radius, material, segments = 30) {
  return mesh(parent, new THREE.TubeGeometry(path, segments, radius, 10, false), material, 0, 0, 0);
}

function taperedPipe(parent, path, material) {
  const spans = 32;
  const sides = 12;
  const frame = path.computeFrenetFrames(spans, false);
  const positions = [];
  const indices = [];
  for (let i = 0; i <= spans; i++) {
    const t = i / spans;
    const center = path.getPointAt(t);
    const radius = 0.16 - 0.069 * t + 0.035 * Math.sin(t * pi);
    for (let j = 0; j <= sides; j++) {
      const a = 2 * pi * j / sides;
      const point = center.clone()
        .addScaledVector(frame.normals[i], radius * Math.cos(a))
        .addScaledVector(frame.binormals[i], radius * Math.sin(a));
      positions.push(point.x, point.y, point.z);
      if (i < spans && j < sides) {
        const id = i * (sides + 1) + j;
        indices.push(id, id + 1, id + sides + 1, id + 1, id + sides + 2, id + sides + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(parent, geometry, material, 0, 0, 0);
  for (const t of [0.12, 0.29, 0.49, 0.72, 1]) {
    const center = path.getPointAt(t);
    const r = 0.184 - .069 * t + .035 * Math.sin(t * pi);
    const trim = mesh(parent, jointRing, t === 1 ? gold : blackened, center.x, center.y, center.z, r, r, r);
    trim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), path.getTangentAt(t));
    if (t === 1) {
      const throat = oval(parent, blackened, center.x, center.y, center.z, r * 0.86, r * 0.86, 0.018);
      throat.quaternion.copy(trim.quaternion);
    }
  }
}

function createArm(parent, side) {
  const shoulder = group(parent, side * 0.82, 1.23, -0.015);
  oval(shoulder, blackened, 0, 0, 0, .18, .19, .17);
  oval(shoulder, copper, side * .07, -.065, .045, .21, .25, .19);
  oval(shoulder, iron, side * .075, -.113, .111, .19, .18, .14);
  bolt(shoulder, side * .10, -.09, .246, .032, gold);
  const upper = group(shoulder);
  oval(upper, grip, 0, -.23, 0, .135, .288, .14);
  const elbow = group(upper, 0, -.46);
  oval(elbow, blackened, 0, 0, 0, .139, .148, .145);
  oval(elbow, iron, 0, -.185, 0, .16, .237, .158);
  oval(elbow, gunmetal, 0, -.17, .106, .133, .185, .076);
  for (const x of [-.074, .074]) bolt(elbow, x, -.17, .174, .024, copper);
  const cuff = group(elbow, 0, -.35);
  collar(cuff, gold, 0, .134, .93, .55);
  const hand = group(elbow, 0, -.438);
  oval(hand, grip, 0, 0, .008, .173, .167, .146);
  oval(hand, iron, 0, -.016, .097, .143, .116, .081);
  for (let i = 0; i < 3; i++) {
    oval(hand, grip, -.09 + i * .09, -.083, .105, .05, .089, .066);
  }
  oval(hand, grip, side * -.13, -.026, .1, .055, .09, .069);
  return { shoulder, upper, elbow };
}

function createBody(root) {
  const torso = group(root);
  const casing = [[0, .20], [.40, .20], [.53, .23], [.67, .34], [.81, .48], [.91, .71],
    [.90, .93], [.83, 1.12], [.75, 1.29], [.59, 1.45], [.37, 1.54], [0, 1.54]];
  lathe(torso, casing, gunmetal, 0, 0, 0, .73);
  collar(torso, iron, .36, .681, .74, .37);
  collar(torso, copper, .40, .723, .73, .33);
  collar(torso, copper, 1.31, .727, .73, .31);
  collar(torso, steel, 1.36, .678, .74, .36);
  lathe(torso, [[.28, 1.42], [.48, 1.43], [.48, 1.49], [.33, 1.63], [.23, 1.63]], blackened, 0, 0, 0);
  collar(torso, copper, 1.505, .455, .97, .51);
  collar(torso, gold, 1.574, .354, .97, .27);

  const grille = group(torso, 0, .82, .606);
  oval(grille, copper, 0, 0, -.01, .522, .354, .111);
  oval(grille, blackened, 0, .01, .04, .47, .302, .096);
  for (let i = -2; i <= 2; i++) {
    const x = .155 * i;
    const tall = 1 - .105 * Math.abs(i);
    oval(grille, iron, x, .012, .12, .071, .244 * tall, .04);
    oval(grille, fire, x, .012, .153, .050, .196 * tall, .026);
    oval(grille, fireCore, x, -.088, .175, .032, .085 * tall, .016);
  }
  for (const sign of [-1, 1]) {
    bolt(grille, sign * .445, 0, .126, .041, gold);
    const boot = group(root, sign * .454, .164, .087);
    boot.rotation.y = sign * .12;
    oval(boot, iron, 0, 0, 0, .307, .182, .383);
    oval(boot, blackened, 0, -.115, .023, .312, .061, .391);
    oval(boot, copper, 0, -.017, .282, .294, .121, .177);
    oval(boot, gunmetal, 0, .045, .072, .276, .146, .277);
    for (const x of [-.115, .115]) bolt(boot, x, .015, .432, .027, gold);
  }
  return { torso, arms: [-1, 1].map(side => createArm(torso, side)) };
}

function createEyelid(parent) {
  const segments = 24;
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const indices = [];
  for (let i = 0; i < segments; i++) {
    const top = i * 2;
    indices.push(top, top + 1, top + 2, top + 1, top + 3, top + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const metal = steel.clone();
  metal.side = THREE.DoubleSide;
  const lid = mesh(parent, geometry, metal, 0, 0, .155);
  lid.frustumCulled = false;
  return closure => {
    lid.visible = closure > .025;
    if (!lid.visible) return;
    for (let i = 0; i <= segments; i++) {
      const u = 2 * i / segments - 1;
      const edge = .249 * Math.sqrt(Math.max(0, 1 - u * u));
      const covered = edge * (1 - 2.06 * closure);
      geometry.attributes.position.setXYZ(i * 2, .296 * u, edge, 0);
      geometry.attributes.position.setXYZ(i * 2 + 1, .296 * u, covered, .013 * (1 - u * u));
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

function createEye(head, side) {
  const housing = group(head, side * .382, .757, .801);
  housing.rotation.y = side * .242;
  housing.rotation.z = side * -.13;
  oval(housing, blackened, 0, 0, 0, .338, .294, .107);
  mesh(housing, ring, copper, 0, 0, .071, .318, .268, .48);
  oval(housing, fireCore, 0, 0, .081, .283, .233, .036);
  const gaze = group(housing, 0, 0, .11);
  oval(gaze, iris, 0, 0, 0, .125, .172, .011);
  oval(gaze, pupil, 0, 0, .008, .069, .133, .009);
  oval(gaze, highlight, .038, .070, .02, .034, .046, .005);
  oval(gaze, highlight, -.027, -.079, .020, .013, .016, .004);
  const lid = createEyelid(housing);
  // The brow and eyelid have separate pivots.
  const brow = group(housing, 0, .257, .065);
  const accent = curve([[-.281, -.03, -.008], [-.179, .073, .017], [-.022, .107, .043],
    [.141, .068, .026], [.262, -.054, -.02]]);
  tubing(brow, accent, .041, gunmetal, 18);
  tubing(brow, accent, .013, copper, 18).position.set(0, .029, .028);
  return { gaze, lid, brow };
}

function mouthDepth(x, y) {
  const shellHeight = Math.sqrt(Math.max(0, 1 - (x / .840) ** 2 - ((y - .202) / .461) ** 2));
  const maskHeight = Math.sqrt(Math.max(0, 1 - (x / .899) ** 2 - ((y - .228) / .505) ** 2));
  return Math.max(.535 + .357 * shellHeight, .48 + .386 * maskHeight) + .027;
}

function mouthSurface(parent, material, depth) {
  const edges = 40;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array((edges + 2) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array((edges + 2) * 2), 2);
  const triangles = [];
  uv.setXY(0, .5, .5);
  for (let i = 0; i <= edges; i++) {
    const theta = i * 2 * pi / edges;
    uv.setXY(i + 1, .5 + .5 * Math.cos(theta), .5 + .5 * Math.sin(theta));
    if (i < edges) triangles.push(0, i + 1, i + 2);
  }
  geometry.setIndex(triangles);
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", uv);
  const drawing = mesh(parent, geometry, material, 0, 0, depth);
  drawing.frustumCulled = false;
  return ({ halfWidth, halfHeight, smile, open }) => {
    position.setXYZ(0, 0, -open * .045, mouthDepth(0, -open * .045));
    for (let i = 0; i <= edges; i++) {
      const theta = i * 2 * pi / edges;
      const horizontal = Math.cos(theta);
      const vertical = Math.sin(theta);
      const x = halfWidth * horizontal;
      const y = halfHeight * vertical * (vertical > 0 ? .78 : 1.21)
        - open * .045 + smile * horizontal * horizontal;
      position.setXYZ(i + 1, x, y, mouthDepth(x, y));
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

function createMouth(head) {
  const mount = group(head, 0, .382, 0);
  const mouthTexture = new THREE.DataTexture(new Uint8Array([
    255, 196, 63, 255, 247, 137, 24, 255, 187, 68, 9, 255,
    94, 25, 8, 255, 45, 11, 9, 255, 22, 9, 13, 255,
  ]), 1, 6);
  mouthTexture.colorSpace = THREE.SRGBColorSpace;
  mouthTexture.magFilter = THREE.LinearFilter;
  mouthTexture.minFilter = THREE.LinearFilter;
  mouthTexture.needsUpdate = true;
  const mouthMaterial = new THREE.MeshBasicMaterial({ map: mouthTexture });
  const outline = mouthSurface(mount, blackened, 0);
  const inner = mouthSurface(mount, mouthMaterial, .004);
  return (open, rounded, stretch, smile) => {
    const halfWidth = .27 + .115 * stretch - .089 * rounded + .021 * open;
    const halfHeight = .021 + .144 * open + .027 * rounded;
    const corners = .035 + .085 * smile;
    outline({ halfWidth: halfWidth + .020, halfHeight: halfHeight + .019, smile: corners, open });
    inner({ halfWidth, halfHeight, smile: corners, open });
  };
}

function createHead(torso) {
  const head = group(torso, 0, 1.48, 0);
  head.rotation.order = "YXZ";
  const shell = [[0, 0], [.37, -.01], [.56, .04], [.73, .15], [.91, .31], [1.01, .53],
    [1.00, .72], [.935, .91], [.815, 1.09], [.648, 1.225], [.48, 1.31], [.28, 1.355], [0, 1.355]];
  lathe(head, shell, iron, 0, 0, 0, .80);
  oval(head, gunmetal, 0, .61, .48, .899, .505, .386);
  oval(head, iron, 0, .584, .535, .840, .461, .357);
  collar(head, copper, .155, .748, .80, .43);
  collar(head, steel, .183, .792, .80, .37);
  collar(head, steel, 1.049, .859, .80, .36);
  collar(head, blackened, 1.092, .814, .80, .49);
  collar(head, copper, 1.124, .770, .80, .56);
  collar(head, gold, 1.147, .738, .80, .25);
  lathe(head, [[0, 1.31], [.25, 1.31], [.25, 1.38], [.16, 1.42], [.16, 1.49],
    [.235, 1.53], [.225, 1.58], [0, 1.595]], copper, 0, 0, 0);
  collar(head, gold, 1.55, .228, 1, .27);
  const handle = curve([[-.57, 1.12, -.08], [-.68, 1.59, -.08], [-.49, 1.84, -.14],
    [0, 1.96, -.16], [.48, 1.85, -.14], [.68, 1.59, -.08], [.57, 1.12, -.08]]);
  tubing(head, handle, .101, blackened, 40);
  const handleGrip = curve([[-.53, 1.82, -.13], [-.39, 1.91, -.15], [0, 1.962, -.16],
    [.38, 1.92, -.15], [.534, 1.822, -.13]]);
  tubing(head, handleGrip, .108, grip, 28);
  for (let i = 0; i < 7; i++) {
    const t = (i + .5) / 7;
    const mark = handleGrip.getPointAt(t);
    const wrap = mesh(head, ring, copper, mark.x, mark.y, mark.z, .104, .104, .56);
    wrap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), handleGrip.getTangentAt(t));
  }
  const plate = mesh(head, new THREE.BoxGeometry(.143, .143, .057), copper, 0, 1.015, .811);
  plate.rotation.z = pi / 4;
  bolt(head, 0, 1.018, .852, .039, gold);
  const slots = [];
  for (const side of [-1, 1]) {
    const horn = curve([[.82 * side, .80, -.027], [1.08 * side, .842, -.031], [1.224 * side, 1.033, -.067],
      [1.15 * side, 1.258, -.085], [1.083 * side, 1.429, -.117], [1.232 * side, 1.554, -.128]]);
    oval(head, blackened, side * .817, .807, -.02, .19, .21, .203);
    taperedPipe(head, horn, copper);
    for (let i = 0; i < 3; i++) {
      const slot = oval(head, fire, side * (.741 + .058 * i), .44 - .036 * i, .684 - .055 * i, .023, .047, .014);
      slot.rotation.z = side * -.50;
      slots.push(slot);
    }
    bolt(head, side * .716, .634, .721, .039, gold);
    bolt(head, side * .556, .232, .678, .033, gold);
    bolt(head, side * .692, 1.024, .518, .035, copper);
  }
  return { head, eyes: [-1, 1].map(side => createEye(head, side)), mouth: createMouth(head), slots };
}

export function createEmber() {
  const root = new THREE.Group();
  root.name = "Ember Kettle";
  const body = createBody(root);
  const face = createHead(body.torso);
  return { root, ...body, ...face };
}
