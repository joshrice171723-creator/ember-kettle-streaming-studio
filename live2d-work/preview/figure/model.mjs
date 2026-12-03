import * as THREE from "/vendor/three.module.js";
import { makeComplexion, makeFace } from "/figure/face.mjs";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const light = new THREE.Vector3(-0.45, 0.7, 0.76).normalize();
const ink = new THREE.MeshBasicMaterial({ color: "#35212b", side: THREE.BackSide });
const painted = new THREE.MeshBasicMaterial({ vertexColors: true });

function smoothProfile(rows, y, col) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
  const a = rows[i], b = rows[i + 1];
  const before = rows[Math.max(i - 1, 0)], after = rows[Math.min(i + 2, rows.length - 1)];
  const span = b[0] - a[0];
  const t = clamp((y - a[0]) / span, 0, 1), t2 = t * t, t3 = t2 * t;
  const m0 = (b[col] - before[col]) / (b[0] - before[0]) * span;
  const m1 = (after[col] - a[col]) / (after[0] - a[0]) * span;
  return (2*t3-3*t2+1)*a[col] + (t3-2*t2+t)*m0 + (-2*t3+3*t2)*b[col] + (t3-t2)*m1;
}

// The two grid directions run left to right and bottom to top.
function surface(columns, rows, sample) {
  const positions = [], uv = [], indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns, v = row / rows;
      const [x, y, z, tu = u, tv = v] = sample(u, v);
      positions.push(x, y, z);
      uv.push(tu, tv);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column, d = a + columns + 1;
      indices.push(a, a + 1, d, a + 1, d + 1, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function attach(parent, geometry, material, thickness = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  if (thickness) {
    const shell = geometry.clone();
    const p = shell.attributes.position, n = shell.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) + n.getX(i) * thickness, p.getY(i) + n.getY(i) * thickness, p.getZ(i) + n.getZ(i) * thickness);
    }
    mesh.add(new THREE.Mesh(shell, ink));
  }
  return mesh;
}

function shade(geometry, shades) {
  const [dark, middle, bright] = shades.map(value => new THREE.Color(value));
  const n = geometry.attributes.normal;
  const colors = [], color = new THREE.Color(), normal = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    const value = normal.fromBufferAttribute(n, i).normalize().dot(light);
    color.copy(dark).lerp(middle, 0.18 + 0.82 * smoothstep(value, -0.64, 0.16));
    color.lerp(bright, smoothstep(value, 0.28, 0.91) * 0.9);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function ball(parent, xyz, scale, colors, thickness = 0) {
  const radius = Math.max(...scale);
  const segments = radius < .078 ? 14 : radius < .18 ? 24 : 32;
  const geo = new THREE.SphereGeometry(1, segments, Math.round(segments*.67));
  const m = attach(parent, shade(geo, colors), painted, thickness);
  m.position.set(...xyz);
  m.scale.set(...scale);
  return m;
}

function ringShape(parent, rows, colors, outline = 0.005) {
  const [bottom] = rows[0], [top] = rows.at(-1);
  const geo = surface(32, Math.max(14, rows.length * 3), (u, v) => {
    const theta = (u - 0.5) * Math.PI * 2, y = lerp(bottom, top, v);
    const x = Math.max(0.001, smoothProfile(rows, y, 1)) * Math.sin(theta);
    const z = smoothProfile(rows, y, 3) + Math.max(0.001, smoothProfile(rows, y, 2)) * Math.cos(theta);
    return [x, y, z];
  });
  return attach(parent, shade(geo, colors), painted, outline);
}

function curve(parent, points, radius, color) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  attach(parent, new THREE.TubeGeometry(path, Math.max(9, points.length * 3), radius, 5, false), new THREE.MeshBasicMaterial({color}));
}

function group(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

const skin = ["#bd7e71", "#edb18f", "#ffdcba"];
const cloth = ["#27232f", "#393541", "#53505d"];
const cuff = ["#303344", "#45506a", "#686e85"];
const leather = ["#30222c", "#57383a", "#805046"];
const trouser = ["#292432", "#44404b", "#5b5865"];

function makeHead(head, face) {
  const rows = [
    [0,.016,.016,.052],[.017,.154,.105,.052],[.062,.312,.214,.051],
    [.145,.456,.311,.041],[.25,.552,.381,.03],[.375,.604,.433,.016],
    [.49,.619,.455,.001],[.64,.617,.469,-.012],[.79,.593,.452,-.024],
    [.93,.522,.398,-.032],[1.06,.369,.281,-.033],[1.125,.181,.142,-.033],[1.148,.003,.003,-.033],
  ];
  function headSurface(overlay) {
    return surface(overlay ? 56 : 112, 44, (u,v) => {
      const theta = (u - .5) * Math.PI * (overlay ? 1 : 2);
      const y = v * 1.148, x = smoothProfile(rows,y,1)*Math.sin(theta);
      let z = smoothProfile(rows,y,3) + smoothProfile(rows,y,2)*Math.cos(theta);
      if (Math.cos(theta)>0) z += .020*Math.exp(-((x/.045)**2 + ((y-.35)/.047)**2));
      return [x,y,z,overlay ? clamp(.5+x/1.25,0,1) : u,v];
    });
  }
  const complexion = shade(headSurface(false),["#e3c6bc","#fff4eb","#fffef8"]);
  attach(head, complexion, new THREE.MeshBasicMaterial({map:makeComplexion(),vertexColors:true}), .006);
  attach(head, headSurface(true), new THREE.MeshBasicMaterial({
    map:face.texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
  }));
  for (const side of [-1, 1]) {
    const ear = group(head, .585*side, .385, .006);
    ear.rotation.z = side * -.25;
    ear.rotation.y = side * .48;
    ball(ear,[0,0,0],[.097,.128,.076],skin,.049);
    ball(ear,[side*.013,-.001,.060],[.050,.076,.015],["#ba756f","#d99b89","#ecb29b"]);
    curve(ear,[[side*.029,.035,.073],[side*.006,.04,.078],[-side*.014,.014,.080],[side*.001,-.024,.080]],.0038,"#ad706a");
  }
}

function textureMaterial(map) {
  return new THREE.MeshBasicMaterial({
    map, side: THREE.DoubleSide, alphaTest: .36, alphaToCoverage: true,
  });
}

// Trace the alpha boundary once so the illustrated locks have thickness in profile.
function addFringeEdge(parent, texture, point) {
  const width=192, height=150, canvas=document.createElement("canvas");
  canvas.width=width; canvas.height=height;
  const g=canvas.getContext("2d");
  g.drawImage(texture.image,0,0,width,height);
  const rgba=g.getImageData(0,0,width,height).data;
  const alpha=(x,y)=>rgba[(y*width+x)*4+3];
  const positions=[];
  for (let y=0;y<height-1;y++) {
    for (let x=0;x<width-1;x++) {
      const a=[alpha(x,y),alpha(x+1,y),alpha(x+1,y+1),alpha(x,y+1)];
      if (Math.min(...a)>=128 || Math.max(...a)<128) continue;
      const corners=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]], crossing=[];
      for(let i=0;i<4;i++) {
        const j=(i+1)%4;
        if ((a[i]>=128)===(a[j]>=128)) continue;
        const t=(128-a[i])/(a[j]-a[i]);
        const u=(lerp(corners[i][0],corners[j][0],t)+.5)/width;
        const v=1-(lerp(corners[i][1],corners[j][1],t)+.5)/height;
        crossing.push(point(u,v));
      }
      for(let i=1;i<crossing.length;i+=2) {
        const p=crossing[i-1], q=crossing[i];
        const back=([px,py,pz])=>[px*.995,py-.005,pz-.036];
        positions.push(...p,...q,...back(p),...q,...back(q),...back(p));
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  attach(parent,geo,new THREE.MeshBasicMaterial({color:"#512732",side:THREE.DoubleSide}));
}

function makeHair(head, fringe, crown) {
  // The back shares a continuous painted surface from the temples to the nape.
  const profile = [
    [.09,.35,.23,-.059],[.17,.46,.31,-.061],[.27,.576,.382,-.063],
    [.37,.631,.441,-.063],[.52,.662,.493,-.061],[.66,.669,.513,-.060],
    [.80,.654,.499,-.058],[.95,.579,.442,-.054],[1.076,.438,.333,-.048],
    [1.158,.253,.191,-.043],[1.192,.076,.059,-.041],[1.196,.002,.002,-.041],
  ];
  const cap = surface(72, 40, (u, v) => {
    const a = u * 2 * Math.PI, fromFront = Math.acos(Math.cos(a));
    const front = smoothstep(Math.cos(a), .10, .88);
    const tips = .032 * Math.cos(13*a+.4) + .022 * Math.cos(19*a);
    const ear = .105 * Math.exp(-(((fromFront-1.46)/.43)**2));
    const bottom = lerp(.16 + ear + tips, .87, front);
    const y = lerp(bottom, 1.196, v);
    const ridges = 1 + .012*Math.cos(13*a+.9*v)*(1-v);
    const x = smoothProfile(profile,y,1)*Math.sin(a)*ridges;
    const z = smoothProfile(profile,y,3)+smoothProfile(profile,y,2)*Math.cos(a)*ridges;
    const tu = .5 + (u-.5)*(.73-.08*smoothstep(v,.68,1));
    return [x,y,z,tu,.11+.72*v];
  });
  const hairTint = ["#dcc4c3","#f7e4df","#fff4eb"];
  const backPaint = new THREE.MeshBasicMaterial({map:crown,vertexColors:true});
  const capPaint = backPaint.clone();
  // Fade the rear illustration into the crown where the front locks meet it.
  // A second printed whorl would appear when the avatar bows.
  capPaint.onBeforeCompile = shader => {
    shader.uniforms.crownTone = {value:new THREE.Color("#7a343d")};
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float crownFade;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ncrownFade = smoothstep(0.92, 1.12, position.y);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float crownFade;\nuniform vec3 crownTone;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, crownTone, crownFade * 0.96);");
  };
  attach(head,shade(cap,hairTint),capPaint,.007);
  const root = group(head,0,.90,0);
  function hairPoint(u,v) {
    const x = (u-.5)*1.47, y = .213+v*1.095;
    const bulge = 1-(x/.748)**2-((y-.66)/.70)**2;
    const rounded = (bulge + Math.hypot(bulge, .045))*.5;
    const z = -.036 + .565*Math.sqrt(rounded) + .036*Math.max(0,1-Math.abs(x)/.75)
      - .185*smoothstep(y,1.055,1.30);
    return [x,y-.90,z];
  }
  attach(root, surface(64,44,hairPoint), textureMaterial(fringe));
  addFringeEdge(root,fringe,hairPoint);

  const pony = group(head,.34,.34,-.34);
  ball(pony,[.04,.012,-.017],[.087,.075,.076],cuff,.04);
  function lock(points, width, depth) {
    const path = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const geometry = surface(16, 22, (u,v) => {
      const t=1-v, c=path.getPoint(t), a=(u-.5)*Math.PI*2;
      const envelope=(.48+.52*Math.sin(Math.PI*Math.min(1,t*1.35)))*(1-t)**.59;
      return [c.x+Math.sin(a)*envelope*width,c.y,c.z+Math.cos(a)*envelope*depth,.5+.23*Math.sin(a+.6),.12+.49*v];
    });
    attach(pony,shade(geometry,hairTint),backPaint,.005);
  }
  lock([[.02,.01,0],[.135,-.05,-.03],[.203,-.17,-.038],[.157,-.32,.052],[.22,-.35,.099]],.134,.098);
  lock([[.055,-.014,-.026],[.19,-.07,-.084],[.224,-.19,-.071],[.206,-.28,-.014]],.094,.075);
  return {bangs:root, pony};
}

function makeCoat(body, coat) {
  ringShape(body,[[.04,.03,.03,0],[.063,.217,.127,.0],[.16,.247,.159,0],[.31,.262,.166,0],
    [.417,.315,.153,-.01],[.481,.31,.135,-.016],[.51,.212,.112,-.01],[.52,.075,.084,-.012]],
    ["#492331","#612c3c","#8a4551"]);
  // Exposed skin inside the V and under the jaw is continuous with the collar.
  ball(body,[0,.455,.02],[.170,.144,.140],skin);
  ringShape(body,[[.46,.116,.112,0],[.54,.108,.103,-.030],[.62,.063,.066,-.085]],skin,.003);
  const front = surface(64,44,(u,v) => {
    const x=(u-.5)*.684, y=-.017+v*.572;
    const depth=.189*Math.sqrt(Math.max(.012,1-(x/.348)**2));
    const hem=.022*(1-smoothstep(v,.01,.22));
    return [x,y,depth+.009+hem];
  });
  attach(body,front,textureMaterial(coat));
}

function makeArm(body, side) {
  const shoulder = group(body,side*.300,.427,-.006);
  ringShape(shoulder,[[-.238,.080,.081,0],[-.205,.090,.092,.003],[-.13,.099,.098,0],
    [-.064,.117,.111,-.003],[.007,.118,.114,0],[.057,.093,.092,0],[.082,.034,.041,0],[.084,.004,.006,0]],cloth);
  const elbow = group(shoulder,0,-.215,0);
  ringShape(elbow,[[-.053,.089,.089,.001],[-.044,.104,.099,.003],[-.019,.105,.102,.003],
    [.025,.104,.100,.001],[.037,.09,.088,0]],cuff,.004);
  curve(elbow,[[-.074,-.03,.070],[-.027,-.033,.100],[.030,-.033,.098],[.082,-.029,.063]],.003,"#858399");
  ringShape(elbow,[[-.253,.006,.008,.024],[-.244,.043,.044,.027],[-.216,.070,.059,.027],
    [-.178,.074,.063,.023],[-.147,.061,.058,.014],[-.119,.063,.062,.009],[-.056,.075,.073,.004],
    [-.024,.080,.074,.003],[.009,.069,.068,.001]],skin,.0042);
  const thumb=ball(elbow,[-side*.056,-.177,.050],[.038,.057,.038],skin,.028);
  thumb.rotation.z=side*-.45;
  for(const offset of [-.014,.008]) {
    curve(elbow,[[side*.049,-.209+offset,.067],[side*.029,-.215+offset,.079],[side*.018,-.215+offset,.081]],.0019,"#ca887b");
  }
  const rest = new THREE.Vector3(side*.24,-1,.055).normalize();
  return {shoulder,elbow,rest,upperDirection:rest.clone(),lowerDirection:rest.clone()};
}

function makeLeg(hips, side) {
  const leg=group(hips,.154*side,0,-.010);
  leg.rotation.y=side*.11;
  ringShape(leg,[[.156,.086,.085,.00],[.207,.101,.106,.0],[.266,.116,.117,-.012],
    [.36,.123,.122,-.018],[.464,.137,.125,-.022],[.487,.115,.114,-.022]],trouser);
  curve(leg,[[side*.069,.30,.084],[side*.037,.286,.104],[-side*.012,.282,.106]],.0034,"#332e38");
  const bootProfile = [[.022,.092,.119,.047],[.037,.128,.162,.055],[.074,.134,.168,.059],[.106,.128,.157,.049],
    [.135,.110,.119,.026],[.187,.101,.111,.004],[.217,.104,.110,-.002],[.226,.091,.093,-.002]];
  ringShape(leg,bootProfile,leather);
  ringShape(leg,[[.011,.060,.089,.066],[.016,.121,.158,.062],[.032,.136,.170,.061],
    [.049,.133,.170,.060],[.054,.125,.165,.059]],["#28202a","#3e2c32","#6a4744"],.0028);
  ringShape(leg,[[.153,.097,.111,.008],[.159,.106,.115,.009],[.179,.108,.115,.006],[.182,.103,.111,.006]],["#442d35","#714b46","#8c6053"],.002);
  function onBoot(x,y,raise=.004) {
    const rx=smoothProfile(bootProfile,y,1), rz=smoothProfile(bootProfile,y,2);
    return [x,y,smoothProfile(bootProfile,y,3)+rz*Math.sqrt(Math.max(0,1-(x/rx)**2))+raise];
  }
  const buckle=group(leg,...onBoot(side*.053,.171,.012));
  buckle.rotation.y=side*.37;
  curve(buckle,[[-.021,.011,0],[.020,.011,0],[.020,-.011,0],[-.021,-.011,0],[-.021,.011,0]],.004,"#d3ab75");
  const stitch=points=>points.map(([x,y])=>onBoot(x,y));
  curve(leg,stitch([[-.091,.081],[-.046,.093],[0,.096],[.046,.093],[.091,.081]]),.0025,"#9e7266");
  for (const y of [.106,.125]) {
    for (const direction of [-1,1]) {
      const x=direction*.034;
      ball(leg,onBoot(x,y+.014),[.008,.006,.005],["#7b5a4b","#aa8b69","#dcc6a2"]);
      curve(leg,stitch([[x,y+.014],[x*.24,y+.008],[-x,y]]),.0036,"#ba9580");
    }
  }
}

// A rigid joint needs one draw for its opaque colors. Keep textured surfaces separate.
function batchSolidParts(joints) {
  const animated = new Set(joints);
  joints[0].updateWorldMatrix(true, true);
  const position = new THREE.Vector3();
  for (const joint of joints) {
    const toJoint = joint.matrixWorld.clone().invert();
    const points = [], colors = [], indices = [];
    function collect(object) {
      if (object !== joint && animated.has(object)) return;
      for (const child of [...object.children]) collect(child);
      const material = object.material;
      if (!object.isMesh || !material.isMeshBasicMaterial || material.map ||
          material.transparent || material.side === THREE.DoubleSide) return;
      const geometry = object.geometry;
      const source = geometry.attributes.position;
      const tint = material.vertexColors ? geometry.attributes.color : undefined;
      const transform = new THREE.Matrix4().multiplyMatrices(toJoint, object.matrixWorld);
      const first = points.length / 3;
      for (let i = 0; i < source.count; i++) {
        position.fromBufferAttribute(source,i).applyMatrix4(transform);
        points.push(position.x,position.y,position.z);
        colors.push(material.color.r*(tint?.getX(i)??1),
          material.color.g*(tint?.getY(i)??1),material.color.b*(tint?.getZ(i)??1));
      }
      const sourceIndex = geometry.index;
      const reverse = (material.side === THREE.BackSide) !== (transform.determinant() < 0);
      const count = sourceIndex?.count ?? source.count;
      for (let i = 0; i < count; i += 3) {
        const a = first+(sourceIndex?.getX(i)??i);
        const b = first+(sourceIndex?.getX(i+1)??i+1);
        const c = first+(sourceIndex?.getX(i+2)??i+2);
        indices.push(a,reverse?c:b,reverse?b:c);
      }
      for (const child of [...object.children]) joint.attach(child);
      object.removeFromParent();
    }
    collect(joint);
    if (!indices.length) continue;
    const groupGeometry = new THREE.BufferGeometry();
    groupGeometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
    groupGeometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    groupGeometry.setIndex(indices);
    joint.add(new THREE.Mesh(groupGeometry,painted));
  }
}

export async function makeFigure(scene) {
  const loader=new THREE.TextureLoader();
  const [fringe,crown,coat] = await Promise.all(["fringe", "crown", "waistcoat"].map(name => loader.loadAsync("/figure/" + name + ".webp")));
  for (const texture of [fringe,crown,coat]) texture.colorSpace=THREE.SRGBColorSpace;
  const root=group(scene,0,0,0);
  const hips=group(root,0,0,0);
  for (const side of [-1,1]) makeLeg(hips,side);
  ball(hips,[0,.455,-.025],[.261,.113,.136],trouser,.02);
  const body=group(root,0,.44,0);
  makeCoat(body,coat);
  const left=makeArm(body,-1),right=makeArm(body,1);
  // Place the pivot inside the skull. The jaw stays over the collar during tilts.
  const head=group(body,0,.690,-.075);
  const headArt=group(head,0,-.150,.075);
  const face=makeFace();
  makeHead(headArt,face);
  const {bangs,pony}=makeHair(headArt,fringe,crown);
  batchSolidParts([root,hips,body,head,bangs,pony,left.shoulder,left.elbow,right.shoulder,right.elbow]);
  return {body,hips,head,face,bangs,pony,left,right};
}
