import * as THREE from "/vendor/three.module.js";

const { clamp, lerp, degToRad } = THREE.MathUtils;
const width = 838, height = 818;
const maxTurn = degToRad(65);

// Corresponding landmarks in the two drawings, measured from the top left.
// Each row pairs front and turned x coordinates at the listed y levels.
const landmarks = [
  [0,0, [0,0, 324,318, 410,427, 520,548, 838,838]],
  [85,96,[0,0, 104,110, 219,215, 366,375, 532,567, 645,672, 838,838]],
  [175,194,[0,0, 104,110, 196,200, 330,354, 506,574, 635,695, 775,793, 838,838]],
  [278,302,[0,0, 40,55, 160,200, 261,329, 358,439, 498,608, 623,711, 748,770, 838,838]],
  [355,375,[0,0, 40,50, 145,192, 218,311, 324,451, 444,592, 500,654, 564,692, 635,738, 766,790, 838,838]],
  [446,455,[0,0, 31,43, 112,151, 183,316, 217,411, 273,495, 372,584, 442,639, 508,679, 601,715, 685,754, 770,793, 838,838]],
  [516,523,[0,0, 49,81, 109,233, 149,307, 181,412, 275,506, 369,599, 418,639, 465,659, 544,683, 648,713, 707,740, 814,773, 838,838]],
  [573,568,[0,0, 55,101, 111,268, 151,306, 188,416, 254,493, 311,545, 371,605, 418,639, 466,659, 530,680, 643,707, 710,730, 798,750, 838,838]],
  [615,615,[0,0, 52,96, 112,266, 157,306, 191,359, 246,455, 306,540, 368,595, 418,690, 474,697, 545,704, 594,708, 685,715, 760,737, 838,838]],
  [650,648,[0,0, 57,96, 131,278, 193,374, 243,448, 340,551, 417,726, 491,729, 583,734, 642,738, 710,745, 838,838]],
  [684,677,[0,0, 112,141, 167,302, 200,373, 275,462, 342,548, 419,604, 501,668, 590,695, 642,710, 714,732, 838,838]],
  [733,721,[0,0, 149,196, 211,336, 254,394, 343,516, 418,629, 505,649, 583,680, 628,699, 761,752, 838,838]],
  [782,771,[0,0, 203,270, 282,434, 365,529, 418,627, 487,648, 553,668, 636,695, 838,838]],
  [818,807,[0,0, 260,358, 358,520, 418,616, 477,652, 580,679, 838,838]],
];

function mappedX(row, x) {
  const pairs = row[2];
  let i = 0;
  while (i < pairs.length-4 && x > pairs[i+2]) i += 2;
  return lerp(pairs[i+1],pairs[i+3],clamp((x-pairs[i])/(pairs[i+2]-pairs[i]),0,1));
}

function makeRelief() {
  const geometry = new THREE.PlaneGeometry(1,1,80,76);
  const uv = geometry.attributes.uv;
  const turned = [], depth = [], temple = [];
  const scale = 1.34 / height;
  for (let i=0; i<uv.count; i++) {
    const x=uv.getX(i)*width, y=(1-uv.getY(i))*height;
    let j=0;
    while (j<landmarks.length-2 && y>landmarks[j+1][0]) j++;
    const a=landmarks[j], b=landmarks[j+1];
    const t=clamp((y-a[0])/(b[0]-a[0]),0,1);
    const tx=lerp(mappedX(a,x),mappedX(b,x),t);
    const ty=lerp(a[1],b[1],t);
    turned.push(tx/width,1-ty/height);
    // Solve the front-to-side projection for depth. The nose, brows and cheeks
    // arrive at their second drawing when the rig rotates through its full turn.
    const faceBand=THREE.MathUtils.smoothstep(y,384,505)*(1-THREE.MathUtils.smoothstep(y,741,804));
    const hiddenTemple=THREE.MathUtils.smoothstep(x,520,705);
    const turnX=(tx-width*.5)*scale*.84+.025;
    temple.push(hiddenTemple*(.030+.137*faceBand)/Math.sin(maxTurn));
    const fx=(x-width*.5)*scale;
    depth.push((turnX-fx*Math.cos(maxTurn))/Math.sin(maxTurn));
    geometry.attributes.position.setXYZ(i,fx,(height-y)*scale-.012,0);
  }
  geometry.setAttribute("turnedUv",new THREE.Float32BufferAttribute(turned,2));
  geometry.setAttribute("turnDepth",new THREE.Float32BufferAttribute(depth,1));
  geometry.setAttribute("templeInset",new THREE.Float32BufferAttribute(temple,1));
  return geometry;
}

const vertexShader = `
attribute vec2 turnedUv;
attribute float turnDepth;
attribute float templeInset;
uniform float uTurn;
uniform float uDirection;
uniform float uFringe;
varying vec2 frontUv;
varying vec2 angleUv;
void main() {
  frontUv = vec2(uDirection<0.0 ? 1.0-uv.x : uv.x, uv.y);
  angleUv = turnedUv;
  vec3 p = position;
  p.x *= uDirection;
  vec2 face = (uv-vec2(.50,.41))/vec2(.53,.66);
  float neutralDepth = .032+.35*sqrt(max(.0,1.0-dot(face,face)));
  neutralDepth += .053*exp(-dot((uv-vec2(.5,.21))/vec2(.050,.055),(uv-vec2(.5,.21))/vec2(.050,.055)));
  p.z = mix(neutralDepth,turnDepth,smoothstep(.0,.42,uTurn));
  p.z -= templeInset*smoothstep(.43,.90,uTurn);
  p.y += (turnedUv.y-uv.y)*1.34*uTurn;
  float locks = smoothstep(.27,.41,uv.y)*(1.0-smoothstep(.42,.65,uv.y));
  p.z += locks*uFringe;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0);
}`;

const fragmentShader = `
uniform sampler2D uFront;
uniform sampler2D uNape;
uniform vec4 uLeft;  // eye opening, brow height, brow angle, smile
uniform vec4 uRight;
uniform vec4 uFace;  // gaze x/y, mouth opening, mouth form
uniform float uPucker;
uniform float uTurn;
varying vec2 frontUv;
varying vec2 angleUv;
const vec2 artSize=vec2(838.0,818.0);
const float pi=3.14159265;

vec4 paint(sampler2D atlas,vec2 p,float clean) {
  vec2 uv=clamp(p/artSize,.0006,.9994);
  return texture2D(atlas,vec2((uv.x+clean)*.5,1.0-uv.y));
}
vec3 detail(sampler2D atlas,vec2 p) {
  return paint(atlas,p,0.0).rgb-paint(atlas,p,1.0).rgb;
}
float inside(float a,float b,float x,float feather) {
  return smoothstep(a-feather,a,x)*(1.0-smoothstep(b,b+feather,x));
}
vec3 eyeInk(sampler2D atlas,vec2 p,vec4 eye,vec4 corners,float gazeX) {
  // Outer and inner corners remain fixed as the painted eyelid crosses the iris.
  float span = corners.y-corners.x;
  float t = clamp((p.x-corners.x)/span,0.0,1.0);
  float across = inside(min(corners.x,corners.y)-8.0,max(corners.x,corners.y)+8.0,p.x,3.0);
  if (across<=0.0) return vec3(0.0);
  float arc = pow(max(0.0,sin(pi*t)),.70);
  float base = mix(corners.z,corners.w,t);
  float upper=base-37.0*arc, lower=base+74.0*arc, split=upper-12.0;
  float browZone=inside(425.0,split,p.y,3.0);
  vec2 brow=p;
  brow.y+=eye.y*10.0+eye.z*(t-.5)*18.0;
  vec3 ink = detail(atlas,brow)*browZone;
  float eyeZone=inside(split,634.0,p.y,3.0);
  if (eyeZone<=0.0) return ink*across;
  float opening=clamp(eye.x,0.0,1.0), closing=1.0-opening;
  float weight=sin(pi*t)*inside(upper+9.0,lower-6.0,p.y,10.0);
  vec2 moved=p-vec2(gazeX*min(10.0,abs(span)*.052),-uFace.y*6.0)*weight;
  float lid=mix(corners.z+30.0,corners.w+1.5,t)+14.0*arc;
  float top=mix(lid,upper-10.0,pow(opening,1.38));
  float bottom=mix(lid,lower+9.0,pow(opening,1.18));
  float reveal=inside(top,bottom,p.y,1.0)*smoothstep(.007,.065,opening);
  reveal=mix(1.0,reveal,smoothstep(.005,.12,closing));
  vec3 iris=detail(atlas,moved)*reveal;
  float taper=pow(max(0.0,sin(pi*t)),.58);
  float thickness=mix(3.6,9.0,opening)*taper;
  float line=(1.0-smoothstep(thickness,thickness+1.1,abs(p.y-top)))*smoothstep(.025,.16,taper);
  line*=smoothstep(.045,.25,closing);
  vec3 skin=paint(atlas,p,1.0).rgb;
  iris=mix(iris,vec3(.062,.019,.022)-skin,line);
  float lowerLash=(1.0-smoothstep(.65,2.0,abs(p.y-bottom)))*taper;
  lowerLash*=smoothstep(.08,.27,opening)*smoothstep(.12,.36,closing)*.64;
  iris=mix(iris,vec3(.12,.046,.034)-skin,lowerLash);
  return (ink+iris*eyeZone)*across;
}

vec3 mouthInk(sampler2D atlas,vec2 p,vec3 under,vec3 mouth,float smileL,float smileR) {
  float opening=clamp(uFace.z,0.0,1.0);
  float scaleX=1.0+.10*uFace.w-.26*uPucker;
  float x=(p.x-mouth.x)/(scaleX*mouth.z);
  float smile=mix(smileL,smileR,smoothstep(-64.0,64.0,x));
  vec2 rest=vec2(mouth.x+x*mouth.z,p.y+smile*5.0);
  float y=p.y-mouth.y;
  float zone=inside(-95.0,95.0,x,3.0)*inside(-17.0,39.0,y+smile*5.0,3.0);
  vec3 result=under+detail(atlas,rest)*zone*(1.0-smoothstep(.014,.18,opening));
  if (opening<.014) return result;
  float halfWidth=mix(81.0,61.0,opening);
  float t=clamp(x/halfWidth,-1.0,1.0);
  float bulge=pow(max(0.0,1.0-t*t),.68);
  float seam=8.5*bulge-2.9*t-smile*5.0;
  float top=seam-(1.7+opening*20.0)*bulge;
  float bottom=seam+(1.5+opening*34.0)*bulge;
  float shape=inside(-halfWidth,halfWidth,x,1.0)*inside(top,bottom,y,1.1);
  vec3 color=mix(vec3(.062,.019,.025),vec3(.153,.040,.046),smoothstep(.5,3.2,min(y-top,bottom-y)));
  float teeth=inside(top+1.8,top+1.8+4.9*opening*bulge,y,.8);
  color=mix(color,vec3(.96,.86,.74),teeth*smoothstep(.18,.36,opening));
  float tongueTop=bottom-(7.5+7.0*opening)*bulge+2.2*t*t;
  color=mix(color,vec3(.71,.24,.24),inside(tongueTop,bottom-2.0,y,1.1)*smoothstep(.23,.45,opening));
  return mix(result,color,shape*smoothstep(.014,.12,opening));
}

vec4 portrait(vec2 uv) {
  vec2 p=vec2(uv.x,1.0-uv.y)*artSize;
  vec4 color=paint(uFront,p,1.0);
  if (color.a<.01 || p.y<418.0 || p.y>740.0) return color;
  if (p.y<638.0) {
    bool left=p.x<419.0;
    vec4 corners=left?vec4(184,374,516,568):vec4(649,465,516,568);
    color.rgb+=eyeInk(uFront,p,left?uLeft:uRight,corners,uFace.x);
  } else {
    color.rgb=mouthInk(uFront,p,color.rgb,vec3(421,691,1),uLeft.w,uRight.w);
  }
  return color;
}
void main() {
  vec4 color=portrait(frontUv);
  // Only the back locks appear behind the original portrait on deep turns.
  // Keep the outlines of the face, eyes and fringe on one moving surface.
  if (color.a<.99 && uTurn>.44 && angleUv.x<.55) {
    vec4 hair=texture2D(uNape,vec2(angleUv.x*838.0/462.0,angleUv.y));
    float back=hair.a*(1.0-color.a)*smoothstep(.44,.82,uTurn)*(1.0-smoothstep(.43,.55,angleUv.x));
    float coverage=color.a+back;
    color.rgb=(color.rgb*color.a+hair.rgb*back)/max(coverage,.001);
    color.a=coverage;
  }
  if (color.a<.42) discard;
  gl_FragColor=vec4(clamp(color.rgb,0.0,1.0),smoothstep(.40,.81,color.a));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeHeadPortrait(front,nape) {
  const uniforms={
    uFront:{value:front},uNape:{value:nape},uDirection:{value:1},uTurn:{value:0},
    uLeft:{value:new THREE.Vector4(1,0,0,0)},uRight:{value:new THREE.Vector4(1,0,0,0)},
    uFace:{value:new THREE.Vector4()},uPucker:{value:0},uFringe:{value:0},
  };
  const material=new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:THREE.DoubleSide,alphaToCoverage:true});
  const mesh=new THREE.Mesh(makeRelief(),material);
  function update(s) {
    uniforms.uDirection.value=s.yaw<0?-1:1;
    uniforms.uTurn.value=clamp(Math.abs(degToRad(s.yaw))/maxTurn,0,1);
    uniforms.uLeft.value.set(s.eyeL,s.browLY,s.browLA,s.smileL);
    uniforms.uRight.value.set(s.eyeR,s.browRY,s.browRA,s.smileR);
    uniforms.uFace.value.set(s.gazeX,s.gazeY,s.mouthOpen,s.mouthForm);
    uniforms.uPucker.value=s.pucker;
    uniforms.uFringe.value=s.fringe*.52;
  }
  return {mesh,update};
}
