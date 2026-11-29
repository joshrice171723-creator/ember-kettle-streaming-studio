const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { chromium } = require(path.join(process.env.USERPROFILE,
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));
const sharp = require(path.resolve(__dirname, "../live2d-work/tools/node_modules/sharp"));

const root = path.resolve(__dirname, "..");
const origin = process.env.EMBER_STUDIO_URL || "http://127.0.0.1:17868";
const before = process.env.EMBER_BASELINE_FOLDER || path.join(process.env.LOCALAPPDATA,
  "WoW Broadcast/Live2D/Rig-backup-20261128-191150");
const output = path.join(root, "benchmarks");
const frameWidth = 1280, frameHeight = 720;
const step = 1000 / 60;
const quick = process.argv.includes("--quick");
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
const rounded = n => Math.round(n * 10000) / 10000;
const snapshots = {};
const markedInputs = [
  ["32 degrees closed", { ParamAngleX: 32 }],
  ["32 degrees oo", { ParamAngleX: 32, ParamMouthOpenY: .5, ParamMouthForm: -.9 }],
  ["32 degrees ee", { ParamAngleX: 32, ParamMouthOpenY: .5, ParamMouthForm: .9 }],
  ["left down roll", { ParamAngleX: -65, ParamAngleY: -28, ParamAngleZ: -22 }],
  ["right up roll", { ParamAngleX: 65, ParamAngleY: 28, ParamAngleZ: 22 }],
  ["opposing swivel", { ParamAngleX: -45, ParamBodyAngleX: 8, ParamBodyAngleZ: 5, ParamShoulderLeft: .75, ParamShoulderRight: -.4 }],
];

async function freezeInputs(variant) {
  const files = new Map();
  const source = variant === "before" ? path.join(before, "preview") : path.join(root, "live2d-work/preview");
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(mjs|css|html)$/.test(entry.name)) continue;
    const name = entry.name === "index.html" ? "/" : "/" + entry.name;
    const type = entry.name.endsWith(".mjs") ? "text/javascript" : entry.name.endsWith(".css") ? "text/css" : "text/html";
    files.set(name, { body: await fs.readFile(path.join(source, entry.name)), contentType: type });
  }
  const model = variant === "before" ? path.join(before, "runtime/Ember Kettle") : path.join(root, "live2d-work/runtime/Ember Kettle");
  async function walk(folder, relative = "") {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      const name = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) await walk(path.join(folder, entry.name), name);
      else {
        const url = name.startsWith("turns/") ? "/" + name : "/model/" + name;
        const type = name.endsWith(".png") ? "image/png" : name.endsWith(".json") ? "application/json" : "application/octet-stream";
        files.set(url, { body: await fs.readFile(path.join(folder, entry.name)), contentType: type });
      }
    }
  }
  await walk(model);
  return files;
}

function instrument(source, file) {
  if (file === "profiles.mjs") {
    const marker = "const follow = 1 - Math.exp(-dt / 120);";
    assert.ok(source.includes(marker), "Profile dynamics hook changed.");
    return source.replace(marker, `if (window.__replayFrozenPhysics) {
      followYaw = head; followBody = body; followPitch = pitch; swing = 0; velocity = 0;
    }
    ${marker}`);
  }
  if (file === "deform.mjs") {
    const marker = "const hairFollow = 1 - Math.exp(-elapsed / 126);";
    assert.ok(source.includes(marker), "Front dynamics hook changed.");
    return source.replace(marker, `if (window.__replayFrozenPhysics) {
      hairYaw = yaw; hairNod = nod; hairRoll = roll; pendantAngle = 0; pendantSpeed = 0;
    }
    ${marker}`);
  }
  if (file !== "preview.mjs") return source;
  assert.ok(source.includes("stage.append(app.view);"), "Application hook changed.");
  source = source.replace("stage.append(app.view);", `stage.append(app.view);
    app.stop(); app.ticker.autoStart = false; app.ticker.maxFPS = 0;
    app.ticker.remove(app.render, app);`);
  const marker = 'showStatus("Model ready. Camera is off.");';
  const position = source.lastIndexOf(marker);
  assert.ok(position > 0, "Ready hook changed.");
  return source.slice(0, position) + `
  let replayClock = 10000;
  let replayMovieCanvas;
  Object.defineProperty(performance, "now", { value: () => replayClock, configurable: true });
  window.__replay = {
    ready: true,
    render(input, held = true, ticks = 1, format = "png", caption = "") {
      target = { ...neutralPose, ...input };
      window.__replayFrozenPhysics = held;
      if (held) Object.assign(values, target);
      for (let i = 0; i < ticks; i++) {
        if (held) replayClock = 10000; else replayClock += 1000 / 60;
        app.ticker.lastTime = replayClock - 1000 / 60;
        app.ticker.update(replayClock);
      }
      app.renderer.render(app.stage);
      if (format === "jpeg") {
        if (!replayMovieCanvas) {
          replayMovieCanvas = document.createElement("canvas");
          replayMovieCanvas.width = 640; replayMovieCanvas.height = 720;
        }
        const context = replayMovieCanvas.getContext("2d");
        context.fillStyle = "#201e23"; context.fillRect(0, 0, 640, 720);
        const sourceX = Math.max(0, (app.view.width - 640) / 2);
        context.drawImage(app.view, sourceX, 0, 640, 680, 0, 40, 640, 680);
        context.fillStyle = "#242229"; context.fillRect(0, 0, 640, 40);
        context.fillStyle = "white"; context.font = "16px Arial, sans-serif"; context.textAlign = "center";
        context.fillText(caption, 320, 25);
        return { jpeg: replayMovieCanvas.toDataURL("image/jpeg", .93).split(",")[1], simulatedAtMs: replayClock };
      }
      return {
        png: app.view.toDataURL("image/png").split(",")[1],
        pose: { ...renderedPose }, projection: projection && { ...projection },
      };
    },
    frame: () => ({ width: app.view.width, height: app.view.height }),
    scale: () => ({ x: avatar.scale.x, y: avatar.scale.y }),
    resize() { app.resize(); size(); },
    inspect() {
      function node(display) {
        const matrix = display.worldTransform;
        return { type: display.constructor.name, renderable: display.renderable, visible: display.visible,
          alpha: display.alpha, worldAlpha: display.worldAlpha,
          worldTransform: { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d, tx: matrix.tx, ty: matrix.ty },
          bounds: display.getBounds(true), filterArea: display.filterArea,
          filters: display.filters?.map(filter => ({ enabled: filter.enabled, padding: filter.padding,
            resolution: filter.resolution, uniforms: Object.fromEntries(Object.entries(filter.uniforms)
              .filter(([key]) => key !== "uSampler").map(([key, value]) => [key, ArrayBuffer.isView(value) ? Array.from(value) : value])),
            fragment: filter.program.fragmentSrc })),
          children: display.children?.map(node) };
      }
      return { projection, pose: renderedPose, avatar: node(avatar), glError: app.renderer.gl.getError(),
        shaders: window.__replayGlLogs || [] };
    },
    diagnose(mode) {
      const passFragment = "varying vec2 vTextureCoord; uniform sampler2D uSampler; void main(){gl_FragColor=texture2D(uSampler,vTextureCoord);}";
      function mutate(display) {
        if (mode === "plain" && display.filters) display.filters = display.filters.map(() => new PIXI.Filter(undefined, passFragment));
        if (mode === "none" || mode === "all-renderable") display.filters = null;
        if (mode === "all-renderable") display.renderable = true;
        for (const child of display.children || []) mutate(child);
      }
      mutate(avatar);
      app.renderer.reset();
      app.renderer.render(app.stage);
      return app.view.toDataURL("image/png").split(",")[1];
    },
  };
  ` + source.slice(position);
}

async function makePage(browser, variant, viewport, fingerprints) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  const logs = [];
  const verifiedLiveFiles = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (["error", "warning", "warn"].includes(message.type())) logs.push({ type: message.type(), text: message.text() });
    if (message.type() === "error" && /shader|webgl|GL_INVALID|framebuffer/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => {
    window.EventSource = class { close() {} };
    window.__replayGlLogs = [];
    for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].filter(Boolean)) {
      const compile = proto.compileShader;
      proto.compileShader = function(shader) {
        compile.call(this, shader);
        const source = this.getShaderSource(shader);
        const status = this.getShaderParameter(shader, this.COMPILE_STATUS);
        if (!status || /extent|nextView|vTextureCoord/.test(source)) window.__replayGlLogs.push({ action: "compile", status, log: this.getShaderInfoLog(shader), source });
      };
      const link = proto.linkProgram;
      proto.linkProgram = function(program) {
        link.call(this, program);
        window.__replayGlLogs.push({ action: "link", status: this.getProgramParameter(program, this.LINK_STATUS), log: this.getProgramInfoLog(program) });
      };
    }
  });
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    const name = decodeURIComponent(url.pathname);
    if (name === "/studio") {
      const response = await route.fetch();
      const data = await response.json();
      data.settings.frame = { zoom: 1, x: 0, y: 0 };
      data.expression = null;
      return route.fulfill({ response, json: data });
    }
    const frozen = snapshots[variant].get(name);
    if (frozen) {
      if (variant === "after") {
        const live = await route.fetch();
        const matches = live.status() === 200 && (name === "/" || sha(await live.body()) === sha(frozen.body));
        if (!matches) {
          errors.push("Live asset differs from the frozen candidate: " + name + " (HTTP " + live.status() + ")");
          return route.fulfill({ status: 503, body: "Frozen candidate verification failed" });
        }
        verifiedLiveFiles.push(name);
      }
      fingerprints[variant + name] = sha(frozen.body);
      let body = frozen.body;
      if (name.endsWith(".mjs")) body = instrument(body.toString("utf8"), path.basename(name));
      if (name === "/") body = body.toString("utf8").replace('<html lang="en">', '<html lang="en" data-output>');
      return route.fulfill({ status: 200, contentType: frozen.contentType, body });
    }
    if (name.endsWith(".mjs") || name.startsWith("/model/") || name.startsWith("/turns/")) {
      errors.push("Missing frozen asset " + variant + name);
      return route.fulfill({ status: 404, body: "Missing frozen replay asset" });
    }
    return route.continue();
  });
  await page.goto(origin + "/?output", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__replay?.ready, null, { timeout: 60000, polling: 100 });
  const size = await page.evaluate(() => window.__replay.frame());
  assert.deepEqual(size, viewport);
  const initialScale = await page.evaluate(() => window.__replay.scale());
  return { page, errors, logs, initialScale, verifiedLiveFiles };
}

async function render(page, pose, held = true, ticks = 1) {
  const data = await page.evaluate(args => window.__replay.render(...args), [pose, held, ticks]);
  return { image: Buffer.from(data.png, "base64"), pose: data.pose, projection: data.projection };
}

async function pixels(image, region) {
  return sharp(image).extract(region).flatten({ background: "#201e23" }).removeAlpha().raw().toBuffer();
}

function difference(a, b) {
  assert.equal(a.length, b.length);
  let absolute = 0, changed = 0;
  for (let i = 0; i < a.length; i += 3) {
    const delta = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    absolute += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    if (delta >= 16) changed++;
  }
  return { meanAbsoluteRgb: rounded(absolute / a.length), changedPixels16: changed,
    changedFraction16: rounded(changed / (a.length / 3)) };
}

function label(text, width, height = 34) {
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#242229"/><text x="${width / 2}" y="23" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-size="16">${escaped}</text></svg>`);
}

async function sheet(file, items, columns, cellWidth, cellHeight) {
  const layers = [];
  for (const [i, item] of items.entries()) {
    const x = i % columns * cellWidth, y = Math.floor(i / columns) * cellHeight;
    layers.push({ input: await sharp(item.image).resize(cellWidth, cellHeight - 34, { fit: "contain", background: "#201e23" }).flatten({ background: "#201e23" }).png().toBuffer(), left: x, top: y });
    layers.push({ input: label(item.label, cellWidth), left: x, top: y + cellHeight - 34 });
  }
  await sharp({ create: { width: columns * cellWidth, height: Math.ceil(items.length / columns) * cellHeight, channels: 3, background: "#201e23" } }).composite(layers).png().toFile(file);
}

async function runFfmpeg(args) {
  await new Promise((resolve, reject) => {
    const process = spawn("ffmpeg", args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let error = "";
    process.stderr.on("data", chunk => error = (error + chunk).slice(-2000));
    process.once("error", reject);
    process.once("close", code => code === 0 ? resolve() : reject(new Error(error)));
  });
}

function movieEncoder(file) {
  const args = ["-y", "-probesize", "32", "-analyzeduration", "0", "-thread_queue_size", "64",
    "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", "60", "-i", "pipe:3",
    "-probesize", "32", "-analyzeduration", "0", "-thread_queue_size", "64",
    "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", "60", "-i", "pipe:4",
    "-filter_complex", "[0:v][1:v]hstack=inputs=2[v]", "-map", "[v]", "-frames:v", "480",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file];
  const child = spawn("ffmpeg", args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", bytes => stderr = (stderr + bytes).slice(-4000));
  const complete = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", code => code === 0 ? resolve() : reject(new Error(stderr)));
  });
  complete.catch(() => {});
  return {
    async write(left, right) {
      await Promise.all([left, right].map((bytes, index) => new Promise((resolve, reject) => {
        child.stdio[index + 3].write(bytes, error => error ? reject(error) : resolve());
      })));
    },
    async finish() { child.stdio[3].end(); child.stdio[4].end(); await complete; },
    stop() { child.kill(); },
  };
}

async function inspectMovie(file) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0",
      "-show_entries", "stream=width,height,r_frame_rate,nb_read_frames,duration", "-of", "json", file],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", data => stdout += data);
    child.stderr.on("data", data => stderr += data);
    child.once("error", reject);
    child.once("close", code => code === 0 ? resolve(JSON.parse(stdout).streams[0]) : reject(new Error(stderr)));
  });
}

async function main() {
  const started = performance.now(), fingerprints = {};
  await fs.mkdir(output, { recursive: true });
  if (process.argv.includes("--encoder-check")) {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "ember-encoder-check-"));
    const file = path.join(folder, "encoder-check.mp4");
    const jpeg = await sharp({ create: { width: 640, height: 720, channels: 3, background: "#201e23" } }).jpeg({ quality: 93 }).toBuffer();
    const encoder = movieEncoder(file);
    try {
      for (let frame = 0; frame < 480; frame++) await encoder.write(jpeg, jpeg);
      await encoder.finish();
      const probe = await inspectMovie(file);
      assert.equal(Number(probe.nb_read_frames), 480);
      console.log(JSON.stringify({ encoderCheck: probe, elapsedWallMs: rounded(performance.now() - started) }));
    } catch (error) { encoder.stop(); throw error; }
    return;
  }
  snapshots.before = await freezeInputs("before");
  snapshots.after = await freezeInputs("after");
  const browser = await chromium.launch({ headless: true, args: ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  const result = {
    generatedAtUtc: new Date().toISOString(), source: origin,
    replayScriptSha256: sha(await fs.readFile(__filename)),
    protocol: { viewport: { width: frameWidth, height: frameHeight }, rendererHz: 60,
      staticPhysics: "Held tests freeze breathing time, hair lag and pendant dynamics through explicit source instrumentation.",
      baseline: "Baseline requests use saved source modules and saved model textures. Both use the installed Cubism Core and PIXI.",
      rgbThreshold: 16, coarseYawStepDegrees: 2, fineYawStepDegrees: .2 },
    limitations: ["Pixel differences quantify image continuity and provide visual review frames. They do not certify anatomy or artistic quality.",
      "Offline SwiftShader render speed does not measure live OBS or webcam latency.",
      "Video frames advance simulation time at 60 Hz. Encoding is offline."], variants: {}, fingerprints,
  };
  try {
    if (process.argv.includes("--marked")) {
      const marked = { generatedAtUtc: result.generatedAtUtc, fingerprints, variants: {},
        protocol: "Two frozen versions. Six exact input poses. Reference row above updated row. Physics frozen for repeatability.",
        gameplay: { viewport: { width: 256, height: 294 }, image: "turn-marked-gameplay.png", nativePixels: true },
        closeup: { viewport: { width: 800, height: 920 }, crop: { left: 120, top: 0, width: 560, height: 740 }, image: "turn-marked-closeup.png" },
      };
      const gameplay = [], closeup = [];
      for (const variant of ["before", "after"]) {
        const caption = variant === "before" ? "reference" : "updated";
        const entry = await makePage(browser, variant, { width: 800, height: 920 }, fingerprints);
        const probes = [];
        for (const [name, pose] of markedInputs) {
          const frame = await render(entry.page, pose);
          closeup.push({ image: await sharp(frame.image).extract(marked.closeup.crop).png().toBuffer(), label: `${caption} ${name}` });
          probes.push({ name, input: pose, displayedPose: frame.pose, projection: frame.projection });
        }
        await entry.page.setViewportSize({ width: 256, height: 294 });
        await entry.page.evaluate(() => window.__replay.resize());
        const size = await entry.page.evaluate(() => window.__replay.frame());
        assert.deepEqual(size, { width: 256, height: 294 });
        for (const [name, pose] of markedInputs) {
          const frame = await render(entry.page, pose);
          gameplay.push({ image: frame.image, label: `${caption} ${name}` });
        }
        const gl = await entry.page.evaluate(() => {
          const data = window.__replay.inspect();
          return { error: data.glError, programs: data.shaders.map(shader => ({ action: shader.action, status: shader.status, log: shader.log })) };
        });
        marked.variants[variant] = { probes, gl, pageErrors: entry.errors, logs: entry.logs, verifiedLiveFiles: entry.verifiedLiveFiles };
        assert.equal(entry.errors.length, 0);
        assert.ok(gl.programs.every(program => program.status));
        assert.equal(gl.error, 0);
        await entry.page.close();
      }
      await sheet(path.join(output, marked.gameplay.image), gameplay, 6, 256, 328);
      await sheet(path.join(output, marked.closeup.image), closeup, 6, 400, 563);
      await fs.writeFile(path.join(output, "turn-marked-results.json"), JSON.stringify(marked, null, 2) + "\n");
      console.log("benchmarks/turn-marked-gameplay.png and turn-marked-closeup.png");
      return;
    }
    if (process.argv.includes("--diagnose")) {
      const entry = await makePage(browser, "after", { width: 800, height: 920 }, fingerprints);
      const normal = await render(entry.page, { ParamAngleX: 32 });
      const inspect = await entry.page.evaluate(() => window.__replay.inspect());
      const items = [{ image: normal.image, label: "normal filter" }];
      const attempts = [];
      for (const mode of ["plain", "none", "all-renderable"]) {
        try {
          const data = await entry.page.evaluate(mode => window.__replay.diagnose(mode), mode);
          items.push({ image: Buffer.from(data, "base64"), label: mode });
          attempts.push({ mode, rendered: true });
        } catch (error) { attempts.push({ mode, rendered: false, error: error.message }); }
      }
      await sheet(path.join(output, "turn-filter-diagnosis.png"), items, 4, 400, 494);
      await fs.writeFile(path.join(output, "turn-filter-diagnosis.json"), JSON.stringify({ fingerprints, attempts, errors: entry.errors, logs: entry.logs, inspection: inspect }, null, 2) + "\n");
      console.log("benchmarks/turn-filter-diagnosis.json");
      return;
    }
    if (process.argv.includes("--inspect-32")) {
      const entry = await makePage(browser, "after", { width: 800, height: 920 }, fingerprints);
      const items = [];
      const samples = [
        ...[-32, 32].flatMap(angle => [["closed", 0, 0], ["oo", -.9, .5], ["ee", .9, .5]].map(([name, form, open]) =>
          [`updated ${angle} degrees ${name}`, { ParamAngleX: angle, ParamMouthOpenY: open, ParamMouthForm: form }])),
        ["updated left down roll", { ParamAngleX: -65, ParamAngleY: -28, ParamAngleZ: -22 }],
        ["updated right up roll", { ParamAngleX: 65, ParamAngleY: 28, ParamAngleZ: 22 }],
        ["updated independent swivel", { ParamAngleX: -45, ParamBodyAngleX: 8, ParamBodyAngleZ: 5, ParamShoulderLeft: .75, ParamShoulderRight: -.4 }],
      ];
      const probes = [];
      for (const [name, pose] of samples) {
        const frame = await render(entry.page, pose);
        const crop = await sharp(frame.image).extract({ left: 200, top: 20, width: 400, height: 650 }).png().toBuffer();
        const visible = await sharp(crop).ensureAlpha().stats();
        assert.ok(visible.channels[3].max > 0, "The render must contain visible pixels.");
        assert.ok(visible.channels.slice(0, 3).some(channel => channel.stdev > 4), "The render must contain textured artwork.");
        const head = await sharp(frame.image).extract({ left: 120, top: 0, width: 560, height: 300 }).ensureAlpha().stats();
        if (head.channels[3].sum <= 5000 * 255) {
          await fs.writeFile(path.join(output, "turn-render-failure.png"), frame.image);
          throw new Error(name + ": the head is absent from the upper canvas. See benchmarks/turn-render-failure.png.");
        }
        probes.push({ name, input: pose, projection: frame.projection });
        items.push({ image: crop, label: name });
      }
      assert.equal(entry.errors.length, 0);
      const gl = await entry.page.evaluate(() => {
        const data = window.__replay.inspect();
        return { error: data.glError, programs: data.shaders.map(shader => ({ action: shader.action, status: shader.status, log: shader.log })) };
      });
      await sheet(path.join(output, "turn-32-latest.png"), items, 3, 400, 684);
      await fs.writeFile(path.join(output, "turn-inspect-results.json"), JSON.stringify({ generatedAtUtc: result.generatedAtUtc, fingerprints, probes, pageErrors: entry.errors, logs: entry.logs, gl, image: "turn-32-latest.png" }, null, 2) + "\n");
      assert.ok(gl.programs.every(program => program.status), "Every WebGL shader must compile and link.");
      assert.equal(gl.error, 0, "Rendering must leave no WebGL error.");
      console.log("benchmarks/turn-32-latest.png");
      return;
    }
    const pages = {};
    for (const variant of ["before", "after"]) pages[variant] = await makePage(browser, variant, { width: frameWidth, height: frameHeight }, fingerprints);
    const roi = { left: 480, top: 15, width: 320, height: 350 };
    const pairItems = [], poseItems = [], closeups = [];
    for (const variant of ["before", "after"]) {
      const page = pages[variant].page;
      const values = { pairs: [], sweep: [], fineSweep: [] };
      const repeatA = await render(page, {});
      const repeatB = await render(page, {});
      values.sameInputRepeat = difference(await pixels(repeatA.image, roi), await pixels(repeatB.image, roi));
      assert.equal(values.sameInputRepeat.changedPixels16, 0, "Frozen repeated input must produce stable pixels.");
      for (const angle of [-73.5, -38.5, 38.5, 73.5]) {
        const a = await render(page, { ParamAngleX: angle - .1 });
        const b = await render(page, { ParamAngleX: angle + .1 });
        values.pairs.push({ from: angle - .1, to: angle + .1, ...difference(await pixels(a.image, roi), await pixels(b.image, roi)) });
        for (const [yaw, image] of [[angle - .1, a.image], [angle + .1, b.image]]) pairItems.push({ image: await sharp(image).extract(roi).png().toBuffer(), label: `${variant} ${yaw.toFixed(1)} degrees` });
      }
      let previous;
      for (let yaw = -90; !quick && yaw <= 90; yaw += 2) {
        const item = await render(page, { ParamAngleX: yaw });
        const raw = await pixels(item.image, roi);
        if (previous) values.sweep.push({ from: yaw - 2, to: yaw, ...difference(previous, raw) });
        previous = raw;
      }
      const peaks = [...values.sweep].sort((a, b) => b.meanAbsoluteRgb - a.meanAbsoluteRgb).slice(0, 8);
      const centers = [...new Set(peaks.map(p => p.from + 1))];
      for (const center of centers) {
        let last;
        for (let index = 0; index <= 10; index++) {
          const yaw = rounded(center - 1 + index * .2);
          const raw = await pixels((await render(page, { ParamAngleX: yaw })).image, roi);
          if (last) values.fineSweep.push({ from: rounded(yaw - .2), to: yaw, ...difference(last, raw) });
          last = raw;
        }
      }
      values.peakCoarse = [...values.sweep].sort((a, b) => b.meanAbsoluteRgb - a.meanAbsoluteRgb)[0];
      values.peakFine = [...values.fineSweep].sort((a, b) => b.meanAbsoluteRgb - a.meanAbsoluteRgb)[0];
      if (!quick) assert.ok(values.peakCoarse.meanAbsoluteRgb > .1, "Sweep must change rendered image content.");
      await page.setViewportSize({ width: 800, height: 920 });
      await page.evaluate(() => window.__replay.resize());
      for (const yaw of [38.4, 38.6]) {
        const frame = await render(page, { ParamAngleX: yaw });
        closeups.push({ image: await sharp(frame.image).extract({ left: 200, top: 20, width: 400, height: 540 }).png().toBuffer(), label: `${variant} ${yaw} degrees` });
      }
      const probes = [
        ["front oo", { ParamMouthOpenY: .5, ParamMouthForm: -.9 }],
        ["front ee", { ParamMouthOpenY: .5, ParamMouthForm: .9 }],
        ["left quarter oo", { ParamAngleX: -45, ParamMouthOpenY: .5, ParamMouthForm: -.9 }],
        ["right quarter ee", { ParamAngleX: 45, ParamMouthOpenY: .5, ParamMouthForm: .9 }],
        ["left profile oo", { ParamAngleX: -90, ParamMouthOpenY: .5, ParamMouthForm: -.9 }],
        ["right profile ee", { ParamAngleX: 90, ParamMouthOpenY: .5, ParamMouthForm: .9 }],
        ...[25, 32, 38, 42].flatMap(angle => [
          [`turn ${angle} closed`, { ParamAngleX: angle }],
          [`turn ${angle} oo`, { ParamAngleX: angle, ParamMouthOpenY: .5, ParamMouthForm: -.9 }],
          [`turn ${angle} ee`, { ParamAngleX: angle, ParamMouthOpenY: .5, ParamMouthForm: .9 }],
        ]),
        ["left down roll", { ParamAngleX: -65, ParamAngleY: -28, ParamAngleZ: -22 }],
        ["left up roll", { ParamAngleX: -65, ParamAngleY: 28, ParamAngleZ: 22 }],
        ["right down roll", { ParamAngleX: 65, ParamAngleY: -28, ParamAngleZ: -22 }],
        ["right up roll", { ParamAngleX: 65, ParamAngleY: 28, ParamAngleZ: 22 }],
        ["independent swivel", { ParamAngleX: -45, ParamBodyAngleX: 8, ParamBodyAngleZ: 5, ParamShoulderLeft: .75, ParamShoulderRight: -.4 }],
      ];
      values.probes = [];
      for (const [name, pose] of probes) {
        const frame = await render(page, pose);
        values.probes.push({ name, input: pose, projection: frame.projection });
        poseItems.push({ image: await sharp(frame.image).extract({ left: 200, top: 20, width: 400, height: 540 }).png().toBuffer(), label: `${variant} ${name}` });
      }
      result.variants[variant] = values;
      console.log(variant + " static replay complete");
    }
    await sheet(path.join(output, "turn-held-pairs.png"), pairItems, 4, 320, 384);
    await sheet(path.join(output, "turn-pose-review.png"), poseItems, 6, 300, 402);
    await sheet(path.join(output, "turn-closeup-pair.png"), closeups, 4, 400, 574);
    result.comparison = {
      peakCoarseRatio: quick ? null : rounded(result.variants.after.peakCoarse.meanAbsoluteRgb / result.variants.before.peakCoarse.meanAbsoluteRgb),
      peakFineRatio: quick ? null : rounded(result.variants.after.peakFine.meanAbsoluteRgb / result.variants.before.peakFine.meanAbsoluteRgb),
      heldPairMeanRgbBefore: result.variants.before.pairs.map(p => p.meanAbsoluteRgb),
      heldPairMeanRgbAfter: result.variants.after.pairs.map(p => p.meanAbsoluteRgb),
    };
    result.elapsedWallMs = rounded(performance.now() - started);
    result.videoStatus = "Pending";
    for (const [variant, entry] of Object.entries(pages)) {
      result.variants[variant].pageErrors = [...entry.errors];
      assert.equal(entry.errors.length, 0, variant + " must render without page errors");
    }
    await fs.writeFile(path.join(output, "turn-replay-results.json"), JSON.stringify(result, null, 2) + "\n");
    console.log("static review sheets ready");
    if (quick || process.argv.includes("--stills")) return;
    result.video = { fps: 60, frames: 480, width: 1280, height: 720,
      sourceViewport: "640x720 per variant. The avatar keeps the same height-limited scale as 1280x720. A 40-pixel label row precedes the retained 640x680 pixels.",
      capture: "JPEG quality 0.93, streamed directly to FFmpeg. Numerical comparisons use lossless PNG.",
      file: "turn-before-after.mp4" };
    result.video.avatarScale = {};
    for (const [variant, entry] of Object.entries(pages)) {
      await entry.page.setViewportSize({ width: 640, height: frameHeight });
      await entry.page.evaluate(() => window.__replay.resize());
      const scale = await entry.page.evaluate(() => window.__replay.scale());
      assert.ok(Math.abs(scale.x - entry.initialScale.x) < 1e-9 && Math.abs(scale.y - entry.initialScale.y) < 1e-9,
        "Movie panel cropping must preserve the full output's avatar scale.");
      result.video.avatarScale[variant] = { fullOutput: entry.initialScale, moviePanel: scale };
      await render(entry.page, {}, true);
    }
    const movieStarted = performance.now();
    const encoder = movieEncoder(path.join(output, result.video.file));
    const hashes = [], clocks = { before: [], after: [] };
    try {
    for (let frame = 0; frame < result.video.frames; frame++) {
      const t = frame / 60;
      const yaw = t < 3 ? 90 * Math.sin(t * Math.PI * 2 / 3) : 65 * Math.sin((t - 3) * Math.PI * 2 / 3);
      const pitch = t < 3 ? 0 : 24 * Math.sin((t - 3) * Math.PI * 2 / 1.5);
      const pose = t >= 6 ? {} : { ParamAngleX: yaw, ParamAngleY: pitch, ParamAngleZ: t < 3 ? 0 : 15 * Math.sin(t * 2),
        ParamBodyAngleX: t < 3 ? 0 : 5 * Math.sin((t - 3) * 2), ParamBodyAngleZ: t < 3 ? 0 : 4 * Math.sin(t * 2),
        ParamShoulderLeft: t < 3 ? 0 : .5 * Math.sin(t * 3), ParamShoulderRight: t < 3 ? 0 : -.4 * Math.sin(t * 3),
        ParamMouthOpenY: t < 3 ? 0 : .52 * Math.max(0, Math.sin(t * 12)), ParamMouthForm: Math.sin(t * 7),
        ParamEyeLOpen: t > 4.7 && t < 4.85 ? 0 : 1, ParamEyeROpen: t > 5.4 && t < 5.55 ? 0 : 1 };
      const pair = [];
      for (const variant of ["before", "after"]) {
        const caption = `${variant === "before" ? "reference" : "updated"} | ${String(frame + 1).padStart(3, "0")}/480 | head ${(pose.ParamAngleX || 0).toFixed(1)} degrees`;
        const item = await pages[variant].page.evaluate(args => window.__replay.render(...args), [pose, false, 1, "jpeg", caption]);
        pair.push(Buffer.from(item.jpeg, "base64"));
        const previous = clocks[variant].at(-1);
        if (previous !== undefined) assert.ok(Math.abs(item.simulatedAtMs - previous - step) < .001, "Each frame must advance one simulation step.");
        clocks[variant].push(item.simulatedAtMs);
      }
      hashes.push(crypto.createHash("sha256").update(pair[0]).update(pair[1]).digest("hex"));
      await encoder.write(pair[0], pair[1]);
      if (frame % 90 === 0) console.log("motion frame " + frame);
    }
    await encoder.finish();
    } catch (error) { encoder.stop(); throw error; }
    result.video.generatedFramePairs = hashes.length;
    result.video.missingFramePairs = 480 - hashes.length;
    result.video.distinctFramePairs = new Set(hashes).size;
    result.video.frameSequenceSha256 = sha(hashes.join("\n"));
    result.video.simulation = Object.fromEntries(Object.entries(clocks).map(([variant, times]) => [variant,
      { frames: times.length, firstMs: rounded(times[0]), lastMs: rounded(times.at(-1)), stepMs: rounded(step) }]));
    assert.equal(hashes.length, 480);
    assert.equal(new Set(hashes).size, 480, "Every annotated frame pair must be distinct.");
    const probe = await inspectMovie(path.join(output, result.video.file));
    assert.equal(Number(probe.nb_read_frames), 480);
    assert.equal(probe.r_frame_rate, "60/1");
    assert.equal(probe.width, 1280);
    assert.equal(probe.height, 720);
    result.video.ffprobe = probe;
    await runFfmpeg(["-y", "-i", path.join(output, result.video.file), "-vf",
      "select=eq(n\\,30)+eq(n\\,90)+eq(n\\,150)+eq(n\\,210)+eq(n\\,330)+eq(n\\,450),scale=640:360,tile=2x3",
      "-frames:v", "1", path.join(output, "turn-movie-review.png")]);
    result.video.elapsedWallMs = rounded(performance.now() - movieStarted);
    result.videoStatus = "Encoded";
    for (const [variant, entry] of Object.entries(pages)) {
      result.variants[variant].pageErrors = entry.errors;
      result.variants[variant].verifiedLiveFiles = entry.verifiedLiveFiles;
      result.variants[variant].webgl = await entry.page.evaluate(() => {
        const data = window.__replay.inspect();
        return { error: data.glError, programs: data.shaders.map(shader => ({ action: shader.action, status: shader.status, log: shader.log })) };
      });
      assert.equal(result.variants[variant].webgl.error, 0);
      assert.ok(result.variants[variant].webgl.programs.every(program => program.status));
      assert.equal(entry.errors.length, 0, variant + " must render without page errors");
    }
    result.elapsedWallMs = rounded(performance.now() - started);
    await fs.writeFile(path.join(output, "turn-replay-results.json"), JSON.stringify(result, null, 2) + "\n");
    console.log(JSON.stringify({ results: "benchmarks/turn-replay-results.json", beforePeak: result.variants.before.peakFine, afterPeak: result.variants.after.peakFine, elapsedWallMs: result.elapsedWallMs }, null, 2));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
