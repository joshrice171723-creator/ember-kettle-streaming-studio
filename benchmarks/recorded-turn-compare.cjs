const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("../live2d-work/tools/node_modules/sharp");

const base = path.join(__dirname, "recorded-turn-repair-20261128-");
const folders = { before: base + "before-transitions", after: process.env.EMBER_COMPARE_AFTER || base + "after-transitions" };
const areas = {
  head: { left: 450, top: 45, width: 380, height: 280 },
  body: { left: 360, top: 275, width: 560, height: 420 },
  coreChest: { left: 545, top: 450, width: 100, height: 120 },
  coreFaceNegative: { left: 580, top: 185, width: 60, height: 75 },
  coreFacePositive: { left: 640, top: 185, width: 60, height: 75 },
};
const pairs = {
  headNegative: [[-35, -34], [-34, -33], [-33, -32], [-32, -31]],
  headPositive: [[31, 32], [32, 33], [33, 34], [34, 35]],
  bodyNegative: [[-71, -70], [-70, -69]],
  bodyPositive: [[69, 70], [70, 71]],
};

async function imageFor(folder, frames, name) {
  const frame = frames.find(item => item.name === name);
  if (!frame) throw Error("Missing frame " + name);
  return sharp(path.join(folder, frame.file));
}

async function difference(a, b, area) {
  const convert = image => image.clone().extract(area).flatten({ background: "#201e23" }).removeAlpha().raw().toBuffer();
  const [left, right] = await Promise.all([convert(a), convert(b)]);
  let absolute = 0, changed = 0;
  for (let i = 0; i < left.length; i += 3) {
    let max = 0;
    for (let c = 0; c < 3; c++) { const d = Math.abs(left[i + c] - right[i + c]); absolute += d; max = Math.max(max, d); }
    if (max >= 16) changed++;
  }
  return { meanAbsoluteRgb: Number((absolute / left.length).toFixed(4)), changedPixels16: changed };
}

async function pixels(image, area) {
  return image.clone().extract(area).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

function clusters({ data, info }, predicate, minimum) {
  const mask = new Uint8Array(info.width * info.height);
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    if (predicate(data[i], data[i + 1], data[i + 2], data[i + 3])) mask[p] = 1;
  }
  const dilated = mask.slice();
  for (let y = 2; y < info.height - 2; y++) for (let x = 2; x < info.width - 2; x++) {
    if (mask[y * info.width + x]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dilated[(y + dy) * info.width + x + dx] = 1;
  }
  const components = [];
  for (let p = 0; p < dilated.length; p++) {
    if (!dilated[p]) continue;
    dilated[p] = 0;
    const stack = [p];
    let count = 0, minX = info.width, minY = info.height, maxX = 0, maxY = 0;
    while (stack.length) {
      const q = stack.pop(), x = q % info.width, y = Math.floor(q / info.width);
      if (mask[q]) count++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx, ny = y + dy, n = ny * info.width + nx;
        if (nx >= 0 && nx < info.width && ny >= 0 && ny < info.height && dilated[n]) { dilated[n] = 0; stack.push(n); }
      }
    }
    if (count >= minimum) components.push({ pixels: count, box: [minX, minY, maxX, maxY] });
  }
  return components;
}

(async () => {
  const reports = {};
  for (const variant of ["before", "after"]) reports[variant] = JSON.parse(await fs.readFile(path.join(folders[variant], "report.json"), "utf8"));
  const result = { regions: areas, differences: {}, features: {}, caveat: "Color components are a screening aid, not semantic recognition. Inspect the matching lossless frames." };
  for (const variant of ["before", "after"]) {
    result.differences[variant] = {};
    for (const [group, values] of Object.entries(pairs)) {
      const part = group.startsWith("head") ? "head" : "body";
      const samples = [];
      for (const [from, to] of values) {
        const a = await imageFor(folders[variant], reports[variant].frames, part + "-" + from);
        const b = await imageFor(folders[variant], reports[variant].frames, part + "-" + to);
        samples.push({ from, to, ...await difference(a, b, areas[part]) });
      }
      result.differences[variant][group] = { samples, peak: samples.reduce((a, b) => a.meanAbsoluteRgb > b.meanAbsoluteRgb ? a : b) };
    }
    result.features[variant] = {};
    for (const name of ["body--70", "body-70", "body-cuffs-left", "body-cuffs-right"]) {
      const image = await imageFor(folders[variant], reports[variant].frames, name);
      const pocketArea = { left: 475, top: 440, width: 350, height: 110 };
      const cuffArea = { left: 345, top: 615, width: 590, height: 105 };
      result.features[variant][name] = {
        pocketArea,
        pocketComponents: clusters(await pixels(image, pocketArea), (r, g, b, a) => a > 220 && r > 150 && g > 150 && b > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 45, 30),
        cuffArea,
        cuffComponents: clusters(await pixels(image, cuffArea), (r, g, b, a) => a > 220 && b > 45 && b > r * 1.25 && b > g * 1.08, 40),
      };
    }
    const pocketArea = { left: 555, top: 460, width: 145, height: 70 };
    const pocket = await imageFor(folders[variant], reports[variant].frames, "body--70");
    result.features[variant].negativePocketSquares = clusters(await pixels(pocket, pocketArea),
      (r, g, b, a) => a > 220 && r > 150 && g > 150 && b > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 45, 70);
    for (const [name, area] of [
      ["body-cuffs-left", { left: 345, top: 615, width: 35, height: 70 }],
      ["body-cuffs-right", { left: 910, top: 615, width: 25, height: 70 }],
    ]) {
      const image = await imageFor(folders[variant], reports[variant].frames, name);
      const sample = await pixels(image, area);
      let bluePixels = 0;
      for (let i = 0; i < sample.data.length; i += 4) {
        const [r, g, b, a] = sample.data.subarray(i, i + 4);
        if (a > 220 && b > 45 && b > r * 1.25 && b > g * 1.08) bluePixels++;
      }
      result.features[variant][name + "DetachedBluePixels"] = { area, bluePixels };
    }
  }
  for (const name of ["body--70", "body-70"]) {
    const a = await pixels(await imageFor(folders.before, reports.before.frames, name), areas.coreChest);
    const b = await pixels(await imageFor(folders.after, reports.after.frames, name), areas.coreChest);
    let newlyTransparent = 0;
    for (let i = 3; i < a.data.length; i += 4) if (a.data[i] >= 250 && b.data[i] < 240) newlyTransparent++;
    result.features[name + "CoreChestNewTransparentPixels"] = newlyTransparent;
  }
  for (const [name, area] of [["head--33", areas.coreFaceNegative], ["head-33", areas.coreFacePositive]]) {
    const a = await pixels(await imageFor(folders.before, reports.before.frames, name), area);
    const b = await pixels(await imageFor(folders.after, reports.after.frames, name), area);
    let newlyTransparent = 0;
    for (let i = 3; i < a.data.length; i += 4) if (a.data[i] >= 250 && b.data[i] < 240) newlyTransparent++;
    result.features[name + "CoreFaceNewTransparentPixels"] = newlyTransparent;
  }
  const file = process.env.EMBER_COMPARE_OUTPUT || base + "comparison.json";
  await fs.writeFile(file, JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
