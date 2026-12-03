import * as THREE from "/vendor/three.module.js";
import { makeHeadPortrait } from "/figure/face.mjs";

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

function group(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

const skin = ["#bd7e71", "#edb18f", "#ffdcba"];
function makePony(head, crown) {
  const hairTint = ["#dcc4c3","#f7e4df","#fff4eb"];
  const backPaint = new THREE.MeshBasicMaterial({map:crown,vertexColors:true});
  const pony = group(head,.230,.353,-.137);
  ball(pony,[.022,.006,-.012],[.067,.056,.056],["#382730","#60404a","#80595c"],.025);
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
  return pony;
}

// Bounds in the painted sheet include a few pixels of clear space around the ink.
const bodyParts = {
  coat: {box:[46,164,540,718],width:.665,height:.700,bottom:-.034,depth:.158},
  legs: {box:[649,193,516,751],width:.590,height:.555,bottom:.007,depth:.106},
  arm: {box:[1241,185,218,706],width:.204,height:.581,bottom:-.500,depth:.078},
};

function bodyPainter(atlas) {
  const image=atlas.image;
  const canvas=document.createElement("canvas");
  canvas.width=image.width; canvas.height=image.height;
  const context=canvas.getContext("2d");
  context.drawImage(image,0,0);
  const pixels=context.getImageData(0,0,image.width,image.height).data;
  const material=new THREE.MeshBasicMaterial({
    map:atlas,vertexColors:true,alphaTest:.42,alphaToCoverage:true,
  });

  function makePart(part, half=0) {
    const [x0,y0,width,height]=part.box;
    const xMin=half>0?Math.floor(width/2):0;
    const xMax=half<0?Math.ceil(width/2):width-1;
    const rows=part===bodyParts.arm?142:88, columns=56;
    const bounds=[];
    for (let row=0;row<=rows;row++) {
      const y=y0+Math.round((1-row/rows)*(height-1));
      let first=xMax, last=xMin;
      for (let x=xMin;x<=xMax;x++) {
        if (pixels[4*(y*image.width+x0+x)+3]<92) continue;
        first=Math.min(first,x); last=Math.max(last,x);
      }
      if (last<first) first=last=(xMin+xMax)*.5;
      bounds.push([first-.75,last+.75]);
    }
    const tints=[];
    const geometry=surface(columns,rows,(u,v)=>{
      const [first,last]=bounds[Math.round(v*rows)];
      const angle=(u-.5)*Math.PI*2;
      const across=Math.sin(angle), front=Math.cos(angle);
      const px=(first+last)*.5+(last-first)*.5*across;
      let x=(px/(width-1)-.5)*part.width;
      let bodyV=v;
      if (half!==0) {
        // Give the small boots room for the laces, toe caps and soles at stream size.
        const foot=1-smoothstep(v,.20,.45);
        const center=half*part.width*.25;
        x=center+(x-center)*(1+.18*foot)+half*.012*foot;
        bodyV+=.39*Math.min(v,.24)*(1-smoothstep(v,.24,.87));
      } else if(part===bodyParts.arm) {
        x*=1+.08*(1-smoothstep(v,.18,.34));
      }
      const y=part.bottom+bodyV*part.height;
      const sectionWidth=(last-first)/(width-1);
      let depth=part.depth*Math.sqrt(Math.min(1,sectionWidth*(half===0?1:2)))*front;
      if(part===bodyParts.arm) {
        // The depth of the knuckles and fingertips is smaller than the forearm.
        depth*=lerp(.30,.48,smoothstep(v,.025,.18))+ .52*smoothstep(v,.20,.44);
      }
      if (half!==0) {
        // Join the two trouser legs on one rounded waist above the crotch.
        const waist=.129*Math.sqrt(Math.max(0,1-(x/.314)**2))*Math.sign(front);
        depth=lerp(depth,waist,smoothstep(v,.66,.94));
        depth+=.032*(1-smoothstep(v,.16,.32));
      }
      // Around a turned limb, sample opaque fabric or skin inside its ink edge.
      // Projecting the almost-transparent outline onto the side would leave stripes.
      const edge=smoothstep(Math.abs(across),.72,.97);
      const inset=Math.min(part===bodyParts.arm?7.0:4.5,(last-first)*.10);
      const sampleX=px-Math.sign(across)*edge*inset;
      const rim=1-.12*edge;
      const tint=(.79+.21*smoothstep(front,-.75,.34))*rim;
      tints.push(tint,tint,tint);
      return [x,y,depth,(x0+sampleX+.5)/image.width,1-(y0+(1-v)*(height-1)+.5)/image.height];
    });
    geometry.setAttribute("color",new THREE.Float32BufferAttribute(tints,3));
    return geometry;
  }
  return {material,makePart};
}

function makeArm(body, side, painter, armGeometry) {
  const socketY=.450;
  const shoulder=group(body,side*.303,socketY,-.034);
  // Both hands use the same original drawing. Its thumb points toward the body.
  const geometry=armGeometry.clone();
  if (side<0) {
    geometry.scale(-1,1,1);
    const triangles=geometry.index.array;
    for (let i=0;i<triangles.length;i+=3) {
      const second=triangles[i+1];
      triangles[i+1]=triangles[i+2]; triangles[i+2]=second;
    }
  }
  const elbowY=-.187, wristY=-.335;
  const position=geometry.attributes.position, indices=[], weights=[];
  for (let i=0;i<position.count;i++) {
    const y=position.getY(i);
    const lower=1-smoothstep(y,elbowY-.050,elbowY+.045);
    const hand=1-smoothstep(y,wristY-.030,wristY+.034);
    indices.push(0,1,2,0);
    weights.push(1-lower,lower-hand,hand,0);
  }
  geometry.setAttribute("skinIndex",new THREE.Uint16BufferAttribute(indices,4));
  geometry.setAttribute("skinWeight",new THREE.Float32BufferAttribute(weights,4));
  const mesh=new THREE.SkinnedMesh(geometry,painter.material);
  const upper=new THREE.Bone(), elbow=new THREE.Bone(), wrist=new THREE.Bone();
  elbow.position.y=elbowY; wrist.position.y=wristY-elbowY;
  elbow.add(wrist); upper.add(elbow); mesh.add(upper);
  // Bind in arm-local space before the shoulder enters the tracked hierarchy.
  mesh.bind(new THREE.Skeleton([upper,elbow,wrist]));
  mesh.frustumCulled=false;
  shoulder.add(mesh);
  const rest=new THREE.Vector3(side*.155,-1,.055).normalize();
  return {shoulder,elbow,wrist,side,socketY,rest,upperDirection:rest.clone(),lowerDirection:rest.clone()};
}

export async function makeFigure(scene) {
  const loader=new THREE.TextureLoader();
  const [atlas,nape,crown,outfit]=await Promise.all(
    ["head-atlas","head-nape","crown","body-atlas"].map(name=>loader.loadAsync("/figure/" + name + ".webp"))
  );
  for(const texture of [atlas,nape,crown,outfit]) texture.colorSpace=THREE.SRGBColorSpace;
  const root=group(scene,0,0,0), hips=group(root,0,0,0), body=group(root,0,.44,0);
  const painter=bodyPainter(outfit);
  for (const side of [-1,1]) hips.add(new THREE.Mesh(painter.makePart(bodyParts.legs,side),painter.material));
  body.add(new THREE.Mesh(painter.makePart(bodyParts.coat),painter.material));
  // The collar drawing covers this short neck at rest. It supports the jaw during turns.
  ringShape(body,[[.49,.088,.078,-.038],[.62,.103,.092,-.055],
    [.72,.090,.077,-.066],[.77,.063,.058,-.068]],skin,.002);
  const armGeometry=painter.makePart(bodyParts.arm);
  const left=makeArm(body,-1,painter,armGeometry),right=makeArm(body,1,painter,armGeometry);
  armGeometry.dispose();
  const head=group(body,0,.690,-.075);
  const headArt=group(head,0,-.171,.075);
  const face=makeHeadPortrait(atlas,nape);
  headArt.add(face.mesh);
  const pony=makePony(headArt,crown);
  return {body,hips,head,face,pony,left,right};
}
