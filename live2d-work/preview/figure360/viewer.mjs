import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { makeRig } from "/pose.mjs";

const query = new URLSearchParams(location.search);
const output = query.has("output"),
  still = query.has("still");
const stage = document.querySelector("#stage"),
  status = document.querySelector("#status");

async function start() {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: still,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(output ? 1 : Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 25);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.13, -0.035);
  controls.enablePan = false;
  controls.enableDamping = !still;
  controls.enabled = !output;
  controls.minZoom = 0.7;
  controls.maxZoom = 3;
  controls.rotateSpeed = 0.72;
  function angle(yaw = 0, elevation = 1.5) {
    const a = THREE.MathUtils.degToRad(yaw),
      e = THREE.MathUtils.degToRad(elevation),
      r = 5.0;
    camera.position.set(
      r * Math.sin(a) * Math.cos(e),
      controls.target.y + r * Math.sin(e),
      controls.target.z + r * Math.cos(a) * Math.cos(e),
    );
    camera.lookAt(controls.target);
    controls.update();
  }
  angle(Number(query.get("angle") ?? 0));
  const hemi = new THREE.HemisphereLight(0xfff6ed, 0xe6d9e6, 1.85);
  scene.add(hemi);
  for (const [x, y, z, hex, intensity] of [
    [-3, 5, 5, 0xfff1de, 1.55],
    [3, 2, 3, 0xe7ebff, 0.64],
    [2, 4, -4, 0xffe2c7, 1.32],
  ]) {
    const light = new THREE.DirectionalLight(hex, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }
  let redraw = true;
  function resize() {
    const w = stage.clientWidth || 720,
      h = stage.clientHeight || 720,
      ratio = w / h;
    const half = Math.max(1.21, 0.77 / ratio);
    camera.left = -half * ratio;
    camera.right = half * ratio;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    redraw = true;
  }
  resize();
  addEventListener("resize", resize);
  const { scene: model } = await new GLTFLoader().loadAsync("/Boromar.glb");
  scene.add(model);
  model.traverse((mesh) => {
    if (mesh.isSkinnedMesh) mesh.frustumCulled = false;
  });
  const apply = makeRig(model);
  let packet = {},
    received = -Infinity,
    expression,
    rotating = query.has("spin");
  let motion, studio;
  if (!still) {
    motion = new EventSource("/motion/live");
    studio = new EventSource("/studio/live");
    motion.onmessage = (e) => {
      const data = JSON.parse(e.data);
      packet = data ?? {};
      received = data ? performance.now() : -Infinity;
    };
    studio.onmessage = (e) => {
      expression = JSON.parse(e.data)?.expression;
    };
    addEventListener(
      "pagehide",
      () => {
        motion.close();
        studio.close();
      },
      { once: true },
    );
  }
  const rotate = document.querySelector("#rotate");
  function setRotate(value) {
    rotating = value;
    controls.autoRotate = value;
    rotate.setAttribute("aria-pressed", String(value));
    rotate.textContent = value ? "Pause" : "Rotate";
  }
  controls.autoRotateSpeed = 2.8;
  setRotate(rotating);
  for (const el of document.querySelectorAll("[data-angle]"))
    el.onclick = () => {
      setRotate(false);
      angle(Number(el.dataset.angle));
    };
  rotate.onclick = () => setRotate(!rotating);
  const draw = () => renderer.render(scene, camera);
  let prev = 0;
  function render(now) {
    if (output && prev && now - prev < 32) {
      requestAnimationFrame(render);
      return;
    }
    const dt = Math.min(0.07, Math.max(0.001, (now - prev) / 1000 || 1 / 30));
    prev = now;
    const idle = now - received > 1500;
    const changed = apply(idle ? {} : packet, { dt, idle, now, expression });
    controls.update(dt);
    if (!output || rotating || redraw || changed) {
      draw();
      redraw = false;
    }
    requestAnimationFrame(render);
  }
  if (still) {
    // This uses the same loaded mesh, rig and renderer as the OBS source.
    window.boromarView = (yaw = 0, pose = {}, elev = 1.5, sequenceTime) => {
      angle(yaw, elev);
      apply(pose, { instant: sequenceTime === undefined, dt: 1 / 30, now: sequenceTime ?? 1000 });
      draw();
      return renderer.info.render.triangles;
    };
    window.boromarView(Number(query.get("angle") ?? 0));
  } else {
    apply({}, { instant: true });
    draw();
    requestAnimationFrame(render);
  }
  status.hidden = true;
  window.boromar360Ready = true;
}
start().catch((error) => {
  status.textContent = "Boromar could not load.";
  console.error(error);
});
