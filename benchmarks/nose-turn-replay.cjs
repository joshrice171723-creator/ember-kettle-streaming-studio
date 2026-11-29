// Use the existing camera-off renderer with task-specific landmark probes.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const original = readFileSync(join(__dirname, "turn-replay.cjs"), "utf8");
let prefix = original.slice(0, original.indexOf("async function main() {"));
const marker = "  if (head) paintFeatures(part, frame, project);";
const hook = `  if (head && Math.abs(view.angle) === 45) {
    const tip = view.angle < 0 ? [463, 495] : [873, 495];
    const bridge = view.angle < 0 ? [505, 445] : [831, 445];
    const lip = [(view.mouth[0] + view.mouth[2]) / 2, (view.mouth[1] + view.mouth[3]) / 2];
    window.__noseLandmarks ||= {};
    window.__noseLandmarks[view.id] = { tip: project(...tip), bridge: project(...bridge), lip: project(...lip) };
  }
`;
const profileBranch = '  if (file === "profiles.mjs") {';
if (!prefix.includes(profileBranch) || !prefix.includes('    diagnose(mode) {')) throw new Error("Replay hooks changed.");
prefix = prefix.replace(profileBranch, profileBranch + "\n    source = source.replace(" + JSON.stringify(marker) + ", " + JSON.stringify(hook + marker) + ");");
prefix = prefix.replace('      target = { ...neutralPose, ...input };', '      window.__noseLandmarks = {};\n      target = { ...neutralPose, ...input };');
prefix = prefix.replace('    diagnose(mode) {', `    landmarks() {
      const matrix = profiles?.headLayer.worldTransform;
      if (!matrix) return {};
      const convert = ([x, y]) => [matrix.a * x + matrix.c * y + matrix.tx, matrix.b * x + matrix.d * y + matrix.ty];
      return Object.fromEntries(Object.entries(window.__noseLandmarks || {}).map(([name, points]) =>
        [name, Object.fromEntries(Object.entries(points).map(([key, point]) => [key, convert(point)]))]));
    },
    diagnose(mode) {`);

const main = `
async function main() {
  const directory = process.env.EMBER_NOSE_OUTPUT;
  if (!directory) throw Error("Set EMBER_NOSE_OUTPUT to a new directory.");
  await fs.mkdir(directory, { recursive: false });
  const fingerprints = {};
  snapshots.after = await freezeInputs("after");
  const browser = await chromium.launch({ headless: true, args: ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  try {
    const entry = await makePage(browser, "after", { width: frameWidth, height: frameHeight }, fingerprints);
    const probes = [{ name: "neutral", pose: {} }];
    for (const sign of [-1, 1]) {
      for (const magnitude of [30, 32, 33, 34, 35, 36, 38, 45, 90]) {
        probes.push({ name: "head-" + sign * magnitude, pose: { ParamAngleX: sign * magnitude } });
      }
      probes.push({ name: "pitch-roll-" + sign, pose: { ParamAngleX: sign * 33, ParamAngleY: sign * 15, ParamAngleZ: sign * 15, ParamEyeLOpen: 0, ParamEyeROpen: 0 } });
      probes.push({ name: "speaking-" + sign, pose: { ParamAngleX: sign * 33, ParamMouthOpenY: .55, ParamMouthForm: -.4 } });
    }
    const report = { source: origin, generatedAtUtc: new Date().toISOString(), fingerprints, frames: [], errors: entry.errors };
    const items = [];
    for (const [index, probe] of probes.entries()) {
      const frame = await render(entry.page, probe.pose);
      const landmarks = await entry.page.evaluate(() => window.__replay.landmarks());
      const file = String(index).padStart(3, "0") + "-" + probe.name + ".png";
      await fs.writeFile(path.join(directory, file), frame.image);
      report.frames.push({ name: probe.name, input: probe.pose, pose: frame.pose, projection: frame.projection, landmarks, file });
      items.push({ image: await sharp(frame.image).extract({ left: 450, top: 45, width: 380, height: 280 }).png().toBuffer(), label: probe.name });
      if (index % 8 === 0) console.log(index + "/" + probes.length);
    }
    await sheet(path.join(directory, "nose-poses.png"), items, 4, 380, 314);
    const inspect = await entry.page.evaluate(() => window.__replay.inspect());
    report.webgl = { error: inspect.glError, shaders: inspect.shaders.map(({ action, status, log }) => ({ action, status, log })) };
    assert.equal(entry.errors.length, 0);
    assert.equal(report.webgl.error, 0);
    assert.ok(report.webgl.shaders.every(shader => shader.status));
    await fs.writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\\n");
    console.log("Saved " + probes.length + " poses to " + directory);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
`;
new Function("require", "__dirname", "__filename", prefix + main)(require, __dirname, __filename);
