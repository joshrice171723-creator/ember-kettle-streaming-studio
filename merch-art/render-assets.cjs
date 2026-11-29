const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('./.tools/node_modules/sharp');

async function renderAssets() {
  const directory = __dirname;
  const crest = await fs.readFile(path.join(directory, 'ember-kettle-crest.svg'));
  await sharp(crest).resize(4500, 5400).withMetadata({ density: 300 })
    .png().toFile(path.join(directory, 'ember-kettle-print.png'));
  const avatarCrest = await sharp(crest).resize(760, 912).png().toBuffer();
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#101b22' } })
    .composite([{ input: avatarCrest, left: 132, top: 30 }]).png()
    .toFile(path.join(directory, 'ember-kettle-avatar.png'));
  for (const file of ['ember-kettle-print.png', 'ember-kettle-avatar.png']) {
    const metadata = await sharp(path.join(directory, file)).metadata();
    console.log(JSON.stringify({ file, width: metadata.width, height: metadata.height,
      alpha: metadata.hasAlpha, density: metadata.density }));
  }
}

renderAssets().catch(error => { console.error(error); process.exitCode = 1; });

