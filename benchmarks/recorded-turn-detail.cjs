const sharp = require("../live2d-work/tools/node_modules/sharp");
const path = require("node:path");

const root = path.join(__dirname, "recorded-turn-repair-20261128-");
const files = [
  ["before-pieces", "000-head--35.png"],
  ["v1-pieces", "000-head--35.png"],
  ["before-pieces", "000-head--35-piece-3--1.png"],
  ["before-pieces", "000-head--35-piece-4-0.png"],
  ["v1-pieces", "000-head--35-piece-3--1.png"],
  ["v1-pieces", "000-head--35-piece-4-0.png"],
];

(async () => {
  const parts = await Promise.all(files.map(([folder, file]) => sharp(path.join(root + folder, file))
    .extract({ left: 520, top: 155, width: 190, height: 155 })
    .resize(570, 465).flatten({ background: "#333333" }).png().toBuffer()));
  await sharp({ create: { width: 1710, height: 930, channels: 3, background: "#333333" } })
    .composite(parts.map((input, i) => ({ input, left: i % 3 * 570, top: Math.floor(i / 3) * 465 })))
    .png().toFile(path.join(__dirname, "recorded-turn-repair-20261128-face-detail.png"));
})();
