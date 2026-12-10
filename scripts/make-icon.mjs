import { Buffer } from 'node:buffer';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { _electron } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '..');
const folder = path.join(root, 'assets/icon');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

/** @param {{ size: number; png: Buffer }[]} images */
function icoOf(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const at = 6 + 16 * index;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

const svg = await readFile(path.join(folder, 'projoloop.svg'), 'utf8');
const app = await _electron.launch({
  args: [path.join(root, 'scripts/kit-boards/window.mjs')],
});
const page = await app.firstWindow();
const pngs = await page.evaluate(
  async ({ source, sizes }) => {
    const image = new Image();
    image.src = `data:image/svg+xml;base64,${btoa(source)}`;
    await image.decode();
    return sizes.map((size) => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, size, size);
      return canvas.toDataURL('image/png').split(',')[1];
    });
  },
  { source: svg, sizes: SIZES },
);
await app.close();
const images = SIZES.map((size, index) => ({
  size,
  png: Buffer.from(pngs[index], 'base64'),
}));
await writeFile(path.join(folder, 'projoloop.ico'), icoOf(images));
console.log(`projoloop.ico: ${SIZES.join(', ')} px`);
