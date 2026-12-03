import { createPose, drawOrder } from "./pose.mjs";
import { createRenderer } from "./renderer.mjs";

const canvas = document.querySelector("canvas");
const status = document.querySelector("#status");
const still = new URLSearchParams(location.search).has("still");

async function start() {
  const image = new Image();
  image.src = new URL("./art.png", import.meta.url).href;
  const response = await fetch(new URL("./art.json", import.meta.url));
  if (!response.ok) throw new Error("Layer map did not load.");
  const spec = await response.json();
  await image.decode();
  if (spec.sourceLayers !== 100 || image.width !== spec.atlas[0] || image.height !== spec.atlas[1]) {
    throw new Error("The layer map and artwork do not match.");
  }
  const draw = createRenderer(canvas, spec, image, still);
  const step = createPose();
  let pose = step({}, { instant: true });
  const paint = () => draw(pose, drawOrder(pose, spec.expressionSteps));
  function resize() {
    const scale = Math.min(devicePixelRatio || 1, 2, 2048 / Math.max(1, innerWidth, innerHeight));
    canvas.width = Math.max(1, Math.round(innerWidth * scale));
    canvas.height = Math.max(1, Math.round(innerHeight * scale));
    paint();
  }
  resize();
  addEventListener("resize", resize);
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => location.reload(), { once: true });
  status.hidden = true;
  document.documentElement.dataset.layers = String(spec.sourceLayers);
  if (still) {
    window.boromarLayers = (packet = {}, options = {}) => {
      pose = step(packet, { instant: true, ...options });
      paint();
      return pose;
    };
    return;
  }
  let packet = null,
    received = -Infinity,
    expression;
  const motion = new EventSource("/motion/live"),
    studio = new EventSource("/studio/live");
  motion.onmessage = (event) => {
    packet = JSON.parse(event.data);
    received = packet ? performance.now() : -Infinity;
  };
  studio.onmessage = (event) => {
    expression = JSON.parse(event.data)?.expression;
  };
  // The browser reconnects both event streams automatically after the tracker restarts.
  addEventListener(
    "pagehide",
    () => {
      motion.close();
      studio.close();
    },
    { once: true },
  );
  let previous = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (previous && now - previous < 30) return;
    const idle = now - received > 1200;
    const dt = Math.min(0.09, Math.max(0.001, (now - previous) / 1000));
    previous = now;
    pose = step(idle ? {} : packet, { now, dt, idle, expression });
    paint();
  }
  requestAnimationFrame(frame);
}
start().catch((error) => {
  status.hidden = false;
  status.textContent = "Boromar’s layer rig could not load.";
  console.error(error);
});
