import * as THREE from "/vendor/three.module.js";
import { makeFigure } from "/figure/model.mjs";

const query = new URLSearchParams(location.search);
const isOutput = query.has("output") || query.get("stream") === "1";
const still = query.has("pose");
if (isOutput) document.documentElement.dataset.output = "";
if (query.has("chroma")) document.documentElement.dataset.chroma = "";

const {clamp, damp, smoothstep, degToRad} = THREE.MathUtils;
const stage = document.getElementById("stage");
const down = new THREE.Vector3(0,-1,0);
const goal = new THREE.Vector3(), joint = new THREE.Vector3();
const inverse = new THREE.Quaternion(), headRotation = new THREE.Euler(0,0,0,"YXZ");

const toCamera=new THREE.Vector3(0,0,1);
const handUp=new THREE.Vector3(), handRight=new THREE.Vector3(), handFront=new THREE.Vector3();
const handBasis=new THREE.Matrix4(), handRotation=new THREE.Quaternion();

function poseWrist(arm) {
  // The tracker supplies shoulder and elbow directions. It supplies no palm rotation.
  // Allow a relaxed flex at the wrist as the forearm passes in front of the camera.
  const direction=arm.lowerDirection;
  const bend=smoothstep(Math.abs(direction.z),.40,.87);
  handUp.set(direction.x+arm.side*.48*bend,direction.y-.38*bend,
    direction.z*(1-.89*bend)).normalize().negate();
  handRight.crossVectors(handUp,toCamera);
  if(handRight.lengthSq()<1e-6) handRight.set(arm.side,0,0);
  handRight.normalize();
  handFront.crossVectors(handRight,handUp).normalize();
  handRotation.setFromRotationMatrix(handBasis.makeBasis(handRight,handUp,handFront));
  inverse.copy(arm.shoulder.quaternion).multiply(arm.elbow.quaternion).invert();
  handRotation.premultiply(inverse);
  arm.wrist.quaternion.identity().slerp(handRotation,smoothstep(Math.abs(direction.z),.20,.59));
}

function moveArm(arm, tracked, shrug, dt) {
  const upper = tracked?.upper, lower = tracked?.lower;
  function valid(part) {
    return Array.isArray(part?.direction) && part.direction.length === 3 &&
      part.direction.every(Number.isFinite) && Number.isFinite(part.weight);
  }
  const hasWrist = valid(lower) && lower.weight >= .4;
  const amount = still ? 1 : 1 - Math.exp(-11*dt);
  goal.copy(arm.rest);
  if (valid(upper)) {
    const lift = hasWrist ? smoothstep(upper.direction[1],-.78,-.26) : smoothstep(upper.direction[1],-.30,.08);
    goal.lerp(joint.fromArray(upper.direction).normalize(),clamp(upper.weight*lift,0,1)).normalize();
  }
  arm.upperDirection.lerp(goal,amount).normalize();
  arm.shoulder.position.y=arm.socketY+shrug*.040;
  arm.shoulder.quaternion.setFromUnitVectors(down,arm.upperDirection);
  goal.copy(arm.upperDirection);
  if (hasWrist) {
    const bend=Math.max(smoothstep(arm.upperDirection.y,-.68,-.26), smoothstep(lower.direction[1],-.80,-.10));
    goal.lerp(joint.fromArray(lower.direction).normalize(),clamp(lower.weight*bend,0,1)).normalize();
  }
  arm.lowerDirection.lerp(goal,amount).normalize();
  inverse.copy(arm.shoulder.quaternion).invert();
  goal.copy(arm.lowerDirection).applyQuaternion(inverse);
  arm.elbow.quaternion.setFromUnitVectors(down,goal);
  poseWrist(arm);
}

const expressions = {
  laugh: {eyeSmile:.95,smile:.9,brow:.35,open:.55},
  frustration: {brow:-.75,angle:-.85,smile:-.45},
  surprise: {brow:.92,angle:.35,open:.60},
  concentration: {brow:-.42,angle:-.50,eyeSmile:.25},
};

function connect(setPose,setExpression) {
  const motion = new EventSource("/motion/live");
  motion.onmessage = event => setPose(JSON.parse(event.data));
  const studio = new EventSource("/studio/live");
  let revision;
  studio.onmessage = event => {
    const data = JSON.parse(event.data);
    if (revision && data?.viewerVersion && data.viewerVersion !== revision) {
      location.reload();
      return;
    }
    revision = data?.viewerVersion ?? revision;
    setExpression(data?.expression);
  };
  window.addEventListener("pagehide",()=>{ motion.close(); studio.close(); },{once:true});
}

function makeEmbers(scene) {
  const geometry=new THREE.CircleGeometry(1,12);
  return Array.from({length:7},(_,i)=>{
    const mat=new THREE.MeshBasicMaterial({color:i%2?"#eab568":"#c68462",transparent:true,depthWrite:false});
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.position.z=-.9-i*.03;
    mesh.scale.setScalar(.006+(i%3)*.003);
    scene.add(mesh);
    return mesh;
  });
}

async function start() {
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:still,powerPreference:"high-performance"});
  renderer.setClearColor(0,0);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.setPixelRatio(isOutput?1:Math.min(devicePixelRatio,1.5));
  stage.appendChild(renderer.domElement);
  const scene=new THREE.Scene();
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,24);
  camera.position.set(0,1.16,6);
  camera.lookAt(0,1.16,0);
  function resize() {
    const width=stage.clientWidth||720, height=stage.clientHeight||720;
    const aspect=width/height, halfHeight=Math.max(1.30,.97/aspect);
    camera.left=-halfHeight*aspect; camera.right=halfHeight*aspect;
    camera.top=halfHeight; camera.bottom=-halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
  }
  resize();
  window.addEventListener("resize",resize);
  const figure=await makeFigure(scene);
  const embers=makeEmbers(scene);
  let input={}, preset, received=-Infinity;
  if (still) {
    try {input=JSON.parse(query.get("pose"))||{};} catch {input={};}
    received=Infinity;
  } else {
    connect(value=>{
      input=value&&typeof value==="object"?value:{};
      received=value?performance.now():-Infinity;
    },value=>{preset=expressions[value];});
  }

  const state={yaw:0,pitch:0,roll:0,bYaw:0,bPitch:0,bRoll:0,shL:0,shR:0,
    eyeL:1,eyeR:1,gazeX:0,gazeY:0,browLY:0,browRY:0,browLA:0,browRA:0,
    mouthOpen:0,mouthForm:0,pucker:0,smileL:0,smileR:0,pony:0,fringe:0};
  const hold=[0,0], lids=[1,1];
  let previous=performance.now(), nextBlink=previous+3400, blinkEnd=0, nextOutputFrame=0;
  function tick(now) {
    if (!still && isOutput && now + .8 < nextOutputFrame) {
      requestAnimationFrame(tick);
      return;
    }
    if (isOutput) {
      const frameMs = 1000 / 30;
      nextOutputFrame = nextOutputFrame ? nextOutputFrame + frameMs : now + frameMs;
      if (nextOutputFrame < now) nextOutputFrame = now + frameMs;
    }
    const dt=clamp((now-previous)/1000,.001,.065);
    previous=now;
    const idle=!still && now-received>1500;
    const pose=idle?{}:input;
    const expression=preset??{};
    const get=(key,fallback=0)=>Number.isFinite(pose[key])?pose[key]:fallback;
    const center=(value,zone)=>Math.sign(value)*Math.max(0,Math.abs(value)-zone);
    const follow=(key,value,speed)=>{
      state[key]=still?value:damp(state[key],value,speed,dt);
    };
    follow("yaw",clamp(center(get("ParamAngleX"),5)*.85,-65,65),14);
    follow("pitch",clamp(center(get("ParamAngleY"),3)*.95,-28,28),14);
    follow("roll",clamp(center(get("ParamAngleZ"),3)*.95,-28,28),14);
    follow("bYaw",clamp(center(get("ParamBodyAngleX"),.45)*2.8,-32,32),11);
    follow("bPitch",clamp(center(get("ParamBodyAngleY"),.45)*1.1,-12,12),11);
    follow("bRoll",clamp(center(get("ParamBodyAngleZ"),.45)*1.1,-14,14),11);
    follow("shL",clamp(center(get("ParamShoulderLeft"),.12),-1,1),12);
    follow("shR",clamp(center(get("ParamShoulderRight"),.12),-1,1),12);

    if (idle && now>=nextBlink) {
      blinkEnd=now+145;
      nextBlink=now+3100+Math.random()*2500;
    }
    const a=idle?Number(now>=blinkEnd):clamp(get("ParamEyeLOpen",1),0,1);
    const b=idle?Number(now>=blinkEnd):clamp(get("ParamEyeROpen",1),0,1);
    const both=Math.max(a,b)<=.22;
    for (let i=0;i<2;i++) {
      const open=i?b:a, opposite=i?a:b;
      if (!still && (both || (open<=.12 && opposite>=.45))) hold[i]=Math.max(hold[i],now+150);
      const target=still?open:Number(now>=hold[i]);
      const maxStep = dt / (target < lids[i] ? .12 : .16);
      lids[i]=still?target:lids[i]+clamp(target-lids[i],-maxStep,maxStep);
      const smile=still?get(i?"ParamEyeRSmile":"ParamEyeLSmile"):expression.eyeSmile??0;
      state[i?"eyeR":"eyeL"]=lids[i]*(1-smile*.24);
    }
    if (still || Math.min(a,b)>.28) {
      follow("gazeX",center(get("ParamChibiGazeX",get("ParamEyeBallX")),.18),9);
      follow("gazeY",center(get("ParamChibiGazeY",get("ParamEyeBallY")),.18),9);
    }
    for (const side of ["L","R"]) {
      follow("brow"+side+"Y",clamp(get("ParamBrow"+side+"Y")+(expression.brow??0),-1,1),26);
      follow("brow"+side+"A",clamp(get("ParamBrow"+side+"Angle")+(expression.angle??0),-1,1),26);
      follow("smile"+side,clamp(get("ParamMouthSmile"+side)+(expression.smile??0),-1,1),29);
    }
    follow("mouthOpen",clamp(Math.max(get("ParamMouthOpenY"),expression.open??0),0,1),34);
    follow("mouthForm",clamp(get("ParamMouthForm"),-1,1),27);
    follow("pucker",clamp(get("ParamMouthPucker"),0,1),27);

    const breath=still?0:Math.sin(now*.0024)*.004;
    const pitch=degToRad(state.bPitch), yaw=degToRad(state.bYaw), roll=degToRad(state.bRoll);
    figure.hips.rotation.y=yaw*.43;
    figure.body.rotation.set(-pitch*.45,yaw,-roll*.65,"YXZ");
    figure.body.position.y=.44+breath+state.mouthOpen*.006;
    moveArm(figure.left,pose.boromarArms?.left,state.shL,dt);
    moveArm(figure.right,pose.boromarArms?.right,state.shR,dt);
    figure.head.position.y=.690-.19*Math.sin(degToRad(state.pitch));
    headRotation.set(degToRad(-state.pitch*.85),degToRad(state.yaw),degToRad(-state.roll*.8));
    figure.head.quaternion.copy(figure.body.quaternion).invert().multiply(inverse.setFromEuler(headRotation));
    follow("pony",clamp(-state.yaw*.003-state.roll*.005,-.22,.22),7);
    follow("fringe",clamp(-state.pitch*.00055,-.012,.012),11);
    figure.pony.rotation.z=state.pony;
    figure.face.update(state);

    const seconds=still?0:now/1000;
    embers.forEach((mesh,i)=>{
      const phase=(i*.243+seconds*(.04+i*.002))%1;
      mesh.position.y=.16+phase*2.07;
      mesh.position.x=(i%2?1:-1)*(.68+.15*Math.sin(i*2.52+seconds*.40));
      mesh.material.opacity=Math.sin(phase*Math.PI)*.49;
    });
    renderer.render(scene,camera);
    if (still) window.__boromar3dReady=true;
    else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
start().catch(error=>console.error("Boromar figure could not start.",error));
