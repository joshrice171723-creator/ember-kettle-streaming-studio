const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { initializeCanvas, readPsd, writePsdBuffer } = require('ag-psd');

initializeCanvas(() => { throw new Error('PSD verification must use raw pixels.'); },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }));

const art = path.join(__dirname, '..', 'art');
const output = path.join(__dirname, '..', 'build');
const size = { width: 1122, height: 1402 };
const margin = { left: 107, top: 89, right: 107, bottom: 45 };
const canvas = { width: size.width + margin.left + margin.right, height: size.height + margin.top + margin.bottom };
const pixels = { ...size, channels: 4 };
const clipMasks = new Map();

async function plate(label) {
  const file = path.join(art, 'Ember Kettle - ' + label + '.png');
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== size.width || info.height !== size.height || info.channels !== 4) {
    throw new Error('Source artwork registration changed: ' + label);
  }
  return data;
}

const shape = (d, attributes = '') => '<path fill="white" d="' + d + '" ' + attributes + '/>';
const artwork = (inner, defs = '') => Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1122" height="1402"><defs>' + defs + '</defs>' + inner + '</svg>'
);

async function raster(drawing, defs) {
  return sharp(artwork(drawing, defs)).ensureAlpha().raw().toBuffer();
}

async function mask(drawing) {
  return raster(drawing);
}

function channelDelta(a, b, i) {
  return Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
}

async function layer(name, image, area, { modify, hidden = false, clipTo, exclude } = {}) {
  const coverage = area ? await mask(area) : null;
  const exclusion = exclude ? await mask(exclude) : null;
  const cropped = Buffer.from(image);
  let minX = size.width;
  let minY = size.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const i = (y * size.width + x) * 4;
      const opacity = (coverage ? coverage[i + 3] / 255 : 1) *
        (exclusion ? 1 - exclusion[i + 3] / 255 : 1);
      const extra = modify && opacity && image[i + 3] ? modify(i, x, y) : 1;
      const visible = Math.round(image[i + 3] * opacity * extra);
      cropped[i + 3] = visible;
      if (visible) {
        minX = Math.min(x, minX); maxX = Math.max(x, maxX);
        minY = Math.min(y, minY); maxY = Math.max(y, maxY);
      } else {
        cropped[i] = cropped[i + 1] = cropped[i + 2] = 0;
      }
    }
  }
  if (maxX < minX || maxY < minY) throw new Error('No artwork in ' + name);
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const rectangle = await sharp(cropped, { raw: pixels })
    .extract({ left: minX, top: minY, width, height }).raw().toBuffer();
  const result = {
    name, hidden,
    left: minX + margin.left, top: minY + margin.top,
    right: maxX + margin.left + 1, bottom: maxY + margin.top + 1,
    imageData: { width, height, data: new Uint8ClampedArray(rectangle) },
  };
  if (clipTo) {
    result.clipping = true;
    clipMasks.set(name, clipTo);
  }
  return result;
}

function folder(name, children) {
  return { name, opened: true, children };
}

const eyes = [
  {
    side: 'R', center: [495, 339],
    aperture: 'M445 340 C456 333 474 327 495 328 C513 328 527 334 539 342 C530 342 520 347 506 350 C484 355 461 352 445 340 Z',
    upper: 'M440 337 C457 326 483 321 501 324 C517 324 534 333 541 342 L538 346 C523 335 517 334 498 333 C476 332 460 339 448 345 Z',
    lower: 'M445 341 C462 351 483 354 503 350 C519 347 530 344 538 342 L539 350 C521 357 490 363 474 360 C457 358 450 352 445 347 Z',
    closed: 'M438 337 C460 341 470 343 487 343 C508 340 527 337 537 342 L541 353 C520 363 496 365 474 365 C458 364 444 359 436 351 Z',
    brow: 'M434 320 C449 310 459 306 476 307 C498 307 524 313 535 320 L544 330 C530 330 517 328 503 326 L471 321 C455 320 444 324 433 326 Z',
  },
  {
    side: 'L', center: [627, 337],
    aperture: 'M587 342 C597 332 616 326 635 327 C650 327 664 332 674 338 C662 345 647 349 630 350 C611 352 595 350 587 342 Z',
    upper: 'M584 339 C596 329 612 322 636 322 C653 323 668 327 679 336 L671 342 C655 335 647 331 633 332 C611 332 597 339 589 346 Z',
    lower: 'M586 341 C597 350 618 351 630 349 C648 347 664 343 674 336 L678 341 C665 355 642 358 625 360 C609 359 595 353 587 350 Z',
    closed: 'M581 337 C601 339 617 343 632 344 C652 343 660 338 679 336 L682 353 C665 362 648 365 628 366 C609 364 596 358 582 352 Z',
    brow: 'M577 326 C583 311 607 307 630 304 C649 301 667 301 678 309 L682 317 C661 317 644 320 627 321 C610 324 593 327 577 331 Z',
  },
];

async function irisArt(cx, cy, kind) {
  const definitions = '<radialGradient id="amber" cx=".50" cy=".60" r=".51">' +
    '<stop offset=".12" stop-color="#2c160e"/><stop offset=".31" stop-color="#7f390e"/>' +
    '<stop offset=".66" stop-color="#f8b32a"/><stop offset=".83" stop-color="#a75b20"/>' +
    '<stop offset="1" stop-color="#503320"/></radialGradient>';
  if (kind === 'Pupil') {
    return raster('<ellipse cx="' + cx + '" cy="' + (cy - 2) + '" rx="5.6" ry="8.9" fill="#2b1a17"/>');
  }
  if (kind === 'Highlight') {
    return raster('<ellipse cx="' + (cx + 4.2) + '" cy="' + (cy - 5.1) +
      '" rx="2.1" ry="2.65" fill="#fff6dd"/><circle cx="' + (cx - 4) + '" cy="' + (cy + 4) +
      '" r="1.1" fill="#ffe0a8" opacity=".75"/>');
  }
  const rays = Array.from({ length: 27 }, (_, index) => {
    const theta = (Math.PI * 2 * index) / 27;
    const x = Math.cos(theta);
    const y = Math.sin(theta);
    return '<path d="M' + (cx + x * 8).toFixed(2) + ' ' + (cy + y * 8).toFixed(2) +
      'L' + (cx + x * (11.7 + (index % 3))).toFixed(2) + ' ' + (cy + y * (12.7 + (index % 3))).toFixed(2) + '"/>';
  }).join('');
  return raster('<ellipse cx="' + cx + '" cy="' + cy + '" rx="14" ry="15" fill="url(#amber)"/>' +
    '<g opacity=".35" stroke="#74340f" stroke-width=".48">' + rays + '</g>', definitions);
}

async function eyeParts(bald, expressions, eye) {
  const [cx, cy] = eye.center;
  const side = eye.side;
  const scleraId = 'Sclera_' + side;
  const scleraGradient = '<linearGradient id="sclera" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#ab8c83"/><stop offset=".50" stop-color="#e0d7cc"/>' +
    '<stop offset="1" stop-color="#f3e8d9"/></linearGradient>';
  const sclera = await raster('<path d="' + eye.aperture + '" fill="url(#sclera)"/>', scleraGradient);
  const iris = [];
  for (const name of ['Highlight', 'Pupil', 'Iris']) {
    iris.push(await layer(name + '_' + side, await irisArt(cx, cy, name), null, { clipTo: scleraId }));
  }
  const eyelids = [
    await layer('Closed_Lash_' + side, expressions, shape(eye.closed), { hidden: true }),
    await layer('Upper_Lid_' + side, bald, shape(eye.upper)),
    await layer('Lower_Lid_' + side, bald, shape(eye.lower)),
  ];
  return {
    eye: folder('Eye_' + side, [...eyelids, ...iris, await layer(scleraId, sclera)]),
    brow: folder('Brow_' + side, [await layer('Eyebrow_' + side, bald, shape(eye.brow))]),
  };
}

const hairOutlines = {
  cap: 'M267 0H846V290L790 350L758 385L724 374L700 319L674 285L641 287L615 264L599 237L568 214L547 226L517 241L484 241L459 281L436 315L410 332L387 363L347 379L290 341Z',
  fringeR: 'M337 210 C364 161 456 164 515 208 C525 224 505 243 486 247 C461 268 463 308 482 348 C476 364 466 362 453 348 C435 329 429 359 444 396 C462 431 443 457 434 464 C428 480 411 497 396 500 L343 507 L306 409 Z',
  fringeL: 'M549 221 C596 156 692 175 744 217 L827 277 L811 355 L754 399 C749 414 736 439 721 446 L687 459 L658 450 C649 440 662 422 671 405 C678 381 677 351 668 335 C652 329 632 317 617 293 C611 320 601 347 605 356 L591 373 L576 355 C579 330 584 303 576 273 C571 251 560 233 549 221Z',
  tail: 'M684 387 C729 406 794 432 809 478 C831 528 812 576 832 618 L771 637 L700 569 L682 490 Z',
  back: 'M274 0H841V422L825 451L775 437L737 415L709 436L686 462L642 428H490L457 455L438 496L378 520L320 485L286 416Z',
};

const faceOutline = 'M393 111 L739 111 L730 316 C717 341 707 372 693 411 C692 458 677 480 653 503 ' +
  'C635 522 621 537 604 553 C590 569 573 568 557 569 C531 568 515 562 501 548 ' +
  'C477 524 450 501 438 478 C428 458 428 435 428 418 C419 385 409 360 403 326 Z';

async function paintBehindJaw(source) {
  const edge = shape(faceOutline, 'stroke="white" stroke-width="22" stroke-linejoin="round"');
  const coverage = await sharp(artwork(edge)).ensureAlpha().blur(6).raw().toBuffer();
  const result = Buffer.from(source);
  const sampleRow = 602;
  for (let y = 450; y < sampleRow; y++) {
    const ramp = Math.max(0, (y - 568) / (sampleRow - 568));
    const blend = ramp * ramp * (3 - 2 * ramp);
    const shadow = .72 + .28 * (y - 450) / (sampleRow - 450);
    for (let x = 420; x <= 710; x++) {
      const xSample = Math.max(446, Math.min(686, x));
      const offset = (y * size.width + x) * 4;
      const paint = (1 - blend) * coverage[offset + 3] / 255;
      for (let channel = 0; channel < 3; channel++) {
        let average = 0;
        for (let dx = -4; dx <= 4; dx++) {
          average += source[(sampleRow * size.width + xSample + dx) * 4 + channel];
        }
        result[offset + channel] = Math.round(average / 9 * shadow * paint + source[offset + channel] * (1 - paint));
      }
    }
  }
  return result;
}

async function build() {
  const [neutral, bald, blank, expressions] = await Promise.all([
    plate('neutral'), plate('scalp and chest underpaint'), plate('blank face underpaint'), plate('expressions'),
  ]);
  const hairOpacity = i => bald[i + 3] <= 10 ? 1 :
    Math.min(1, Math.max(0, (bald[i] - neutral[i] - 24) / 31)) * (neutral[i] < 176 ? 1 : 0);
  const metalOpacity = i => Math.min(1, Math.max(0, (channelDelta(neutral, bald, i) - 11) / 22));
  const hair = folder('Front_Hair', await Promise.all([
    layer('Fringe_R', neutral, shape(hairOutlines.fringeR), { modify: hairOpacity }),
    layer('Fringe_L', neutral, shape(hairOutlines.fringeL), { modify: hairOpacity }),
    layer('Crown_and_Hairline', neutral, shape(hairOutlines.cap), { modify: hairOpacity }),
  ]));
  const backHair = folder('Back_Hair', await Promise.all([
    layer('Ponytail', neutral, shape(hairOutlines.tail), { modify: hairOpacity }),
    layer('Back_Hair_Cap', neutral, shape(hairOutlines.back), { modify: hairOpacity }),
  ]));
  const face = await layer('Face_Skin_and_Beard', blank, shape(faceOutline));
  const ears = [
    folder('Ear_R', [await layer('Ear_Skin_R', blank, shape('M364 315 L431 312 L451 401 L435 447 L370 439 Z'))]),
    folder('Ear_L', [await layer('Ear_Skin_L', blank, shape('M683 312 L747 310 L758 433 L687 446 L673 412 Z'))]),
  ];
  const neckShading = 'M432 458 C477 470 518 480 550 483 C593 482 649 471 692 457 L708 563 C701 608 693 661 672 707 C655 783 616 842 568 920 C532 861 482 806 459 745 C445 702 429 631 423 591 C420 556 428 510 432 458Z';
  const neck = folder('Neck', [await layer('Neck_and_Chest_Underpaint', await paintBehindJaw(blank), shape(neckShading))]);
  const faceCover = 'M428 468 L679 468 L684 508 L705 552 C707 613 682 694 663 739 C644 794 608 866 567 915 C532 864 486 797 463 739 C448 704 428 631 419 588 L417 544 Z';
  const clothes = 'M176 629 L352 584 L435 486 L691 486 L771 575 L929 631 L935 1050 L899 1216 L932 1402 H186 L217 1220 L192 1029 Z';
  const dress = folder('Body', [
    await layer('Shirt_and_Waistcoat', blank, shape(clothes), { exclude: shape(faceCover) }),
    await layer('Sleeve_R', blank, shape('M0 637 H245 L242 810 L203 1030 L244 1399 H0Z')),
    await layer('Sleeve_L', blank, shape('M886 631 H1122 V1402 H867 L887 1252 L916 1030 L894 831Z')),
  ]);
  const chain = '<path d="M441 561 C409 586 441 646 462 682 C493 731 531 759 568 782 C606 758 645 726 672 681 C700 638 724 583 697 561" width="18" fill="none" stroke="white" stroke-width="19" stroke-linecap="round"/>';
  const jewelry = folder('Necklace', await Promise.all([
    layer('Pendant', neutral, shape('M551 762 L584 766 L596 790 L591 852 L547 855 L542 804 Z'), { modify: metalOpacity }),
    layer('Chain', neutral, chain, { modify: metalOpacity }),
  ]));

  const mouthAperture = 'M512 474 C530 463 550 462 564 463 C585 461 607 464 619 473 C619 490 593 517 566 519 C544 520 522 497 512 481 Z';
  const mouth = folder('Mouth', [
    await layer('Neutral_Lips', bald, shape('M502 472 C516 465 541 466 554 466 C567 466 584 467 596 465 C610 464 619 464 629 469 L626 484 C615 492 595 494 566 496 C545 496 517 493 505 485 Z')),
    await layer('Open_Lips_and_Liner', expressions, shape('M503 473 C519 457 550 455 573 456 C595 457 612 462 624 468 L624 483 C612 506 593 523 566 525 C540 524 516 507 505 486 Z'), { hidden: true }),
    await layer('Upper_Teeth', expressions, shape('M520 468 C543 462 584 460 613 469 L607 476 C581 481 546 481 526 477 Z'), { hidden: true }),
    await layer('Tongue', expressions, shape('M528 490 C546 477 587 481 607 493 C597 508 575 517 565 515 C549 513 535 504 528 490 Z'), { hidden: true }),
    await layer('Mouth_Interior', expressions, shape(mouthAperture), { hidden: true }),
  ]);
  const eye = await Promise.all(eyes.map(spec => eyeParts(bald, expressions, spec)));
  const children = [
    hair, ...eye.map(item => item.brow), ...eye.map(item => item.eye), mouth,
    folder('Face', [face]), ...ears, jewelry, neck, dress, backHair,
  ];
  const composite = await compose(children);
  const document = { width: canvas.width, height: canvas.height, bitsPerChannel: 8, colorMode: 3, children,
    imageData: { ...canvas, data: new Uint8ClampedArray(composite) } };
  await fs.mkdir(output, { recursive: true });
  const psdFile = path.join(output, 'Ember Kettle - Cubism source.psd');
  await fs.writeFile(psdFile, writePsdBuffer(document, { trimImageData: true }));
  const importFile = path.join(output, 'Ember Kettle - Cubism import.psd');
  const toCubismOrder = nodes => nodes.slice().reverse().map(node => node.children
    ? { ...node, children: toCubismOrder(node.children) }
    : node);
  await fs.writeFile(importFile, writePsdBuffer({ ...document, children: toCubismOrder(children) }, { trimImageData: true }));
  await sharp(composite, { raw: { ...canvas, channels: 4 } }).png()
    .toFile(path.join(output, 'Ember Kettle - layered preview.png'));
  const decoded = readPsd(await fs.readFile(psdFile), { useImageData: true, skipCompositeImageData: true,
    skipThumbnail: true, throwForMissingFeatures: true });
  const parts = flatten(decoded.children);
  const manifest = {
    canvas, layerCount: parts.length,
    groups: decoded.children.map(group => group.name),
    hiddenLayers: parts.filter(layer => layer.hidden).map(layer => layer.name),
    clipping: [...clipMasks.entries()],
  };
  if (new Set(parts.map(part => part.name)).size !== parts.length || parts.some(part => !part.imageData?.width)) {
    throw new Error('The PSD round trip lost a layer.');
  }
  await fs.writeFile(path.join(output, 'layers.json'), JSON.stringify(manifest, null, 2));
  console.log('Verified PSD with ' + manifest.layerCount + ' layers on a ' + canvas.width + ' × ' + canvas.height + ' canvas.');
}

function flatten(nodes) {
  return nodes.flatMap(node => node.children ? flatten(node.children) : [node]);
}

async function compose(nodes) {
  const flat = flatten(nodes);
  const byName = new Map(flat.map(part => [part.name, part]));
  const draws = [];
  for (const part of flat.slice().reverse()) {
    if (part.hidden) continue;
    const { width, height, data } = part.imageData;
    const rendered = Buffer.from(data);
    const clipping = clipMasks.get(part.name);
    if (clipping) {
      const base = byName.get(clipping);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const fromX = part.left + x - base.left;
          const fromY = part.top + y - base.top;
          const i = (y * width + x) * 4 + 3;
          const within = fromX >= 0 && fromX < base.imageData.width && fromY >= 0 && fromY < base.imageData.height;
          const alpha = within ? base.imageData.data[(fromY * base.imageData.width + fromX) * 4 + 3] / 255 : 0;
          rendered[i] = Math.round(rendered[i] * alpha);
        }
      }
    }
    draws.push({ input: rendered, raw: { width, height, channels: 4 }, left: part.left, top: part.top });
  }
  return sharp({ create: { ...canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(draws).raw().toBuffer();
}

build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
