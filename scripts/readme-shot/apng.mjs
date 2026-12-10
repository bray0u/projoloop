import { Buffer } from 'node:buffer';
import { crc32 } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/**
 * @typedef {{ type: string, data: Buffer }} Chunk
 * @typedef {{ png: Buffer, x?: number, y?: number }} Frame
 */

/**
 * @param {Buffer} png
 * @returns {Chunk[]}
 */
export function chunksOf(png) {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG.');
  /** @type {Chunk[]} */
  const chunks = [];
  let at = 8;
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    chunks.push({ type, data: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return chunks;
}

/**
 * @param {string} type
 * @param {Buffer} data
 */
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/** @param {number[]} values */
const words = (values) => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => out.writeUInt32BE(value, index * 4));
  return out;
};

/** @param {Chunk[]} chunks */
const headerOf = (chunks) => {
  const header = chunks.find((c) => c.type === 'IHDR')?.data;
  if (!header) throw new Error('A frame has no header.');
  return header;
};

/**
 * @param {Frame[]} frames
 * @param {number} frameMs
 */
export function apng(frames, frameMs) {
  const parsed = frames.map(({ png, x = 0, y = 0 }) => {
    const chunks = chunksOf(png);
    return { chunks, header: headerOf(chunks), x, y };
  });
  const first = parsed[0];
  if (!first) throw new Error('No frames.');
  const width = first.header.readUInt32BE(0);
  const height = first.header.readUInt32BE(4);
  if (first.x !== 0 || first.y !== 0) {
    throw new Error('The first frame covers the whole picture.');
  }
  for (const frame of parsed) {
    if (!frame.header.subarray(8).equals(first.header.subarray(8))) {
      throw new Error('Every frame needs the same pixel format.');
    }
    if (
      frame.x + frame.header.readUInt32BE(0) > width ||
      frame.y + frame.header.readUInt32BE(4) > height
    ) {
      throw new Error('A frame goes past the first frame.');
    }
  }
  let sequence = 0;
  /** @type {Buffer[]} */
  const out = [
    SIGNATURE,
    chunk('IHDR', first.header),
    chunk('acTL', words([frames.length, 0])),
  ];
  parsed.forEach((frame, index) => {
    const control = Buffer.alloc(26);
    words([
      sequence,
      frame.header.readUInt32BE(0),
      frame.header.readUInt32BE(4),
      frame.x,
      frame.y,
    ]).copy(control, 0);
    control.writeUInt16BE(frameMs, 20);
    control.writeUInt16BE(1000, 22);
    out.push(chunk('fcTL', control));
    sequence += 1;
    for (const { data } of frame.chunks.filter((c) => c.type === 'IDAT')) {
      if (index === 0) {
        out.push(chunk('IDAT', data));
      } else {
        out.push(chunk('fdAT', Buffer.concat([words([sequence]), data])));
        sequence += 1;
      }
    }
  });
  out.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(out);
}
