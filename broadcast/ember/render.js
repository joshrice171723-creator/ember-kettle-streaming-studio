import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createEmber } from "./model.js";
import { createMotion } from "./motion.js";

const width = 360;
const height = 407;

function makeScene() {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
  });
  renderer.setSize(width, height);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const lightbox = new RoomEnvironment();
  scene.environment = pmrem.fromScene(lightbox, .055, .1, 60, { size: 128 }).texture;
  scene.environmentIntensity = .72;
  lightbox.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xffe0b7, 0x4c546b, 1.15));
  for (const [color, brightness, x, y, z] of [
    [0xffd1a1, 3.25, -2.5, 5.7, 4.5],
    [0xa9cfed, 2.15, 3.4, 2.8, 2],
    [0xff913b, 3.8, 2.3, 4.5, -3.8],
  ]) {
    const light = new THREE.DirectionalLight(color, brightness);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const camera = new THREE.PerspectiveCamera(31, width / height, .1, 24);
  camera.position.set(.02, 2.51, 7.75);
  camera.lookAt(0, 1.75, 0);

  const floorGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.25, 1.2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: "varying vec2 p; void main(){ p=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: "varying vec2 p; void main(){ float r=clamp(1.0-dot(p,p),0.0,1.0); gl_FragColor=vec4(0.025,0.015,0.02,0.44*r*r); }",
    }),
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(0, .01, .08);
  scene.add(floorGlow);
  return { renderer, scene, camera };
}

async function readMotion(onPose) {
  const server = document.body.dataset.pose;
  if (!server) return;
  let interval = 55;
  while (true) {
    if (document.hidden) {
      await new Promise(resolve => setTimeout(resolve, 300));
      continue;
    }
    try {
      const response = await fetch(server, { cache: "no-store", signal: AbortSignal.timeout(650) });
      if (response.ok) {
        onPose(await response.json());
        interval = 55;
      } else {
        interval = 650;
      }
    } catch {
      // The browser source can appear before the OBS script starts the tracker.
      interval = Math.min(850, interval * 2);
    }
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}

function main() {
  const { renderer, scene, camera } = makeScene();
  const rig = createEmber();
  const motion = createMotion(rig);
  scene.add(rig.root);
  document.querySelector("main").append(renderer.domElement);
  let pose = null;
  let lastPacket = -Infinity;
  let previous = performance.now();
  function receive(sample) {
    pose = sample;
    lastPacket = performance.now();
  }
  void readMotion(receive);
  renderer.setAnimationLoop(now => {
    const seconds = Math.min(.10, (now - previous) / 1000);
    previous = now;
    motion.update(now - lastPacket < 420 ? pose : null, now, Math.max(0, seconds));
    renderer.render(scene, camera);
    document.body.classList.add("rendering");
  });
  renderer.domElement.addEventListener("webglcontextlost", () => document.body.classList.remove("rendering"));
}

try {
  main();
} catch (error) {
  console.error("Ember 3D: " + error.message);
}
