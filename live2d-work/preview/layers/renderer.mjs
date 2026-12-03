// All points use the original 2048-pixel art coordinates, including adjoining pieces at joints.
const vertex = `#version 300 es
precision highp float;
in vec2 point;
in vec2 texel;
uniform vec2 atlasSize, fit;
uniform int joint;
uniform vec4 head, body, face, armLeft, armRight;
uniform vec2 shrug;
out vec2 uv, eyePoint;
vec2 rotatePoint(vec2 p, float angle) {
  float c=cos(angle), s=sin(angle);
  return vec2(c*p.x-s*p.y, s*p.x+c*p.y);
}
vec2 torso(vec2 p) {
  vec2 pivot=vec2(1024.,1570.);
  vec2 delta=p-pivot;
  float height=clamp((1570.-p.y)/540.,0.,1.);
  delta.x*=1.-.05*abs(body.x);
  return pivot+rotatePoint(delta,body.z)+vec2(body.x*(4.+13.*height),height*(body.y*8.-body.w));
}
vec2 skull(vec2 p) {
  vec2 pivot=vec2(1024.,1090.), d=p-pivot;
  float depth=clamp(1.-dot((p-vec2(1024.,732.))/vec2(500.,525.),(p-vec2(1024.,732.))/vec2(500.,525.)),0.,1.);
  d.x*=1.-.078*abs(head.x);
  d.y*=1.-.026*abs(head.y);
  d+=vec2(head.x*(4.+32.*depth), head.y*(3.+18.*depth));
  return torso(pivot+rotatePoint(d,head.z-body.z*.65));
}
vec2 arm(vec2 p, float side, vec4 bones, float lift) {
  vec2 shoulder=vec2(1024.+side*259.,1228.);
  vec2 elbow=vec2(1024.+side*280.,1399.);
  float blend=smoothstep(elbow.y-44.,elbow.y+44.,p.y);
  vec2 upper=elbow-shoulder; upper.y*=1.-bones.z;
  vec2 d=p-elbow;
  d.y*=1.-mix(bones.z,bones.w,blend);
  vec2 bent=shoulder+rotatePoint(upper,bones.x)+rotatePoint(d,bones.x+bones.y*blend);
  bent.y-=lift*19.;
  return torso(bent);
}
void main() {
  uv=texel/atlasSize;
  vec2 p=point; eyePoint=p;
  if (joint==0) {
    p=mix(torso(p),p,smoothstep(1560.,1840.,p.y));
  } else if (joint==1) {
    p=torso(p);
  } else if (joint==2) {
    p=mix(skull(p),torso(p),smoothstep(1022.,1174.,p.y));
  } else if (joint==5) {
    p=arm(p,-1.,armLeft,shrug.x);
  } else if (joint==6) {
    p=arm(p,1.,armRight,shrug.y);
  } else {
    if (joint==4) {
      vec2 tie=vec2(1141.,885.);
      p=tie+rotatePoint(p-tie,head.w*smoothstep(866.,1204.,p.y));
    } else if (joint==7 || joint==8) {
      p+=face.xy;
      eyePoint=p;
    } else if (joint==9 || joint==10) {
      float amount=joint==9?face.z:face.w;
      float center=joint==9?876.:1170.;
      p.y-=amount*(10.+(p.x-center)*(joint==9?.035:-.035));
    }
    p=skull(p);
  }
  gl_Position=vec4((p/1024.-1.)*vec2(fit.x,-fit.y),0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D art;
uniform int joint;
uniform vec4 maskLeft, maskRight;
uniform vec2 extentLeft, extentRight;
uniform vec2 atlasSize, gaze;
in vec2 uv, eyePoint;
out vec4 color;
void main() {
  color=texture(art,uv);
  if ((joint==7 || joint==8) && dot(gaze,gaze)>.09) {
    vec4 mapping=joint==7?maskLeft:maskRight;
    vec2 local=eyePoint-mapping.zw;
    vec2 extent=joint==7?extentLeft:extentRight;
    float boundary=texture(art,(mapping.xy+local)/atlasSize).a;
    if (any(lessThan(local,vec2(0.))) || any(greaterThan(local,extent))) boundary=0.;
    color*=mix(1.,boundary,smoothstep(.3,2.,length(gaze)));
  }
}`;

function jointFor(key) {
  const i = Number(key);
  if (!Number.isInteger(i)) return 3;
  if (i <= 6) return 4;
  if (i <= 11) return 3;
  if (i <= 24) return 0;
  if (i <= 28) return 5;
  if (i <= 32) return 6;
  if (i === 38) return 2;
  if (i <= 43) return 1;
  if (i >= 59 && i <= 61) return 7;
  if (i >= 69 && i <= 71) return 8;
  if (i === 67) return 9;
  if (i === 77) return 10;
  return 3;
}

function axis(start, size) {
  const coords = [start];
  for (let q = (Math.floor(start / 24) + 1) * 24; q < start + size; q += 24) coords.push(q);
  coords.push(start + size);
  return coords;
}

export function createRenderer(canvas, spec, image, still) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: still,
    powerPreference: "high-performance",
  });
  if (!gl) throw new Error("WebGL 2 is unavailable.");
  const program = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u = Object.fromEntries(
    [
      "atlasSize",
      "fit",
      "joint",
      "head",
      "body",
      "face",
      "armLeft",
      "armRight",
      "shrug",
      "maskLeft",
      "maskRight",
      "extentLeft",
      "extentRight",
      "gaze",
      "art",
    ].map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  const vertices = [],
    ranges = new Map();
  for (const [key, sprite] of Object.entries(spec.sprites)) {
    if (key.endsWith("Mask")) continue;
    const [x, y] = sprite.origin,
      [ax, ay, w, h] = sprite.atlas;
    const xs = axis(x, w),
      ys = axis(y, h),
      first = vertices.length / 4,
      rows = [];
    function vertexAt(px, py) {
      vertices.push(px, py, ax + px - x, ay + py - y);
    }
    for (let iy = 1; iy < ys.length; iy++) {
      const start = vertices.length / 4;
      for (let ix = 1; ix < xs.length; ix++) {
        const l = xs[ix - 1],
          r = xs[ix],
          t = ys[iy - 1],
          b = ys[iy];
        vertexAt(l, t);
        vertexAt(r, t);
        vertexAt(l, b);
        vertexAt(r, t);
        vertexAt(r, b);
        vertexAt(l, b);
      }
      rows.push({
        band: Math.floor((ys[iy - 1] + ys[iy]) / 48),
        first: start,
        count: vertices.length / 4 - start,
      });
    }
    ranges.set(key, { first, count: vertices.length / 4 - first, joint: jointFor(key), rows });
  }
  // Order the sleeve, cuff, skin and hand within each strip. Distal skin then covers the elbow during folds.
  const armMeshes = [25, 29].map((base) => {
    const joint = jointFor(base);
    const rows = [0, 1, 2, 3].flatMap((i) =>
      ranges.get(String(base + i)).rows.map((row) => ({ ...row, part: i })),
    );
    rows.sort((a, b) => a.band - b.band || a.part - b.part);
    const first = vertices.length / 4;
    let split = first;
    for (const row of rows) {
      const src = row.first * 4,
        end = src + row.count * 4;
      for (let i = src; i < end; i++) vertices.push(vertices[i]);
      if (row.band < 58) split = vertices.length / 4;
    }
    const end = vertices.length / 4;
    return {
      whole: { first, count: end - first, joint },
      proximal: { first, count: split - first, joint },
      distal: { first: split, count: end - split, joint },
    };
  });
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  for (const [name, offset] of [
    ["point", 0],
    ["texel", 8],
  ]) {
    const a = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 16, offset);
  }
  if (Math.max(...spec.atlas) > gl.getParameter(gl.MAX_TEXTURE_SIZE))
    throw new Error("Layer atlas exceeds the graphics device limit.");
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(u.art, 0);
  gl.uniform2fv(u.atlasSize, spec.atlas);
  for (const [name, uniform] of [
    ["leftMask", "maskLeft"],
    ["rightMask", "maskRight"],
  ]) {
    const sprite = spec.sprites[name];
    gl.uniform4f(u[uniform], ...sprite.atlas.slice(0, 2), ...sprite.origin);
    gl.uniform2fv(u[name === "leftMask" ? "extentLeft" : "extentRight"], sprite.atlas.slice(2));
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  return function draw(pose, order) {
    const w = canvas.width,
      h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.fit, Math.min(1, h / w), Math.min(1, w / h));
    gl.uniform4fv(u.head, pose.head);
    gl.uniform4fv(u.body, pose.body);
    gl.uniform4fv(u.face, pose.face);
    gl.uniform2f(u.gaze, pose.face[0], pose.face[1]);
    gl.uniform4fv(u.armLeft, pose.arms[0]);
    gl.uniform4fv(u.armRight, pose.arms[1]);
    gl.uniform2fv(u.shrug, pose.shrugs);
    let previous = -1;
    function renderPart(part) {
      if (part.joint !== previous) {
        previous = part.joint;
        gl.uniform1i(u.joint, previous);
      }
      gl.drawArrays(gl.TRIANGLES, part.first, part.count);
    }
    for (const key of order) {
      if (typeof key === "number" && key >= 25 && key <= 32) {
        if (key === 25 || key === 29) {
          const side = key === 25 ? 0 : 1;
          renderPart(pose.front[side] ? armMeshes[side].proximal : armMeshes[side].whole);
        }
      } else if (key === "leftArmOver" || key === "rightArmOver") {
        renderPart(armMeshes[key === "leftArmOver" ? 0 : 1].distal);
      } else renderPart(ranges.get(String(key)));
    }
  };
}
