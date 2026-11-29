const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("../live2d-work/tools/node_modules/sharp");

const base = path.join(__dirname, "recorded-turn-repair-20261128-");
const pairs = [
  ["head-positive", "head-32.60", "head-32.62", { left: 450, top: 45, width: 380, height: 280 }],
  ["head-negative", "head--32.60", "head--32.62", { left: 450, top: 45, width: 380, height: 280 }],
  ["cuff-left", "body-cuff-left-30", "body-cuff-left-31", { left: 345, top: 275, width: 590, height: 420 }],
  ["cuff-right", "body-cuff-right-30", "body-cuff-right-31", { left: 345, top: 275, width: 590, height: 420 }],
];
(async () => {
  const output = {};
  for (const variant of ["before", "final"]) {
    const folder = base + variant + "-fine";
    const report = JSON.parse(await fs.readFile(path.join(folder, "report.json"), "utf8"));
    const read = name => {
      const frame = report.frames.find(frame => frame.name === name);
      if (!frame) throw Error("Missing " + name);
      return sharp(path.join(folder, frame.file));
    };
    output[variant] = {};
    for (const [label, first, second, area] of pairs) {
      const get = image => image.extract(area).flatten({ background: "#201e23" }).removeAlpha().raw().toBuffer();
      const [a, b] = await Promise.all([get(read(first)), get(read(second))]);
      let total = 0, changed = 0;
      for (let i = 0; i < a.length; i += 3) {
        let max = 0;
        for (let c = 0; c < 3; c++) { const d = Math.abs(a[i + c] - b[i + c]); total += d; max = Math.max(max, d); }
        if (max >= 16) changed++;
      }
      output[variant][label] = { first, second, stepDegrees: label.startsWith("head") ? 0.02 : 1,
        meanAbsoluteRgb: Number((total / a.length).toFixed(4)), changedPixels16: changed };
    }
  }
  await fs.writeFile(base + "fine-comparison.json", JSON.stringify(output, null, 2) + "\n");
  console.log(JSON.stringify(output, null, 2));
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
