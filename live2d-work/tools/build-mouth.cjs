const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

const project = path.resolve(__dirname, "..");
const turns = path.join(project, "runtime", "Ember Kettle", "turns");

async function build() {
  const { views } = JSON.parse(await fs.readFile(path.join(turns, "artwork.json"), "utf8"));
  const lipMask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="132" height="76" viewBox="498 452 132 76"><path fill="white" d="M503 473 C519 457 550 455 573 456 C595 457 612 462 624 468 L624 483 C612 506 593 523 566 525 C540 524 516 507 505 486 Z"/></svg>');
  const lips = await sharp(path.join(project, "art", "Ember Kettle - expressions.png"))
    .extract({ left: 498, top: 452, width: 132, height: 76 }).ensureAlpha().png().toBuffer();
  const pieces = [{ input: await sharp(lips).composite([{ input: lipMask, blend: "dest-in" }]).png().toBuffer(), left: 0, top: 0 }];
  for (const [i, view] of views.entries()) {
    const [x1, y1, x2, y2] = view.mouth;
    const left = x1 - 8, top = Math.min(y1, y2) - 14, width = x2 - x1 + 17, height = 32;
    const { data } = await sharp(path.join(turns, view.id + "-head.png"))
      .extract({ left: left - view.head[0], top: top - view.head[1], width, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const patch = Buffer.from(data);
    // Reconstruct only the painted seam. The original closed lips remain in the head artwork.
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, Math.min(1, (left + x - x1) / (x2 - x1)));
      const center = Math.round(y1 + (y2 - y1) * u - top);
      const above = ((center - 9) * width + x) * 4, below = ((center + 10) * width + x) * 4;
      for (let y = 0; y < height; y++) {
        const k = (y * width + x) * 4, v = Math.max(0, Math.min(1, (y - center + 9) / 19));
        for (let c = 0; c < 3; c++) patch[k + c] = Math.round(data[above + c] * (1 - v) + data[below + c] * v);
        const edge = Math.min(x / 5, (width - x - 1) / 5, (11 - Math.abs(y - center)) / 4, 1);
        patch[k + 3] = Math.round(data[k + 3] * Math.max(0, edge));
      }
    }
    pieces.push({ input: await sharp(patch, { raw: { width, height, channels: 4 } }).png().toBuffer(), left: 0, top: 80 + i * 36 });
  }
  await sharp({ create: { width: 144, height: 80 + views.length * 36, channels: 4, background: "#00000000" } })
    .composite(pieces).png().toFile(path.join(turns, "speech-atlas.png"));
}
build().catch(error => { console.error(error); process.exitCode = 1; });
