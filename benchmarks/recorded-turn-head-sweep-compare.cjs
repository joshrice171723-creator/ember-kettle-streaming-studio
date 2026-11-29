const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("../live2d-work/tools/node_modules/sharp");

const base = path.join(__dirname, "recorded-turn-repair-20261128-");
const area = { left: 450, top: 45, width: 380, height: 280 };
(async () => {
  const output = { area, stepDegrees: 1, minimumMagnitude: 25, maximumMagnitude: 44, variants: {} };
  for (const [variant, name] of [["before", "before-head-sweep"], ["after", "wider-head-sweep"]]) {
    const folder = base + name;
    const report = JSON.parse(await fs.readFile(path.join(folder, "report.json"), "utf8"));
    const frame = magnitude => {
      const item = report.frames.find(item => item.name === "head-" + magnitude);
      if (!item) throw Error("Missing head yaw " + magnitude);
      return sharp(path.join(folder, item.file)).extract(area).flatten({ background: "#201e23" }).removeAlpha().raw().toBuffer();
    };
    output.variants[variant] = {};
    for (const sign of [-1, 1]) {
      let previous = await frame(sign * 25);
      const samples = [];
      for (let magnitude = 26; magnitude <= 44; magnitude++) {
        const current = await frame(sign * magnitude);
        let total = 0, changed = 0;
        for (let i = 0; i < current.length; i += 3) {
          let max = 0;
          for (let c = 0; c < 3; c++) { const d = Math.abs(current[i + c] - previous[i + c]); total += d; max = Math.max(max, d); }
          if (max >= 16) changed++;
        }
        samples.push({ from: sign * (magnitude - 1), to: sign * magnitude,
          meanAbsoluteRgb: Number((total / current.length).toFixed(4)), changedPixels16: changed });
        previous = current;
      }
      output.variants[variant][sign < 0 ? "negative" : "positive"] = {
        samples, peak: samples.reduce((a, b) => a.meanAbsoluteRgb > b.meanAbsoluteRgb ? a : b),
      };
    }
  }
  await fs.writeFile(base + "head-sweep-comparison.json", JSON.stringify(output, null, 2) + "\n");
  console.log(JSON.stringify(Object.fromEntries(Object.entries(output.variants).map(([name, value]) => [name,
    { negative: value.negative.peak, positive: value.positive.peak }])), null, 2));
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
