import { deflateSync } from 'node:zlib';
import type { Page } from '@playwright/test';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function grayPng(
  value: number,
  width: number,
  height: number,
  alpha?: number,
): Buffer {
  const pixel = alpha === undefined ? [value] : [value, alpha];
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = alpha === undefined ? 0 : 4;
  const stride = width * pixel.length + 1;
  const rows = Buffer.alloc(stride * height);
  for (let row = 0; row < height; row++) {
    for (let x = 0; x < width; x++) {
      rows.set(pixel, row * stride + 1 + x * pixel.length);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function rgbPng(
  width: number,
  height: number,
  color: (x: number, y: number) => readonly [number, number, number],
): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = width * 3 + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rows.set(color(x, y), y * stride + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const DISK_COLORS = [
  [230, 60, 50],
  [60, 200, 90],
  [60, 110, 240],
  [240, 210, 60],
  [255, 255, 255],
] as const;

export function detailPng(width: number, height: number): Buffer {
  return rgbPng(width, height, (x, y) => {
    if (y > height - 180 && x < 480) return x % 2 ? [255, 255, 255] : [0, 0, 0];
    const cellX = Math.floor(x / 240);
    const cellY = Math.floor(y / 240);
    const dx = (x % 240) - 120;
    const dy = (y % 240) - 120;
    const distance = Math.hypot(dx, dy);
    if (distance < 48) {
      return DISK_COLORS[(cellX + cellY) % DISK_COLORS.length] ?? [0, 0, 0];
    }
    if (Math.hypot(dx - 80, dy + 80) < 5) return [255, 255, 255];
    if (x % 96 < 2 || y % 96 < 2) return [200, 200, 200];
    const ramp = Math.round((x / width) * 60);
    return [ramp, ramp, ramp + 10];
  });
}

export function blinkingGif(hundredthsPerFrame = 20): Buffer {
  const frame = (pixel: number) => [
    0x21,
    0xf9,
    0x04,
    0x00,
    hundredthsPerFrame & 0xff,
    hundredthsPerFrame >> 8,
    0x00,
    0x00,
    0x2c,
    0,
    0,
    0,
    0,
    1,
    0,
    1,
    0,
    0x00,
    0x02,
    0x02,
    pixel === 0 ? 0x44 : 0x4c,
    0x01,
    0x00,
  ];
  return Buffer.from([
    ...Buffer.from('GIF89a', 'ascii'),
    1,
    0,
    1,
    0,
    0xf0,
    0,
    0,
    0,
    0,
    0,
    255,
    255,
    255,
    0x21,
    0xff,
    0x0b,
    ...Buffer.from('NETSCAPE2.0', 'ascii'),
    0x03,
    0x01,
    0,
    0,
    0,
    ...frame(0),
    ...frame(1),
    0x3b,
  ]);
}

const VIDEO_TYPES = {
  webm: 'video/webm;codecs=vp8',
  mp4: 'video/mp4;codecs=avc1.42E01E',
} as const;

const warmed = new WeakMap<Page, Set<keyof typeof VIDEO_TYPES>>();

export async function grayVideo(
  page: Page,
  value: number,
  format: keyof typeof VIDEO_TYPES = 'webm',
): Promise<Buffer> {
  const done = warmed.get(page) ?? new Set();
  warmed.set(page, done);
  if (!done.has(format)) {
    await recordGray(page, value, VIDEO_TYPES[format]);
    done.add(format);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const recorded = await recordGray(page, value, VIDEO_TYPES[format]);
    if (recorded.length > 500) return recorded;
  }
  throw new Error('The page recorded no video frames.');
}

export const GRAY_VIDEO_SECONDS = 1.5;
export const GRAY_VIDEO_FPS = 30;

async function recordGray(
  page: Page,
  value: number,
  mimeType: string,
): Promise<Buffer> {
  const bytes = await page.evaluate(
    async ({ gray, mimeType, seconds, fps }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No 2D context.');
      let tick = 0;
      const paint = () => {
        const level = String(gray);
        context.fillStyle = `rgb(${level}, ${level}, ${level})`;
        context.fillRect(0, 0, 160, 90);
        context.fillStyle = tick % 2 ? '#000' : '#fff';
        context.fillRect(tick++ % 160, 0, 1, 1);
      };
      paint();
      const recorder = new MediaRecorder(canvas.captureStream(fps), {
        mimeType,
      });
      const parts: Blob[] = [];
      recorder.ondataavailable = (event) => parts.push(event.data);
      const stopped = new Promise((resolve) => {
        recorder.onstop = resolve;
      });
      const started = new Promise((resolve) => {
        recorder.onstart = resolve;
      });
      const timer = setInterval(paint, 30);
      recorder.start();
      await started;
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      recorder.stop();
      await stopped;
      clearInterval(timer);
      return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
    },
    { gray: value, mimeType, seconds: GRAY_VIDEO_SECONDS, fps: GRAY_VIDEO_FPS },
  );
  return Buffer.from(bytes);
}

export function clickTrackWav(bpm: number, beats: number): Buffer {
  const rate = 48_000;
  const period = Math.round((rate * 60) / bpm);
  const count = period * beats;
  const data = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i++) {
    const t = i % period;
    const value =
      t < 960
        ? Math.sin((2 * Math.PI * 100 * t) / rate) * Math.exp(-t / 300) * 0.9
        : 0;
    data.writeInt16LE(Math.round(value * 32_767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8, 'latin1');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
