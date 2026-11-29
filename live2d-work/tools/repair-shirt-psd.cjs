const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { initializeCanvas, readPsd, writePsdBuffer } = require("ag-psd");

initializeCanvas(() => { throw new Error("Expected raw artwork."); },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }));

const build = path.join(__dirname, "..", "build");
const inputs = [
  ["Ember Kettle - Cubism source.psd", "dcee97c6f7fd58db0a2f1cd12a4a086dfc624d343222c056d9e8b065a88493b0"],
  ["Ember Kettle - Cubism import.psd", "e1e5d971814baedac9e51f617ecdccda558fe936dbbc98fb4df724ad792afe5e"],
];
const hash = data => createHash("sha256").update(data).digest("hex");
const read = data => readPsd(data, { useImageData: true });
const flat = nodes => nodes.flatMap(node => node.children ? flat(node.children) : [node]);
const tree = nodes => nodes.map(node => ({ name: node.name, hidden: !!node.hidden,
  children: node.children ? tree(node.children) : undefined }));

async function main() {
  const outputs = [];
  for (const [name, expected] of inputs) {
    const file = path.join(build, name);
    const bytes = await fs.readFile(file);
    if (hash(bytes) !== expected) throw new Error(`${name} does not match the recorded source.`);
    const document = read(bytes);
    const before = flat(document.children);
    const beforePixels = before.map(layer => Buffer.from(layer.imageData.data));
    const shirt = before.find(layer => layer.name === "Shirt_and_Waistcoat");
    if (!shirt || document.width !== 1336 || document.height !== 1536) throw new Error(`Unexpected artwork in ${name}.`);
    let changed = 0;
    // These PSD coordinates correspond to the isolated skin band in the atlas.
    for (let y = 557; y <= 574; y++) {
      for (let x = 543; x <= 788; x++) {
        const i = ((y - shirt.top) * shirt.imageData.width + x - shirt.left) * 4 + 3;
        if (shirt.imageData.data[i]) changed++;
        shirt.imageData.data[i] = 0;
      }
    }
    if (changed < 4000) throw new Error(`The expected band was not found in ${name}.`);
    const encoded = writePsdBuffer(document);
    const verified = read(encoded);
    const after = flat(verified.children);
    if (verified.width !== document.width || verified.height !== document.height ||
        JSON.stringify(tree(verified.children)) !== JSON.stringify(tree(document.children)) || after.length !== before.length) {
      throw new Error(`The layer structure changed in ${name}.`);
    }
    for (let i = 0; i < before.length; i++) {
      const old = before[i], next = after[i];
      if (old.name !== next.name || old.left !== next.left || old.top !== next.top || old.right !== next.right ||
          old.bottom !== next.bottom || old.imageData.width !== next.imageData.width || old.imageData.height !== next.imageData.height ||
          !Buffer.from(old.imageData.data).equals(Buffer.from(next.imageData.data))) {
        throw new Error(`The PSD round trip changed ${old.name} in ${name}.`);
      }
      if (old.name !== "Shirt_and_Waistcoat" && !beforePixels[i].equals(Buffer.from(next.imageData.data))) {
        throw new Error(`A non-target layer changed in ${name}.`);
      }
      if (old.name === "Shirt_and_Waistcoat") {
        const prior = beforePixels[i], current = next.imageData.data;
        for (let j = 0; j < current.length; j++) {
          if (prior[j] === current[j]) continue;
          const pixel = Math.floor(j / 4);
          const x = old.left + pixel % old.imageData.width;
          const y = old.top + Math.floor(pixel / old.imageData.width);
          if (j % 4 !== 3 || x < 543 || x > 788 || y < 557 || y > 574 || current[j] !== 0) {
            throw new Error(`Unexpected shirt pixel change in ${name}.`);
          }
        }
      }
    }
    outputs.push({ file, name, bytes: encoded, changed, before: expected, after: hash(encoded) });
  }
  for (const item of outputs) await fs.writeFile(item.file, item.bytes);
  console.log(JSON.stringify(outputs.map(({ name, changed, before, after }) => ({ name, changedAlphaPixels: changed, before, after }))));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
