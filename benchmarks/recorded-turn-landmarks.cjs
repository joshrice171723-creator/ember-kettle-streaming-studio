const sharp = require("../live2d-work/tools/node_modules/sharp");
const path = require("node:path");
const folder = process.env.EMBER_LANDMARK_FOLDER || path.join(__dirname, "recorded-turn-repair-20261128-before-face-pieces");
const files = [
  "000-head--33-piece-3--1.png", "000-head--33-piece-4-0.png",
  "001-head-33-piece-3--1.png", "001-head-33-piece-4-1.png",
  "002-head-rolling-left-piece-3--1.png", "002-head-rolling-left-piece-4-0.png",
  "003-head-rolling-right-piece-3--1.png", "003-head-rolling-right-piece-4-1.png",
];
const region = { left: 500, top: 150, width: 280, height: 190 }, scale = 2;
const grid = [];
for (let x = 500; x <= 780; x += 20) grid.push(`<path d="M${(x - 500) * scale},0v380"/><text x="${(x - 500) * scale + 2}" y="12">${x}</text>`);
for (let y = 160; y <= 340; y += 20) grid.push(`<path d="M0,${(y - 150) * scale}h560"/><text x="1" y="${(y - 150) * scale - 2}">${y}</text>`);
const overlay = Buffer.from(`<svg width="560" height="380" xmlns="http://www.w3.org/2000/svg"><g stroke="#e9e9e9" stroke-opacity=".3" fill="#ffffff" font-size="10">${grid.join("")}</g></svg>`);
(async () => {
  const images = await Promise.all(files.map(file => sharp(path.join(folder, file)).extract(region)
    .resize(560, 380).flatten({ background: "#333333" }).composite([{ input: overlay }]).png().toBuffer()));
  await sharp({ create: { width: 1120, height: 1520, channels: 3, background: "#333333" } })
    .composite(images.map((input, i) => ({ input, left: i % 2 * 560, top: Math.floor(i / 2) * 380 })))
    .png().toFile(path.join(folder, "landmarks.png"));
})();
