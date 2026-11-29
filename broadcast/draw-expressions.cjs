const path = require('node:path');
const sharp = require('../merch-art/.tools/node_modules/sharp');

const artwork = process.argv[2];
if (!artwork) throw new Error('Supply the OBS artwork directory.');

const steel = '<linearGradient id="steel" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#302326"/><stop offset=".65" stop-color="#655051"/><stop offset="1" stop-color="#9b6850"/></linearGradient>';
const fire = '<linearGradient id="fire" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#150b0b"/><stop offset=".52" stop-color="#4a140a"/><stop offset=".8" stop-color="#bb450d"/><stop offset="1" stop-color="#f8a022"/></linearGradient>';
const expressions = {
  'eyelid-left': `<path d="M135 220C136 199 150 181 168 181c21-1 34 17 36 35 2 10-1 20-7 26-19 6-42 4-54-4-6-4-10-11-8-18Z" fill="url(#steel)"/><path d="M141 221c13 13 37 17 57 6" fill="none" stroke="#291914" stroke-width="4" stroke-linecap="round"/><path d="M144 224c15 12 36 14 52 6" fill="none" stroke="#a76743" stroke-width="1.6" stroke-linecap="round"/>`,
  'eyelid-right': `<path d="M246 221c-1-15 6-33 18-39s24 5 28 20c5 13 1 26-9 32-11 5-24 7-32 3-4-4-5-10-5-16Z" fill="url(#steel)"/><path d="M250 224c11 7 26 5 39-6" fill="none" stroke="#291914" stroke-width="4" stroke-linecap="round"/><path d="M252 226c11 7 24 4 35-5" fill="none" stroke="#a76743" stroke-width="1.6" stroke-linecap="round"/>`,
  'mouth-soft': `<path d="M154 249c8-4 11 6 23 8 29 3 62 3 92-11 3-1 6 0 6 3-6 15-23 23-41 25-37 5-65-3-78-16-2-2-4-6-2-9Z" fill="url(#fire)" stroke="#3b2726" stroke-width="2"/><path d="M175 266c23 7 52 8 71 2-17 7-47 9-71-2Z" fill="#ee8b21"/>`,
  'mouth-open': `<path d="M155 248c10 3 19-4 30-5 25-2 49 0 84-8 3-1 6 2 5 7-5 26-22 43-49 47-30 4-55-13-67-31-2-4-5-8-3-10Z" fill="url(#fire)" stroke="#432927" stroke-width="2"/><path d="M179 274c12 3 13-8 24-7 9 1 11 5 16 4 9-2 17-6 28-1-4 10-15 15-28 15-20 0-34-7-40-11Z" fill="#fca729"/><path d="M201 280c12 3 16-3 25-1 3 1 6 0 10-1-6 5-23 8-35 2Z" fill="#ffd069"/>`,
};

Promise.all(Object.entries(expressions).map(([name, drawing]) => {
  const sprite = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="450"><defs>${steel}${fire}</defs>${drawing}</svg>`;
  return sharp(Buffer.from(sprite)).png().toFile(path.join(artwork, name + '.png'));
})).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
