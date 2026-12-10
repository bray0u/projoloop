import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { apng, chunksOf } from './apng.mjs';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type: string, data: Buffer) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

function png(width: number, height: number, gray: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width, gray)]);
  const pixels = deflateSync(
    Buffer.concat(Array.from({ length: height }, () => row)),
  );
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', pixels.subarray(0, 4)),
    chunk('IDAT', pixels.subarray(4)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function crcHolds(file: Buffer) {
  let at = 8;
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const body = file.subarray(at + 4, at + 8 + length);
    if (crc32(body) !== file.readUInt32BE(at + 8 + length)) return false;
    at += 12 + length;
  }
  return true;
}

describe('an animated PNG from still frames', () => {
  const file = apng(
    [{ png: png(2, 2, 0) }, { png: png(2, 2, 128) }, { png: png(2, 2, 255) }],
    100,
  );
  const chunks = chunksOf(file);

  it('keeps the first frame as the still picture and adds the others as frame data', () => {
    expect(chunks.map((c) => c.type)).toEqual([
      'IHDR',
      'acTL',
      'fcTL',
      'IDAT',
      'IDAT',
      'fcTL',
      'fdAT',
      'fdAT',
      'fcTL',
      'fdAT',
      'fdAT',
      'IEND',
    ]);
  });

  it('counts the frames, loops forever, and numbers every control and data chunk in order', () => {
    const control = chunks.find((c) => c.type === 'acTL')?.data;
    expect([control?.readUInt32BE(0), control?.readUInt32BE(4)]).toEqual([
      3, 0,
    ]);
    expect(
      chunks
        .filter((c) => c.type === 'fcTL' || c.type === 'fdAT')
        .map((c) => c.data.readUInt32BE(0)),
    ).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('shows each frame for its time, over the whole picture', () => {
    const frame = chunks.find((c) => c.type === 'fcTL')?.data;
    expect([
      frame?.readUInt32BE(4),
      frame?.readUInt32BE(8),
      frame?.readUInt16BE(20),
      frame?.readUInt16BE(22),
    ]).toEqual([2, 2, 100, 1000]);
  });

  it('writes a valid check sum on every chunk', () => {
    expect(crcHolds(file)).toBe(true);
  });

  it('refuses a frame past the first, a moved first frame, an empty list, and a file that is not a PNG', () => {
    expect(() =>
      apng([{ png: png(2, 2, 0) }, { png: png(3, 2, 0) }], 100),
    ).toThrow(/goes past/);
    expect(() =>
      apng([{ png: png(4, 4, 0) }, { png: png(2, 2, 0), x: 3 }], 100),
    ).toThrow(/goes past/);
    expect(() => apng([{ png: png(2, 2, 0), y: 1 }], 100)).toThrow(
      /whole picture/,
    );
    expect(() => apng([], 100)).toThrow(/No frames/);
    expect(() => chunksOf(Buffer.from('nope'))).toThrow(/Not a PNG/);
  });

  it('refuses a frame in another pixel format', () => {
    const color = png(2, 2, 0);
    color.writeUInt8(16, 8 + 8 + 8);
    expect(() => apng([{ png: png(2, 2, 0) }, { png: color }], 100)).toThrow(
      /pixel format/,
    );
  });
});

describe('a frame that covers part of the picture', () => {
  const file = apng(
    [{ png: png(8, 6, 0) }, { png: png(3, 2, 200), x: 4, y: 3 }],
    80,
  );
  const second = chunksOf(file).filter((c) => c.type === 'fcTL')[1]?.data;

  it('sits at its place with its own size', () => {
    expect([
      second?.readUInt32BE(4),
      second?.readUInt32BE(8),
      second?.readUInt32BE(12),
      second?.readUInt32BE(16),
    ]).toEqual([3, 2, 4, 3]);
  });

  it('keeps the size of the first frame for the whole picture', () => {
    const header = chunksOf(file).find((c) => c.type === 'IHDR')?.data;
    expect([header?.readUInt32BE(0), header?.readUInt32BE(4)]).toEqual([8, 6]);
  });
});
