// Compare the head and body overlap at fixed, camera-free poses.
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const replaySource = readFileSync(join(__dirname, "turn-replay.cjs"), "utf8");
let helpers = replaySource.slice(0, replaySource.indexOf("async function main() {"));
const profileHook = '  if (file === "profiles.mjs") {';
const renderHook = "  if (head) paintFeatures(part, frame, project);";
const visibilityHook = "  layer.visible = opacity > .001;";
const auditCode = `
  if (Math.abs(view.angle) === 45) {
    const anchors = view.angle < 0
      ? [[590, 560], [630, 560], [668, 560], [590, 580], [630, 580], [668, 580]]
      : [[668, 560], [708, 560], [748, 560], [668, 580], [708, 580], [748, 580]];
    window.__seamAudit ||= {};
    window.__seamAudit[view.id] ||= {};
    window.__seamAudit[view.id][head ? "head" : "body"] =
      anchors.map(([x, y]) => {
        const offset = turnOffset(false, view.angle, 0, x, y);
        return { source: [x, y], front: [x + offset[0], y + offset[1]], point: [...project(x, y)] };
      });
    if (head) {
      window.__seamAudit[view.id].features = {
        eyes: view.eyes.map(([x1, y1, x2, y2]) => [...project((x1 + x2) / 2, (y1 + y2) / 2)]),
        mouth: [...project((view.mouth[0] + view.mouth[2]) / 2, (view.mouth[1] + view.mouth[3]) / 2)],
      };
    }
  }
`;

if (!helpers.includes(profileHook) || !helpers.includes("    diagnose(mode) {")) {
  throw new Error("The renderer replay hooks have changed.");
}
helpers = helpers.replace(profileHook, profileHook + `
    assert.ok(source.includes(${JSON.stringify(visibilityHook)}), "Profile visibility hook changed.");
    assert.ok(source.includes(${JSON.stringify(renderHook)}), "Profile measurement hook changed.");
    source = source.replace(${JSON.stringify(visibilityHook)},
      '  layer.visible = opacity > .001 || (window.__seamAuditEnabled && Math.abs(view.angle) === 45);');
    source = source.replace(${JSON.stringify(renderHook)}, ${JSON.stringify(auditCode + renderHook)});
`);
helpers = helpers.replace('  if (file === "deform.mjs") {', `
  if (file === "deform.mjs") {
    const auditMarker = "    submit();\\n  }\\n\\n  return { render };";
    if (!source.includes(auditMarker)) throw new Error("The native head audit hook changed.");
    source = source.replace(auditMarker, \`    const neckPart = parts.find(part => part.neck);
    const neckIndex = parts.indexOf(neckPart);
    window.__nativeNeckMesh = {
      rest: Array.from(neckPart.rest),
      positions: Array.from(neckPart.positions),
      indices: Array.from(core.getModel().drawables.indices[neckIndex]),
    };
    window.__nativeFeatureAudit = Object.fromEntries(parts.filter(part =>
      /^(Sclera_[LR]|Iris_[LR]|Pupil_[LR]|Neutral_Lips|Face_Skin_and_Beard|Neck_and_Chest_Underpaint)$/.test(part.name)
    ).map(part => [part.name, Array.from(part.positions)]));
    submit();
  }

  return { render };\`);
`);
helpers = helpers.replace(
  "      target = { ...neutralPose, ...input };",
  "      window.__seamAudit = {}; window.__seamAuditEnabled = window.__enableAudit !== false;\n      target = { ...neutralPose, ...input };",
);
helpers = helpers.replace("    diagnose(mode) {", `
    seamAudit() {
      const matrix = profiles?.headLayer.worldTransform;
      if (!matrix) return {};
      const convert = ([x, y]) => [
        matrix.a * x + matrix.c * y + matrix.tx,
        matrix.b * x + matrix.d * y + matrix.ty,
      ];
      return Object.fromEntries(Object.entries(window.__seamAudit || {}).map(([id, layers]) => [
        id, {
          head: layers.head?.map(anchor => ({ source: anchor.source, front: anchor.front, point: convert(anchor.point) })),
          body: layers.body?.map(anchor => ({ source: anchor.source, front: anchor.front, point: convert(anchor.point) })),
          features: layers.features && {
            eyes: layers.features.eyes.map(convert),
            mouth: convert(layers.features.mouth),
          },
        },
      ]));
    },
    nativeFeatureAudit() {
      const matrix = profiles?.headLayer.worldTransform;
      if (!matrix) return {};
      const convert = ([x, y]) => [
        matrix.a * (668 + x * 1336) + matrix.c * (768 - y * 1336) + matrix.tx,
        matrix.b * (668 + x * 1336) + matrix.d * (768 - y * 1336) + matrix.ty,
      ];
      return Object.fromEntries(Object.entries(window.__nativeFeatureAudit || {}).map(([name, coordinates]) => {
        const x = coordinates.filter((_, i) => i % 2 === 0);
        const y = coordinates.filter((_, i) => i % 2 === 1);
        return [name, convert([(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2])];
      }));
    },
    nativeNeckAudit() {
      const mesh = window.__nativeNeckMesh;
      const matrix = profiles?.headLayer.worldTransform;
      if (!mesh || !matrix) return {};
      function sample([artX, artY]) {
        const x = (artX - 668) / 1336, y = (768 - artY) / 1336;
        for (let i = 0; i < mesh.indices.length; i += 3) {
          const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => index * 2);
          const ax = mesh.rest[a], ay = mesh.rest[a + 1];
          const bx = mesh.rest[b], by = mesh.rest[b + 1];
          const cx = mesh.rest[c], cy = mesh.rest[c + 1];
          const denominator = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
          if (Math.abs(denominator) < 1e-10) continue;
          const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / denominator;
          const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / denominator;
          const w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const px = u * mesh.positions[a] + v * mesh.positions[b] + w * mesh.positions[c];
          const py = u * mesh.positions[a + 1] + v * mesh.positions[b + 1] + w * mesh.positions[c + 1];
          const art = [668 + px * 1336, 768 - py * 1336];
          return [matrix.a * art[0] + matrix.c * art[1] + matrix.tx,
            matrix.b * art[0] + matrix.d * art[1] + matrix.ty];
        }
        return null;
      }
      return Object.fromEntries(Object.entries(window.__seamAudit || {}).map(([id, layers]) => [
        id, (layers.head || []).map(anchor => ({ source: anchor.source, front: anchor.front, point: sample(anchor.front) })),
      ]));
    },
    diagnose(mode) {`);

const main = `
async function main() {
  const baselineFolder = process.env.EMBER_BASELINE_FOLDER;
  const outputFolder = process.env.EMBER_SEAM_OUTPUT;
  if (!baselineFolder || !outputFolder) throw new Error("Set EMBER_BASELINE_FOLDER and EMBER_SEAM_OUTPUT.");
  await fs.mkdir(outputFolder, { recursive: false });
  const base = await freezeInputs("before");
  const profileFile = base.get("/profiles.mjs");
  const original = profileFile.body.toString("utf8");
  const neckWeight = "neck: .26 * smooth(pivotY - 30, pivotY + 108, y) * (1 - smooth(76, 151, Math.abs(x - pivotX)))";
  assert.ok(original.includes(neckWeight), "The profile neck weight changed.");
  const neckVariants = [
    { id: "baseline", cap: .26, falloff: [-30, 108], width: [76, 151] },
    { id: "cap-050", cap: .50, falloff: [-30, 108], width: [76, 151] },
    { id: "cap-075", cap: .75, falloff: [-30, 108], width: [76, 151] },
    { id: "wide-050", cap: .50, falloff: [-50, 145], width: [76, 151] },
  ];
  const faceVariants = [
    { id: "baseline", cap: .26, falloff: [-30, 108], width: [76, 151] },
    { id: "face-wide", cap: .26, falloff: [-30, 108], width: [76, 151], faceFade: [.30, .70] },
    { id: "face-narrow", cap: .26, falloff: [-30, 108], width: [76, 151], faceFade: [.42, .58] },
  ];
  const adjustedVariants = [
    { id: "baseline", cap: .26, falloff: [-30, 108], width: [76, 151] },
    { id: "neck-early", cap: .50, falloff: [-120, 30], width: [76, 151] },
    { id: "neck-early-075", cap: .75, falloff: [-120, 30], width: [76, 151] },
    { id: "neck-register", cap: .26, falloff: [-30, 108], width: [76, 151], registration: .75 },
  ];
  const alignedVariants = [
    { id: "baseline", cap: .26, falloff: [-30, 108], width: [76, 151] },
    { id: "registered-only", cap: .26, falloff: [-30, 108], width: [76, 151], registration: .75, registrationFade: true },
    { id: "neck-only", cap: .50, falloff: [-120, 30], width: [76, 151], registration: .75, registrationFade: true },
    { id: "face-and-neck", cap: .50, falloff: [-120, 30], width: [76, 151], registration: .75, registrationFade: true, featureAlignment: true },
  ];
  const underpaintVariants = [
    { id: "baseline", cap: .26, falloff: [-30, 108], width: [76, 151] },
    { id: "underpaint-050", cap: .26, falloff: [-30, 108], width: [76, 151], frontPull: .50 },
    { id: "underpaint-100", cap: .26, falloff: [-30, 108], width: [76, 151], frontPull: 1 },
  ];
  let variants = process.env.EMBER_SEAM_GROUP === "face" ? faceVariants :
    process.env.EMBER_SEAM_GROUP === "landmarks" ? neckVariants.slice(0, 1) :
    process.env.EMBER_SEAM_GROUP === "adjusted" ? adjustedVariants :
    process.env.EMBER_SEAM_GROUP === "aligned" ? alignedVariants :
    process.env.EMBER_SEAM_GROUP === "underpaint" ? underpaintVariants : neckVariants;
  if (process.env.EMBER_SEAM_ONLY) {
    variants = variants.filter(variant => variant.id === process.env.EMBER_SEAM_ONLY);
    if (!variants.length) throw new Error("The selected seam variant does not exist.");
  }
  const poses = [{ name: "neutral", pose: {} }];
  for (const sign of [-1, 1]) {
    for (const magnitude of [15, 30, 32, 33, 34, 35, 36, 38, 45, 90]) {
      const yaw = sign * magnitude;
      poses.push({ name: "yaw-" + yaw, pose: { ParamAngleX: yaw, ParamBodyAngleX: yaw * .3 / 9 } });
    }
    poses.push({ name: "tilt-" + sign, pose: {
      ParamAngleX: sign * 33, ParamAngleY: sign * 15, ParamAngleZ: sign * 15,
      ParamBodyAngleX: sign * 1.1, ParamBodyAngleY: sign * 1.5, ParamBodyAngleZ: sign * 1.5,
      ParamEyeLOpen: 0, ParamEyeROpen: 0,
    } });
    poses.push({ name: "speaking-" + sign, pose: {
      ParamAngleX: sign * 33, ParamBodyAngleX: sign * 1.1,
      ParamMouthOpenY: .55, ParamMouthForm: -.4,
    } });
  }
  const browser = await chromium.launch({ headless: true, args: ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  const report = {
    scope: "Camera-off PIXI/Cubism renders. Inputs are requested model angles, not measured user angles.",
    measurement: {
      seam: "Distance in 1280x720 output pixels between the quarter head and quarter body mesh at six shared painted overlap points.",
      nativeSeam: "Distance between the same quarter head points and interpolated points on the front neck underpaint mesh.",
    },
    limitations: [
      "The quarter body may be hidden. Its position does not establish the visible front-neck position.",
      "The points are shared painted overlap locations, not labelled anatomy or direct measurements of a person's pose.",
      "The quarter head is rendered for measurements even when it is hidden. Its distance then does not describe a visible defect.",
      "Screen-space pixel distance and image differences do not by themselves establish visual quality.",
    ],
    source: { baselineFolder, profilesSha256: sha(profileFile.body), deformSha256: sha(base.get("/deform.mjs").body) },
    auditControls: { comparedPoses: [], method: "Baseline render hashes match with hidden quarter measurement enabled and disabled." },
    variants: {},
  };
  try {
    for (const variant of variants) {
      const replacement = "neck: " + variant.cap + " * smooth(pivotY " +
        (variant.falloff[0] < 0 ? "- " + -variant.falloff[0] : "+ " + variant.falloff[0]) +
        ", pivotY + " + variant.falloff[1] + ", y) * (1 - smooth(" +
        variant.width[0] + ", " + variant.width[1] + ", Math.abs(x - pivotX)))";
      const files = new Map(base);
      let profile = original.replace(neckWeight, replacement);
      if (variant.registration) {
        const near = "    const near = turnOffset(head, view.angle, quarter ? 0 : direction * 45, x, y);";
        const anchor = "      near, far,";
        const projection = "    y += near * weight.near[1] + far * weight.far[1];";
        assert.ok(profile.includes(near) && profile.includes(anchor) && profile.includes(projection));
        profile = profile.replace(near, near +
          "\\n    const bodyNear = head && quarter ? turnOffset(false, view.angle, 0, x, y) : [0, 0];");
        profile = profile.replace(anchor, anchor +
          "\\n      bodyNear, neckRegistration: smooth(559, 604, y) * (1 - smooth(639, 680, y)) * (1 - smooth(90, 180, Math.abs(x - pivotX))),");
        profile = profile.replace(projection, projection +
          "\\n    if (head && quarter && weight.neckRegistration) {" +
          "\\n      const share = " + variant.registration + " * near * weight.neckRegistration" +
          (variant.registrationFade ? " * (1 - smooth(.55, .75, shape.quarter))" : "") + ";" +
          "\\n      x += share * (weight.bodyNear[0] - weight.near[0]);" +
          "\\n      y += share * (weight.bodyNear[1] - weight.near[1]);" +
          "\\n    }");
      }
      if (variant.featureAlignment) {
        const anchor = "      upper: clamp((pivotY + 28 - y) / 260, 0, 1),";
        const projection = "    y += near * weight.near[1] + far * weight.far[1];";
        assert.ok(profile.includes(anchor) && profile.includes(projection));
        profile = profile.replace(anchor, anchor +
          "\\n      alignmentEyes: view.eyes.map(([x1, y1, x2, y2]) => feature(x, y, (x1 + x2) / 2, (y1 + y2) / 2, 55, 45))," +
          "\\n      alignmentMouth: feature(x, y, mouthX, mouthY, 90, 60),");
        profile = profile.replace(projection, projection +
          "\\n    if (head && quarter && weight.alignmentEyes) {" +
          "\\n      const eyeOffsets = viewSide < 0 ? [40, 32] : [-17, 10];" +
          "\\n      const eyeShift = weight.alignmentEyes.reduce((sum, value, i) => sum + value * eyeOffsets[i], 0);" +
          "\\n      const mouthShift = weight.alignmentMouth * (viewSide < 0 ? 50 : -30);" +
          "\\n      const align = near * (1 - smooth(.75, .93, shape.quarter));" +
          "\\n      x += align * (eyeShift + mouthShift);" +
          "\\n      y += align * (weight.alignmentEyes.reduce((sum, value) => sum + value, 0) * (viewSide < 0 ? -7 : 6) + weight.alignmentMouth * 9);" +
          "\\n    }");
      }
      files.set("/profiles.mjs", { ...profileFile, body: Buffer.from(profile) });
      await fs.writeFile(path.join(outputFolder, variant.id + "-profiles.mjs"), profile);
      if (variant.frontPull) {
        const deformFile = base.get("/deform.mjs");
        const deform = deformFile.body.toString("utf8");
        const marker = "const frontWeight = collarWeight * edge * front.head;";
        assert.ok(deform.includes(marker), "The front neck coupling changed.");
        const replacement = "const frontWeight = collarWeight * edge * front.head * " +
          "(1 - (part.neck ? " + variant.frontPull + " * smoothstep(.02, .50, sideWeight) : 0));";
        files.set("/deform.mjs", { ...deformFile, body: Buffer.from(deform.replace(marker, replacement)) });
      }
      if (variant.faceFade) {
        const shaderFile = base.get("/turn-surface.mjs");
        let shader = shaderFile.body.toString("utf8");
        assert.ok(shader.includes("uniform float nextView;"));
        assert.ok(shader.includes("gl_FragColor = texture2D(uSampler, vTextureCoord) * mix(keep, reveal, nextView);"));
        shader = shader.replace("uniform float nextView;", "uniform float nextView;\\nuniform float headSurface;");
        shader = shader.replace(
          "gl_FragColor = texture2D(uSampler, vTextureCoord) * mix(keep, reveal, nextView);",
          "float face = smoothstep(270.0, 330.0, art.y) * (1.0 - smoothstep(590.0, 660.0, art.y)) * " +
          "smoothstep(360.0, 440.0, x) * (1.0 - smoothstep(900.0, 980.0, x)); " +
          "float fade = smoothstep(" + variant.faceFade[0] + ", " + variant.faceFade[1] + ", phase); " +
          "float wipe = mix(keep, reveal, nextView); " +
          "float coherent = mix(1.0, fade, nextView); " +
          "gl_FragColor = texture2D(uSampler, vTextureCoord) * mix(wipe, coherent, face * headSurface);",
        );
        shader = shader.replace("nextView: 0,", "nextView: 0, headSurface: head ? 1 : 0,");
        files.set("/turn-surface.mjs", { ...shaderFile, body: Buffer.from(shader) });
      }
      snapshots[variant.id] = files;
      const entry = await makePage(browser, variant.id, { width: frameWidth, height: frameHeight }, {});
      const rows = [], items = [];
      for (const probe of poses) {
        const frame = await render(entry.page, probe.pose);
        const points = await entry.page.evaluate(() => window.__replay.seamAudit());
        const nativeFeatures = await entry.page.evaluate(() => window.__replay.nativeFeatureAudit());
        const nativeNeck = await entry.page.evaluate(() => window.__replay.nativeNeckAudit());
        if (variant.id === "baseline") {
          await entry.page.evaluate(() => { window.__enableAudit = false; });
          const control = await render(entry.page, probe.pose);
          assert.equal(sha(control.image), sha(frame.image), "The measurement changed " + probe.name + ".");
          report.auditControls.comparedPoses.push(probe.name);
          await entry.page.evaluate(() => { window.__enableAudit = true; });
        }
        const direction = Math.sign(probe.pose.ParamAngleX || 0);
        const active = points[direction < 0 ? "left45" : "right45"];
        let seam = null;
        if (direction && active?.head && active?.body) {
          const distances = active.head.map((point, i) => Math.hypot(
            point.point[0] - active.body[i].point[0], point.point[1] - active.body[i].point[1],
          ));
          seam = { head: active.head, body: active.body, distances,
            mean: distances.reduce((sum, n) => sum + n, 0) / distances.length,
            maximum: Math.max(...distances) };
        }
        const samples = active?.head?.map((point, i) => {
          const neck = nativeNeck[direction < 0 ? "left45" : "right45"]?.[i];
          return neck?.point ? { source: point.source, front: neck.front, head: point.point, neck: neck.point,
            distance: Math.hypot(point.point[0] - neck.point[0], point.point[1] - neck.point[1]) } : null;
        }).filter(Boolean) || [];
        if (direction) {
          assert.equal(active?.head?.length, 6, "Missing quarter head samples for " + probe.name);
          assert.equal(active?.body?.length, 6, "Missing quarter body samples for " + probe.name);
          assert.equal(samples.length, 6, "Missing front neck samples for " + probe.name);
        }
        rows.push({ name: probe.name, pose: probe.pose, projection: frame.projection, seam,
          nativeSeam: samples.length ? { samples, mean: samples.reduce((sum, sample) => sum + sample.distance, 0) / samples.length } : null,
          profileFeatures: active?.features ?? null, nativeFeatures });
        const crop = await sharp(frame.image).extract({ left: 430, top: 65, width: 420, height: 420 }).png().toBuffer();
        items.push({ image: crop, label: probe.name });
      }
      const canvas = await entry.page.evaluate(() => window.__replay.inspect());
      assert.equal(entry.errors.length, 0, entry.errors.join("; "));
      assert.equal(canvas.glError, 0);
      await sheet(path.join(outputFolder, variant.id + ".png"), items, 4, 300, 334);
      report.variants[variant.id] = { ...variant, rows };
      await entry.page.close();
      console.log(variant.id + " complete");
    }
  } finally { await browser.close(); }
  await fs.writeFile(path.join(outputFolder, "report.json"), JSON.stringify(report, null, 2) + "\\n");
  console.log("Saved " + poses.length + " poses for each of " + variants.length + " settings.");
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
`;
new Function("require", "__dirname", "__filename", helpers + main)(require, __dirname, __filename);
