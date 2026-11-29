// Reuse the deterministic renderer without changing its historical reports.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const source = readFileSync(join(__dirname, "turn-replay.cjs"), "utf8");
let prefix = source.slice(0, source.indexOf("async function main() {"));
if (!prefix.includes("async function makePage")) throw new Error("Replay helpers are unavailable.");
prefix = prefix.replace("    diagnose(mode) {", `    capturePieces() {
      const result = {};
      const children = avatar.children;
      const state = [];
      function save(node) {
        state.push([node, node.renderable, node.visible, node.alpha, node.filters]);
        for (const child of node.children || []) save(child);
      }
      save(avatar);
      for (const index of [1, 2, 3, 4]) {
        for (const child of children) child.renderable = false;
        const item = children[index];
        if (!item) continue;
        item.renderable = true; item.visible = true; item.alpha = 1; item.filters = null;
        const pieces = index === 2 || index === 4 ? item.children.filter(child => child.visible) : [item];
        for (const piece of pieces) {
          for (const sibling of item.children || []) sibling.renderable = sibling === piece;
          piece.renderable = true; piece.alpha = 1; piece.filters = null;
          app.renderer.render(app.stage);
          result[index + "-" + (item.children || []).indexOf(piece)] = app.view.toDataURL("image/png").split(",")[1];
        }
      }
      for (const [node, renderable, visible, alpha, filters] of state) Object.assign(node, { renderable, visible, alpha, filters });
      app.renderer.render(app.stage);
      return result;
    },
    diagnose(mode) {`);

const probe = `
async function main() {
  const directory = process.env.EMBER_PROBE_OUTPUT;
  if (!directory) throw new Error("Set EMBER_PROBE_OUTPUT to a new output directory.");
  await fs.mkdir(directory, { recursive: false });
  const variant = process.env.EMBER_PROBE_VARIANT || "before";
  const mode = process.env.EMBER_PROBE_MODE || "scan";
  const fingerprints = {};
  snapshots[variant] = await freezeInputs(variant);
  const browser = await chromium.launch({ headless: true, args: ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  try {
    const entry = await makePage(browser, variant, { width: frameWidth, height: frameHeight }, fingerprints);
    const probes = [];
    if (mode === "scan") {
      for (const yaw of [-90, -70, -50, -40, -35, -30, -25, -20, 0, 20, 25, 30, 35, 40, 50, 70, 90]) {
        probes.push({ name: "head-" + yaw, pose: { ParamAngleX: yaw } });
      }
      for (const yaw of [-90, -70, -50, -40, -35, -30, -25, -20, 0, 20, 25, 30, 35, 40, 50, 70, 90]) {
        probes.push({ name: "body-" + yaw, pose: { ParamBodyAngleX: yaw / 9 } });
      }
      probes.push({ name: "opposing-left", pose: { ParamAngleX: -45, ParamBodyAngleX: 5, ParamBodyAngleZ: 5, ParamShoulderLeft: .75, ParamShoulderRight: -.4 } });
      probes.push({ name: "opposing-right", pose: { ParamAngleX: 45, ParamBodyAngleX: -5, ParamBodyAngleZ: -5, ParamShoulderLeft: -.4, ParamShoulderRight: .75 } });
    } else if (mode === "head-sweep") {
      for (const sign of [-1, 1]) for (let magnitude = 25; magnitude <= 44; magnitude++) {
        const yaw = sign * magnitude;
        probes.push({ name: "head-" + yaw, pose: { ParamAngleX: yaw } });
      }
    } else {
      const config = JSON.parse(await fs.readFile(process.env.EMBER_PROBE_INPUT, "utf8"));
      probes.push(...config);
    }
    const report = { variant, mode, generatedAtUtc: new Date().toISOString(), origin, baseline: before, fingerprints, frames: [], errors: entry.errors };
    const groups = {};
    for (const [index, probe] of probes.entries()) {
      const frame = await render(entry.page, probe.pose);
      const file = String(index).padStart(3, "0") + "-" + probe.name + ".png";
      await fs.writeFile(path.join(directory, file), frame.image);
      if (mode === "pieces") {
        const pieces = await entry.page.evaluate(() => window.__replay.capturePieces());
        for (const [piece, png] of Object.entries(pieces)) {
          await fs.writeFile(path.join(directory, String(index).padStart(3, "0") + "-" + probe.name + "-piece-" + piece + ".png"), Buffer.from(png, "base64"));
        }
      }
      report.frames.push({ name: probe.name, input: probe.pose, renderedPose: frame.pose, projection: frame.projection, file });
      const group = probe.name.startsWith("head") ? "head" : probe.name.startsWith("body") ? "body" : "opposing";
      const region = group === "head" ? { left: 400, top: 0, width: 480, height: 420 } : { left: 330, top: 250, width: 620, height: 470 };
      (groups[group] ||= []).push({ image: await sharp(frame.image).extract(region).png().toBuffer(), label: probe.name });
      if (index % 8 === 0) console.log(variant + " " + index + "/" + probes.length);
    }
    for (const [group, items] of Object.entries(groups)) await sheet(path.join(directory, group + "-sheet.png"), items, 4, 300, group === "head" ? 300 : 265);
    report.webgl = await entry.page.evaluate(() => {
      const inspect = window.__replay.inspect();
      return { error: inspect.glError, shaders: inspect.shaders.map(({ action, status, log }) => ({ action, status, log })) };
    });
    assert.equal(entry.errors.length, 0, "Replay page errors");
    assert.equal(report.webgl.error, 0, "WebGL error");
    assert.ok(report.webgl.shaders.every(shader => shader.status), "Shader failed to compile");
    await fs.writeFile(path.join(directory, "report.json"), JSON.stringify(report, null, 2) + "\\n");
    console.log("Saved " + probes.length + " frames to " + directory);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
`;

new Function("require", "__dirname", "__filename", prefix + probe)(require, __dirname, __filename);
