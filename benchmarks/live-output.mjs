import { writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const base = "http://127.0.0.1:17838";
const duration = Number(process.argv[2] ?? 45);
if (!Number.isFinite(duration) || duration < 10 || duration > 600) throw new Error("Choose 10 to 600 seconds.");
const scene = process.argv[3] ?? "gameplay";
const reports = { gameplay: "live-output-results.json", "camera-test": "live-camera-test-results.json", forge: "live-forge-results.json" };
if (!Object.hasOwn(reports, scene)) throw new Error("Choose gameplay, camera-test, or forge.");
const read = async path => {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
};
const health = await read("/health");
if (!health.viewerVersion) throw new Error("The installed server does not report a viewer revision.");
const windows = new Map(), cameraPolls = [], errors = [];
const start = Date.now();
while (Date.now() - start < duration * 1000) {
  try {
    const [reports, camera] = await Promise.all([read("/performance"), read("/camera")]);
    for (const report of reports) {
      if (report.at >= start && report.source === "OBS" && report.viewerVersion === health.viewerVersion) {
        windows.set(`${report.id}/${report.at}`, report);
      }
    }
    const { state, calibrated, face, shoulders, microphone, frames, processingMs } = camera;
    cameraPolls.push({ elapsedMs: Date.now() - start, state, calibrated, face, shoulders, microphone, frames, processingMs });
  } catch (e) { errors.push({ elapsedMs: Date.now() - start, message: e.message }); }
  await wait(1500);
}
const observations = [...windows.values()];
const frames = observations.reduce((n, w) => n + w.frameGapMs.count, 0);
const elapsedMs = observations.reduce((n, w) => n + w.elapsedMs, 0);
const summary = { viewerVersion: health.viewerVersion, elapsedSeconds: (Date.now() - start) / 1000,
  reportingWindows: windows.size, sourceCount: new Set(observations.map(w => w.id)).size,
  frameRate: elapsedMs ? Math.round(frames * 100000 / elapsedMs) / 100 : null,
  bufferSizes: [...new Set(observations.map(w => `${w.bufferWidth}x${w.bufferHeight}`))],
  facePresentPolls: cameraPolls.filter(p => p.face).length, totalCameraPolls: cameraPolls.length,
  fetchErrors: errors.length };
const result = { scope: "Installed OBS browser source. Frame time ends at software submission. Camera polls contain timing values only.", scene,
  startedAt: new Date(start).toISOString(), summary, windows: observations, cameraPolls, errors };
const destination = process.argv[4] ?? new URL(reports[scene], import.meta.url);
await writeFile(destination, JSON.stringify(result, null, 2));
console.log(JSON.stringify(summary));
if (!windows.size) process.exitCode = 1;
