import * as THREE from "/vendor/three.module.js";

const size = 512;
const clamp = THREE.MathUtils.clamp;
const smoothstep = THREE.MathUtils.smoothstep;

// A cylindrical texture keeps the beard continuous around both sides of the jaw.
export function makeComplexion() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  const base = g.createLinearGradient(0, 100, 0, 512);
  base.addColorStop(0, "#ffdcbb");
  base.addColorStop(.42, "#ffe0c4");
  base.addColorStop(.78, "#ffdabd");
  base.addColorStop(1, "#edb495");
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 512);
  const edge = x => {
    const theta = (x / 1024 - .5) * 2 * Math.PI;
    const a = Math.abs(theta);
    const sideburn = .239 * Math.exp(-(((a - 1.43) / .52) ** 2));
    const chin = .030 * Math.exp(-((a / .21) ** 2));
    const nape = .062 * smoothstep(a, 1.56, 2.45);
    return 512 - (.088 + chin + sideburn - nape + .004*Math.cos(theta*18)) * 512 / 1.148;
  };
  const beard = new Path2D();
  beard.moveTo(0, 512);
  for (let x = 0; x <= 1024; x += 2) beard.lineTo(x, edge(x));
  beard.lineTo(1024, 512);
  beard.closePath();
  const color = g.createLinearGradient(0, 360, 0, 512);
  color.addColorStop(0, "#c8957e");
  color.addColorStop(.62, "#bc8a77");
  color.addColorStop(1, "#935e56");
  g.fillStyle = color;
  g.fill(beard);
  g.save();
  g.clip(beard);
  let seed = 18371;
  const random = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
  g.lineCap = "round";
  for (let i=0; i<1100; i++) {
    const x=random()*1024, y=356+random()*158;
    if (y<edge(x)+1.6) continue;
    const angle=(x/1024-.5)*Math.PI*2;
    const lean=Math.sin(angle)*2.1+(random()-.5)*1.2, length=1.9+random()*3;
    g.lineWidth=.7+random()*.62;
    g.strokeStyle=random()>.33?"rgba(97,52,49,.56)":"rgba(245,196,158,.41)";
    g.beginPath();
    g.moveTo(x,y);
    g.quadraticCurveTo(x+lean*.8,y+length*.45,x+lean,y+length);
    g.stroke();
  }
  g.restore();
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ellipse(g, x, y, rx, ry, fill) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
}

function wash(g, x, y, rx, ry, inside, outside) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const fill = g.createRadialGradient(0, 0, 0.07, 0, 0, 1);
  fill.addColorStop(0, inside);
  fill.addColorStop(1, outside);
  ellipse(g, 0, 0, 1, 1, fill);
  g.restore();
}

function drawCheeksAndNose(g) {
  for (const side of [-1, 1]) {
    const x = 256 + side * 169;
    wash(g, x, 350, 64, 27, "rgba(243,129,136,.43)", "rgba(245,146,143,0)");
    g.lineWidth = 1.7;
    g.lineCap = "round";
    g.strokeStyle = "rgba(191,100,99,.48)";
    for (let i = 0; i < 3; i++) {
      const px = x + (i - 1) * 7;
      g.beginPath();
      g.moveTo(px - 2, 350);
      g.lineTo(px + 1.5, 345);
      g.stroke();
    }
  }

  wash(g, 256, 354, 13, 9, "rgba(223,143,119,.38)", "rgba(224,152,122,0)");
  g.fillStyle = "#ba806e";
  g.fill(new Path2D("M 251 357 Q 253 360 259 358 Q 256 363 251 359 Z"));
  ellipse(g, 253.5, 352.5, 3.2, 2.2, "#ffeed6");
}

function drawEye(g, side, opening, gazeX, gazeY, browLift, browAngle) {
  g.save();
  g.translate(256 + side * 96, 306);
  g.scale(side * 1.055, 0.88);
  const lid = (x, y) => {
    const t = clamp((x + 56) / 115, 0, 1);
    const closed = 7 - 12 * t - 8 * Math.sin(Math.PI * t);
    return closed + (y - closed) * opening;
  };
  function top(path) {
    path.moveTo(-56, lid(-56, 8));
    path.bezierCurveTo(-54, lid(-54, -17), -34, lid(-34, -47), 0, lid(0, -50));
    path.bezierCurveTo(28, lid(28, -55), 49, lid(49, -40), 59, lid(59, -12));
  }
  const contour = new Path2D();
  top(contour);
  contour.bezierCurveTo(60, lid(60, 15), 40, lid(40, 40), 7, lid(7, 40));
  contour.bezierCurveTo(-25, lid(-25, 43), -47, lid(-47, 28), -56, lid(-56, 8));
  contour.closePath();
  if (opening > 0.015) {
    g.save();
    g.clip(contour);
    const white = g.createLinearGradient(0, -47, 0, 39);
    white.addColorStop(0, "#cfb9c3");
    white.addColorStop(0.28, "#f9e9df");
    white.addColorStop(0.66, "#fff9e9");
    white.addColorStop(1, "#fff8ed");
    g.fillStyle = white;
    g.fillRect(-66, -64, 140, 116);
    const x = gazeX * 8 * side + 2;
    const y = -4 - gazeY * 6;
    const iris = g.createLinearGradient(0, y - 49, 0, y + 43);
    iris.addColorStop(0, "#361d29");
    iris.addColorStop(0.3, "#753620");
    iris.addColorStop(0.58, "#b66020");
    iris.addColorStop(0.82, "#efaa39");
    iris.addColorStop(1, "#ffdc78");
    ellipse(g, x, y, 39, 46, "#512a30");
    ellipse(g, x, y - 0.5, 35.5, 42.5, iris);
    ellipse(g, x, y - 6, 19.5, 26, "#46212a");
    ellipse(g, x - 1.2 * side, y - 11, 15, 17, "#351c28");
    for (let i = 0; i < 5; i++) {
      const a = (i + 1) * Math.PI / 6;
      ellipse(g, x + Math.cos(a) * 27, y + 5 + Math.sin(a) * 26, 2.0, 2.9, "#ffd265");
    }
    ellipse(g, x - 12 * side, y - 20, 8.8, 10.6, "#fffdf5");
    ellipse(g, x + 15 * side, y + 16, 4.1, 4.1, "#fff4c7");
    g.restore();
    g.strokeStyle = "#925f58";
    g.lineWidth = 1.8;
    g.stroke(contour);
  }
  const lash = new Path2D();
  top(lash);
  lash.quadraticCurveTo(65, lid(65, -12), 70, lid(70, -26) - 2);
  lash.quadraticCurveTo(63, lid(63, -21) - 2, 59, lid(59, -20) - 3);
  lash.bezierCurveTo(46, lid(46, -53) - 3, 17, lid(17, -61) - 3, -6, lid(-6, -53) - 3);
  lash.bezierCurveTo(-33, lid(-33, -48) - 2, -55, lid(-55, -17), -56, lid(-56, 8));
  lash.closePath();
  g.fillStyle = "#3b2330";
  g.fill(lash);
  const inkLine = new Path2D();
  top(inkLine);
  g.strokeStyle = "#442430";
  g.lineWidth = 2.8 + 1.2 * opening;
  g.lineCap = "round";
  g.stroke(inkLine);
  if (opening < 0.5) {
    const seam = new Path2D();
    top(seam);
    g.lineWidth = 2.8;
    g.strokeStyle = "#452930";
    g.stroke(seam);
  }

  g.translate(1, -72 - browLift * 11);
  g.rotate(browAngle * -0.12);
  g.fillStyle = "#432630";
  g.fill(new Path2D("M -51 7 Q -38 -3 -14 -8 Q 15 -15 48 -5 Q 54 -3 56 0 Q 29 -3 14 -2 Q -16 1 -40 10 Q -48 12 -51 7 Z"));
  g.restore();
}

function drawMouth(g, openness, form, pucker, left, right) {
  g.save();
  g.translate(256, 386);
  g.scale(1 + form * 0.12 - pucker * 0.3, 1);
  const yL = -2 - left * 5;
  const yR = -4 - right * 5;
  const width = 27 - openness * 4;
  const top = 6 - openness * 14;
  const bottom = 8 + openness * 35;
  const mouth = new Path2D();
  mouth.moveTo(-width, yL);
  mouth.quadraticCurveTo(-4, top, width, yR);
  mouth.bezierCurveTo(width - 2, yR + 4 + openness * 9, 10, bottom, -3, bottom - 1);
  mouth.quadraticCurveTo(-16, bottom - 1, -width, yL);
  if (openness > 0.065) {
    g.fillStyle = "#66343e";
    g.fill(mouth);
    g.save();
    g.clip(mouth);
    if (openness > 0.22) {
      ellipse(g, 0, top - 8, width + 1, 10, "#fff1df");
      ellipse(g, 3, bottom + 1, width * 0.8, 10 + openness * 2, "#df8583");
    }
    g.restore();
    g.strokeStyle = "#62383c";
    g.lineWidth = 2.2;
    g.stroke(mouth);
  } else {
    g.beginPath();
    g.moveTo(-width, yL);
    g.bezierCurveTo(-15, 7, 11, 8, width, yR);
    g.strokeStyle = "#65363a";
    g.lineWidth = 3.2;
    g.lineCap = "round";
    g.stroke();
  }
  g.restore();
}

export function makeFace() {
  const skin = document.createElement("canvas");
  skin.width = skin.height = size;
  drawCheeksAndNose(skin.getContext("2d"));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const eyes = document.createElement("canvas");
  eyes.width = eyes.height = size;
  const eyePaint = eyes.getContext("2d");
  let lastEyes = "", lastMouth = "";
  const quantize = (value,steps) => Math.round(value*steps);
  function update(state) {
    const eyeKey = [quantize(state.eyeL,30),quantize(state.eyeR,30),
      quantize(state.gazeX,15),quantize(state.gazeY,15),quantize(state.browLY,12),
      quantize(state.browRY,12),quantize(state.browLA,12),quantize(state.browRA,12)].join(",");
    const mouthKey = [quantize(state.mouthOpen,30),quantize(state.mouthForm,12),quantize(state.pucker,12),
      quantize(state.smileL,12),quantize(state.smileR,12)].join(",");
    if (eyeKey === lastEyes && mouthKey === lastMouth) return;
    if (eyeKey !== lastEyes) {
      lastEyes = eyeKey;
      eyePaint.clearRect(0, 0, size, size);
      eyePaint.drawImage(skin, 0, 0);
      drawEye(eyePaint, -1, state.eyeL, state.gazeX, state.gazeY, state.browLY, state.browLA);
      drawEye(eyePaint, 1, state.eyeR, state.gazeX, state.gazeY, state.browRY, state.browRA);
    }
    lastMouth = mouthKey;
    g.clearRect(0, 0, size, size);
    g.drawImage(eyes, 0, 0);
    drawMouth(g, state.mouthOpen, state.mouthForm, state.pucker, state.smileL, state.smileR);
    texture.needsUpdate = true;
  }
  return {texture, update};
}
