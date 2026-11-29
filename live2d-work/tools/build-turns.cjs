const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const { initializeCanvas, writePsdBuffer } = require("ag-psd");

initializeCanvas(() => { throw new Error("Expected raw artwork."); },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }));

const base = path.resolve(__dirname, "..");
const source = path.join(base, "art");
const output = path.join(base, "runtime", "Ember Kettle", "turns");
const width = 1122, height = 1402;
const canvasWidth = 1336, canvasHeight = 1536;
const chestY = 530;
const views = [
  {
    id: "left90", angle: -90, joint: [550, 539], 
    head: "M0 0 H1122 V380 H880 L854 630 L779 633 L750 581 L713 508 L674 482 L649 496 L612 515 L570 538 L524 555 L476 557 L435 535 L367 545 L0 555Z",
    neckEdge: [[433, 537], [476, 550], [524, 538], [570, 516], [612, 500], [660, 481], [704, 527]],
    body: "M0 665 H365 L406 614 L453 575 Q466 553 518 545 Q581 523 665 490 L688 491 L720 566 L735 595 L1122 675 V1402 H0Z",
    eyes: [[380, 317, 434, 315]], mouth: [342, 433, 404, 435], tail: [749, 449, 820, 617],
    pendant: [369, 760],
  },
  {
    id: "left45", angle: -45, joint: [570, 531],
    head: "M0 0 H1122 V406 L868 398 L846 585 L816 590 L796 570 L770 550 L744 515 L722 482 L700 475 L688 501 L642 515 L600 530 L540 559 L493 562 L452 540 L409 531 L389 537 L0 566Z",
    neckEdge: [[438, 542], [466, 544], [510, 554], [560, 544], [607, 527], [646, 509], [687, 490], [724, 536]],
    body: "M0 717 L335 624 L363 596 L446 538 Q483 553 526 536 L619 488 L675 477 L700 503 L754 578 L794 612 L1122 690 V1402 H0Z",
    eyes: [[367, 329, 393, 330], [437, 323, 517, 321]], mouth: [394, 444, 474, 445],
    tail: [722, 454, 815, 592], pendant: [436, 779],
  },
  {
    id: "right45", angle: 45, joint: [549, 543],
    head: "M0 0 H1122 V579 L731 558 L682 555 L630 569 L573 551 L507 528 L456 509 L420 484 L391 498 L369 534 L349 510 L333 550 L318 580 L300 606 L268 613 L251 440 L0 402Z",
    neckEdge: [[404, 511], [432, 483], [458, 503], [507, 524], [573, 548], [635, 561], [695, 557]],
    body: "M0 697 L273 602 L327 587 L400 507 L438 487 Q493 501 545 538 Q579 559 641 559 L686 575 L735 597 L1122 702 V1402 H0Z",
    eyes: [[586, 333, 679, 334], [712, 336, 741, 334]], mouth: [643, 458, 725, 454],
    tail: [393, 449, 297, 606], pendant: [686, 790],
  },
  {
    id: "right90", angle: 90, joint: [542, 536],
    head: "M0 0 H1122 V557 L735 546 L674 530 L645 539 L600 552 L557 554 L506 534 L457 501 L430 482 L411 492 L374 575 L344 637 L280 646 L262 463 L0 448Z",
    neckEdge: [[387, 512], [421, 475], [448, 475], [482, 492], [524, 515], [565, 541], [607, 550], [645, 535], [672, 535]],
    body: "M0 707 L327 621 L385 561 L407 480 L447 481 L532 520 Q590 557 637 568 L663 598 L702 639 L1122 720 V1402 H0Z",
    eyes: [[674, 311, 728, 319]], mouth: [703, 434, 754, 432],
    tail: [383, 424, 313, 618], pendant: [696, 746],
  },
];

function svg(body, definitions = "") {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${definitions}</defs>${body}</svg>`);
}

async function trimNeckEdge(image, edge) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const left = edge[0][0], right = edge.at(-1)[0];
  const feather = 45;
  for (let segment = 1; segment < edge.length; segment++) {
    const [start, startY] = edge[segment - 1];
    const [end, endY] = edge[segment];
    for (let x = start; x < end; x++) {
      const seamY = startY + (endY - startY) * (x - start) / (end - start);
      const strength = Math.min(1, (x - left) / 24, (right - x) / 20);
      // Feather only the neck. Keep the edges of the jaw and the loose hair sharp.
      for (let y = Math.floor(seamY - feather); y < Math.min(info.height, seamY + 120); y++) {
        const t = Math.max(0, Math.min(1, (seamY - y) / feather));
        const i = (y * info.width + x) * 4 + 3;
        data[i] *= 1 - strength * (1 - t * t * (3 - 2 * t));
      }
    }
  }
  return sharp(data, { raw: info });
}

async function paintedNeck(image, view) {
  const [jointX, jointY] = view.joint;
  const left = jointX - 90, top = jointY - 128, w = 182, h = 205;
  const { data } = await sharp(image).ensureAlpha().extract({ left, top, width: w, height: h })
    .raw().toBuffer({ resolveWithObject: true });
  const sourceIndex = new Int32Array(w * h).fill(-1);
  const queue = new Int32Array(w * h);
  let read = 0, write = 0;
  for (let p = 0; p < sourceIndex.length; p++) {
    const i = p * 4;
    const [r, g, b, a] = data.subarray(i, i + 4);
    if (a > 200 && r > 125 && r - g > 22 && g > b * 1.13) {
      sourceIndex[p] = p;
      queue[write++] = p;
    }
  }
  if (!write) throw new Error(`No painted neck skin found for ${view.id}`);
  // Extend genuine painted skin only into the concealed throat underpaint.
  while (read < write) {
    const p = queue[read++], x = p % w, y = Math.floor(p / w);
    const neighbours = [];
    if (x) neighbours.push(p - 1);
    if (x + 1 < w) neighbours.push(p + 1);
    if (y) neighbours.push(p - w);
    if (y + 1 < h) neighbours.push(p + w);
    for (const next of neighbours) {
      if (sourceIndex[next] !== -1) continue;
      sourceIndex[next] = sourceIndex[p];
      queue[write++] = next;
    }
  }
  const filled = Buffer.alloc(w * h * 4);
  for (let p = 0; p < sourceIndex.length; p++) {
    data.copy(filled, p * 4, sourceIndex[p] * 4, sourceIndex[p] * 4 + 3);
    filled[p * 4 + 3] = 255;
  }
  const shape = `M${jointX - 81} ${jointY + 74} Q${jointX-78} ${jointY-6} ${jointX-85} ${jointY-70} Q${jointX} ${jointY-126} ${jointX+86} ${jointY-67} Q${jointX+74} ${jointY-15} ${jointX+85} ${jointY+71}Z`;
  const paint = await sharp(filled, { raw: { width: w, height: h, channels: 4 } }).blur(1.2).png().toBuffer();
  const canvas = await sharp({ create: { width, height, channels: 4, background: "#00000000" } })
    .composite([{ input: paint, left, top }]).png().toBuffer();
  return sharp(canvas).composite([{ input: svg(`<path fill="white" d="${shape}"/>`), blend: "dest-in" }]).png().toBuffer();
}

async function part(image, maskPath, name, offset, { bridge, neckEdge } = {}) {
  const mask = await sharp(svg(`<path fill="white" d="${maskPath}"/>`)).blur(2).png().toBuffer();
  let builder = sharp(image).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]);
  if (neckEdge) builder = await trimNeckEdge(await builder.png().toBuffer(), neckEdge);
  if (bridge) {
    const fill = await paintedNeck(image, bridge);
    const paint = await builder.png().toBuffer();
    builder = sharp(fill).composite([{ input: paint }]);
  }
  const { data, info } = await builder.png().toBuffer().then(clipped =>
    sharp(clipped).trim({ background: "#00000000", threshold: 4 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
  const x = -info.trimOffsetLeft + offset[0], y = -info.trimOffsetTop + offset[1];
  const { width: w, height: h } = info;
  if (!Number.isFinite(x) || !Number.isFinite(y) || w <= 0 || h <= 0) throw new Error(`Invalid artwork bounds for ${name}`);
  await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9, palette: false })
    .toFile(path.join(output, `${name}.png`));
  return {
    rect: [x, y, w, h],
    layer: { name, left: x, top: y, right: x + w, bottom: y + h,
      imageData: { width: w, height: h, data: new Uint8ClampedArray(data) } },
  };
}

async function build() {
  await fs.mkdir(output, { recursive: true });
  const manifest = [];
  const groups = [];
  for (const view of views) {
    const image = await fs.readFile(path.join(source, `Ember Kettle - ${view.id}.png`));
    const size = await sharp(image).metadata();
    if (size.width !== width || size.height !== height || !size.hasAlpha) throw new Error(`Invalid ${view.id} artwork`);
    const offsets = [668 - view.joint[0], chestY - view.joint[1] + 89];
    const place = points => points.map((point, i) => point + offsets[i % 2]);
    const head = await part(image, view.head, `${view.id}-head`, offsets, { neckEdge: view.neckEdge });
    const body = await part(image, view.body, `${view.id}-body`, offsets, { bridge: view });
    manifest.push({
      id: view.id, angle: view.angle, head: head.rect, body: body.rect,
      eyes: view.eyes.map(place), mouth: place(view.mouth), tail: place(view.tail), pendant: place(view.pendant),
    });
    groups.push({ name: `Turn ${view.angle}`, opened: false, children: [head.layer, body.layer] });
  }
  await fs.writeFile(path.join(output, "artwork.json"), JSON.stringify({ width: canvasWidth, height: canvasHeight, views: manifest }, null, 2));
  await fs.writeFile(path.join(base, "build", "Ember Kettle - side profile layers.psd"), writePsdBuffer({
    width: canvasWidth, height: canvasHeight, bitsPerChannel: 8, colorMode: 3,
    children: groups.map((group, index) => ({ ...group, hidden: index !== 0 })),
  }));
  console.log("Prepared four editable profile views.");
}

build().catch(error => { console.error(error); process.exitCode = 1; });
