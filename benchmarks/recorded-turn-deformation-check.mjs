import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const baseline = resolve(process.env.EMBER_BASELINE_FOLDER, "preview/registration.mjs");
const candidate = resolve("live2d-work/preview/registration.mjs");
const modules = { before: await import(pathToFileURL(baseline)), after: await import(pathToFileURL(candidate)) };
const results = {};
for (const [name, module] of Object.entries(modules)) {
  results[name] = {};
  for (const angle of [-45, 45]) {
    const bounds = angle < 0 ? [410, 650] : [686, 926];
    const summary = { samples: 0, nonPositive: 0, minimumDeterminant: Infinity };
    const offset = module.turnOffset;
    for (const amount of [0.25, 0.5, 0.75, 1]) {
      for (let y = 360; y <= 650; y += 10) for (let x = bounds[0]; x <= bounds[1]; x += 10) {
        const left = offset(true, angle, 0, x - 1, y), right = offset(true, angle, 0, x + 1, y);
        const top = offset(true, angle, 0, x, y - 1), bottom = offset(true, angle, 0, x, y + 1);
        const xx = 1 + amount * (right[0] - left[0]) / 2;
        const xy = amount * (bottom[0] - top[0]) / 2;
        const yx = amount * (right[1] - left[1]) / 2;
        const yy = 1 + amount * (bottom[1] - top[1]) / 2;
        const det = xx * yy - xy * yx;
        summary.samples++;
        if (det <= 0) summary.nonPositive++;
        if (det < summary.minimumDeterminant) { summary.minimumDeterminant = det; summary.worst = { x, y, amount }; }
      }
    }
    results[name][angle] = summary;
  }
}
console.log(JSON.stringify(results, null, 2));
