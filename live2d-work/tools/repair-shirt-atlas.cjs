const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const sharp = require("sharp");

// This patch applies to the recorded rig's exported atlas only. The editable
// Cubism source PSD already excludes this strip from the shirt layer.
const expected = "6e32538caa918146f7c1bda04d9bca5eca34152669a1b63d796f6440d58a8ae6";
const repairedHash = "57a9fb14140876ed05700e34ad9f594bdedef11bb523b3d16dd5535409da3570";
const atlas = path.join(__dirname, "..", "runtime", "Ember Kettle", "Ember Kettle.2048", "texture_00.png");
const input = process.argv[2] || atlas;
const output = process.argv[3] || atlas;

async function main() {
  const original = await fs.readFile(input);
  const hash = createHash("sha256").update(original).digest("hex");
  if (hash === repairedHash) {
    if (path.resolve(input) !== path.resolve(output)) await fs.writeFile(output, original);
    console.log("The shirt atlas is already repaired.");
    return;
  }
  if (hash !== expected) throw new Error("The atlas does not match the recorded rig. No pixels changed.");
  const { data, info } = await sharp(original).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 2048 || info.height !== 2048 || info.channels !== 4) throw new Error("Unexpected atlas format.");
  const repaired = Buffer.from(data);
  let changed = 0;
  // Clear the isolated skin band. Preserve the adjoining dark collar from x=543 on row 61.
  for (let y = 43; y <= 61; y++) {
    const right = y === 61 ? 542 : 544;
    for (let x = 299; x <= right; x++) {
      const alpha = (y * info.width + x) * 4 + 3;
      if (repaired[alpha]) changed++;
      repaired[alpha] = 0;
    }
  }
  if (changed < 4000) throw new Error("The expected shirt band was not found. No pixels changed.");
  const png = await sharp(repaired, { raw: info }).png({ compressionLevel: 9 }).toBuffer();
  const decoded = await sharp(png).ensureAlpha().raw().toBuffer();
  if (!decoded.equals(repaired)) throw new Error("The atlas round trip changed other pixels.");
  await fs.writeFile(output, png);
  console.log(JSON.stringify({ input, output, changedAlphaPixels: changed,
    beforeSha256: hash, afterSha256: createHash("sha256").update(png).digest("hex") }));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
