import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const preview = join(root, 'live2d-work/preview');
const require = createRequire(import.meta.url);
const { chromium } = require(join(process.env.USERPROFILE,
  '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const work = await mkdtemp(join(tmpdir(), 'ember-video-replay-'));
const port = Number(process.env.EMBER_VIDEO_REPLAY_PORT ?? 17863);
assert.notEqual(port, 17838);
const origin = `http://127.0.0.1:${port}`;
const request = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
const installedOrigin = 'http://127.0.0.1:17838';
const pauseInstalled = process.env.EMBER_REPLAY_PAUSE_INSTALLED === '1';
const label = process.env.EMBER_REPLAY_LABEL ?? 'results';
const resultFile = join(root, `benchmarks/video-output-replay-${label}.json`);
async function waitCamera(base, predicate, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await request(base + '/camera').then(r => r.json());
    if (predicate(last)) return last;
    await pause(150);
  }
  throw Error(`Camera state timeout at ${base}: ${last?.state}/${last?.microphone}`);
}
const metadata = join(work, 'source.json');
const video = process.env.EMBER_VIDEO_REPLAY_CLIP ?? join(tmpdir(), 'ember-pro-bench/labelled/default.wmv');
const hashes = {};
for (const name of await readdir(preview)) {
  if (!name.endsWith('.mjs') && !['capture.py', 'speech.py'].includes(name)) continue;
  const content = await readFile(join(preview, name), 'utf8');
  hashes[name] = createHash('sha256').update(content).digest('hex');
  await writeFile(join(work, name), content);
}
for (const name of ['Ember Kettle.moc3', 'Ember Kettle.model3.json',
  'Ember Kettle.2048/texture_00.png', 'turns/artwork.json', 'turns/speech-atlas.png',
  ...['left45', 'left90', 'right45', 'right90'].flatMap(view =>
    ['head', 'body'].map(part => `turns/${view}-${part}.png`))]) {
  hashes[`model/${name}`] = createHash('sha256').update(
    await readFile(join(root, 'live2d-work/runtime/Ember Kettle', name))).digest('hex');
}
let serverCode = await readFile(join(work, 'serve.mjs'), 'utf8');
serverCode = serverCode.replace('const preview = fileURLToPath(new URL(".", import.meta.url));',
  `const preview = ${JSON.stringify(preview)};`);
serverCode = serverCode.replace('join(preview, "capture.py")', JSON.stringify(join(root, 'benchmarks/video-capture-worker.py')));
serverCode = serverCode.replace('studio.syncHotkeys();', 'await studio.configure({ globalHotkeys: false, tracking: { microphone: false } });');
for (const name of Object.keys(hashes).filter(name => name.endsWith('.mjs'))) {
  serverCode = serverCode.replaceAll(`join(preview, "${name}")`, JSON.stringify(join(work, name)));
}
await writeFile(join(work, 'serve.mjs'), serverCode);
const server = spawn(process.execPath, [join(work, 'serve.mjs')], {
  windowsHide: true, cwd: root, env: { ...process.env, EMBER_PREVIEW_PORT: String(port),
    EMBER_REPLAY_PREVIEW: work, EMBER_REPLAY_VIDEO: video, EMBER_REPLAY_METADATA: metadata },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', value => { serverLog += value; });
server.stderr.on('data', value => { serverLog += value; });
const percentile = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.ceil(p * sorted.length) - 1] * 100) / 100 : null;
};
const stats = values => ({ count: values.length, p50: percentile(values, .5),
  p95: percentile(values, .95), p99: percentile(values, .99), max: percentile(values, 1) });
let browser;
let originalCamera, installedPaused = false, outcome;
try {
  let healthy = false;
  for (let i = 0; i < 100; i++) {
    try { healthy = (await request(origin + '/health')).ok; } catch {}
    if (healthy) break;
    await pause(200);
  }
  assert.ok(healthy, serverLog);
  browser = await chromium.launch({ headless: true, args: ['--enable-gpu', '--use-angle=d3d11',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 920 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Expose the actual application for passive postrender instrumentation.
  await page.route('**/preview.mjs', async route => {
    const source = await readFile(join(work, 'preview.mjs'), 'utf8');
    assert.ok(source.includes('const app = new PIXI.Application('));
    await route.fulfill({ contentType: 'text/javascript', body:
      source.replace('const app = new PIXI.Application(', 'const app = window.__replayApp = new PIXI.Application(') });
  });
  await page.addInitScript(() => {
    const Native = window.EventSource;
    window.EventSource = class extends Native {
      constructor(url, options) {
        super(url, options);
        if (url === '/motion/live') this.addEventListener('message', event => {
          const [sequence, readAt, sentAt] = event.lastEventId.split('/').map(Number);
          if (sequence && sequence !== window.__lastReplaySequence) {
            window.__lastReplaySequence = sequence;
            window.__pendingReplay = { readAt, sentAt, receivedAt: Date.now() };
          }
        });
      }
    };
  });
  await page.goto(origin + '/?output', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__replayApp &&
    document.getElementById('status')?.textContent.startsWith('Model ready'), null, { timeout: 60000 });
  const sceneName = process.env.EMBER_REPLAY_SCENE ?? 'WoW + Ember Kettle';
  const { resolution } = await request(origin + '/output-resolution?scene=' + encodeURIComponent(sceneName)).then(r => r.json());
  assert.ok(resolution > 0 && resolution <= 1, 'Invalid production scene resolution.');
  await page.evaluate(value => {
    const app = window.__replayApp;
    app.renderer.resolution = value;
    app.renderer.resize(app.screen.width, app.screen.height);
  }, resolution);
  await page.evaluate(() => {
    window.__replayTrace = [];
    let last = performance.now();
    window.__replayApp.renderer.on('postrender', () => {
      const now = performance.now(), pending = window.__pendingReplay;
      const epoch = Date.now();
      window.__replayTrace.push({ epoch, gap: now - last, readAt: pending?.readAt ?? null,
        read: pending ? epoch - pending.readAt : null,
        send: pending ? epoch - pending.sentAt : null,
        receipt: pending ? epoch - pending.receivedAt : null });
      window.__pendingReplay = undefined;
      last = now;
    });
  });
  let backgroundCamera;
  originalCamera = await request(installedOrigin + '/camera').then(r => r.json());
  if (pauseInstalled && originalCamera.state === 'ready') {
    installedPaused = true;
    await request(installedOrigin + '/camera/stop', { method: 'POST', headers: { Origin: installedOrigin } });
    await waitCamera(installedOrigin, state => state.state === 'off');
  }
  const live = await request(installedOrigin + '/camera').then(r => r.json());
  backgroundCamera = { state: live.state, frames: live.frames, face: live.face,
    useMicrophone: live.useMicrophone, microphone: live.microphone };
  const startResponse = await request(origin + '/camera/start', { method: 'POST', headers: { Origin: origin } });
  assert.ok(startResponse.ok);
  const camera = [], reports = [];
  let source;
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const [snapshot, performanceReports] = await Promise.all([
      request(origin + '/camera').then(r => r.json()), request(origin + '/performance').then(r => r.json())]);
    camera.push({ at: Date.now(), ...snapshot });
    for (const report of performanceReports) {
      if (!reports.some(prior => prior.id === report.id && prior.at === report.at)) reports.push(report);
    }
    try { source = JSON.parse(await readFile(metadata, 'utf8')); } catch {}
    if (snapshot.state === 'error') throw Error(snapshot.message);
    if (source?.complete) break;
    await pause(250);
  }
  assert.ok(source?.complete, 'Video replay did not complete before timeout.');
  await pause(750);
  source = JSON.parse(await readFile(metadata, 'utf8'));
  camera.push({ at: Date.now(), ...await request(origin + '/camera').then(r => r.json()) });
  const trace = await page.evaluate(() => window.__replayTrace);
  const gpu = await page.evaluate(() => {
    const app = window.__replayApp, gl = app.renderer.gl;
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      width: app.screen.width, height: app.screen.height, bufferWidth: app.view.width, bufferHeight: app.view.height };
  });
  const ready = camera.filter(s => s.state === 'ready');
  const faceSamples = camera.filter(s => s.faceSequence > 0);
  const firstAt = source.start_epoch_ms;
  const finalAt = firstAt + source.duration_seconds * 1000;
  const active = trace.filter(s => s.epoch >= firstAt && s.epoch <= finalAt);
  const measured = trace.filter(s => s.read !== null &&
    s.epoch - s.read >= firstAt && s.epoch - s.read <= finalAt);
  const captures = new Set(measured.filter(s => s.epoch <= finalAt).map(s => s.readAt));
  assert.equal(source.emitted + source.skipped, source.frames, 'Replay source accounting mismatch.');
  assert.ok((ready.at(-1)?.frames?.timing?.camera?.count ?? 0) <= source.emitted,
    'Capture decoded more frames than the single source timeline emitted.');
  outcome = {
    runStatus: measured.length ? 'measured' : 'failed-no-calibrated-feature-samples',
    method: 'Real15fps OpenFace footage through capture.py, cameraController, local SSE and actual browser renderer.',
    limitations: ['Software camera-read to renderer submission only.',
      'Monitor scanout, physical motion, source phonemes and recorded audio sync are unmeasured.',
      'Rendered rate depends on the reported WebGL backend and current system load.'],
    replayPreparation: 'The complete footage is decoded into RAM before the timed15fps camera-reader sequence.',
    sceneFootprint: { sceneName, resolution, method: 'Applied the production output-resolution response before timing.' },
    backgroundCamera,
    installedCameraBefore: { state: originalCamera.state, useMicrophone: originalCamera.useMicrophone,
      microphone: originalCamera.microphone },
    duplicateTrackerPaused: installedPaused,
    source: { url: 'https://raw.githubusercontent.com/TadasBaltrusaitis/OpenFace/master/samples/default.wmv', ...source },
    environment: gpu, sourceHashes: hashes,
    activeSeconds: (finalAt - firstAt) / 1000,
    submittedFrames: active.length,
    submittedFps: active.length / ((finalAt - firstAt) / 1000),
    readToSubmitMs: stats(measured.map(s => s.read)), sendToSubmitMs: stats(measured.map(s => s.send)),
    receiptToSubmitMs: stats(measured.map(s => s.receipt)),
    frameGapMs: stats(active.map(s => s.gap)),
    featureEstimatesRendered: measured.length,
    featureEstimatesDuringSource: measured.filter(s => s.epoch <= finalAt).length,
    featureEstimateUpdatesPerSecond: measured.filter(s => s.epoch <= finalAt).length / source.duration_seconds,
    freshCaptureFramesRendered: captures.size,
    freshCaptureFramesPerSecond: captures.size / source.duration_seconds,
    replacedBeforeCapture: source.skipped,
    capturedWithoutCompletedFullAnalysis: source.worker_timing
      ? source.emitted - source.worker_timing.face.count : null,
    workerTiming: source.worker_timing,
    finalCameraTiming: ready.at(-1)?.frames?.timing,
    fullFaceResults: ready.at(-1)?.faceSequence,
    featureResults: ready.at(-1)?.featureSequence,
    calibrated: ready.some(sample => sample.calibrated),
    calibrationReportedMs: ready.find(sample => sample.calibrated)?.at - firstAt,
    errors, cameraPolls: camera, performanceReports: reports,
    submitTrace: trace,
  };
  assert.equal(errors.length, 0, errors.join('\n'));
  await writeFile(resultFile, JSON.stringify(outcome, null, 2));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(outcome).filter(([key]) =>
    !['cameraPolls', 'performanceReports', 'sourceHashes', 'submitTrace'].includes(key))), null, 2));
} catch (error) {
  let preparation;
  try { preparation = JSON.parse(await readFile(metadata, 'utf8')); } catch {}
  await writeFile(join(root, 'benchmarks/video-output-replay-failure.json'), JSON.stringify({
    runStatus: 'failed', reason: error.message, at: new Date().toISOString(), preparation,
    serverLog: serverLog.slice(-4000), sourceHashes: hashes,
  }, null, 2));
  throw error;
} finally {
  try { await request(origin + '/camera/stop', { method: 'POST', headers: { Origin: origin } }); } catch {}
  if (browser) await browser.close();
  server.kill();
  let restoreError;
  if (installedPaused) {
    try {
      const state = await request(installedOrigin + '/camera').then(r => r.json());
      if (state.useMicrophone !== originalCamera.useMicrophone) {
        await request(installedOrigin + '/camera/mic/' + (originalCamera.useMicrophone ? 'on' : 'off'),
          { method: 'POST', headers: { Origin: installedOrigin } });
      }
      await request(installedOrigin + '/camera/start', { method: 'POST', headers: { Origin: installedOrigin } });
      const restored = await waitCamera(installedOrigin, state => state.state === 'ready' &&
        state.microphone === (originalCamera.useMicrophone ? 'ready' : 'off'), 60000);
      if (outcome) outcome.installedCameraRestored = { state: restored.state, microphone: restored.microphone,
        useMicrophone: restored.useMicrophone, calibrated: restored.calibrated };
    } catch (error) {
      restoreError = error;
      if (outcome) outcome.installedCameraRestoreError = error.message;
    }
  }
  if (outcome) await writeFile(resultFile, JSON.stringify(outcome, null, 2));
  if (restoreError) throw restoreError;
}
