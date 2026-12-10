import { oscAddressSchema } from './definitions/controls';
import type { OscMessage } from './osc';

const BUNDLE = '#bundle';
const MAX_DEPTH = 8;

interface Cursor {
  view: DataView;
  at: number;
}

function readString(cursor: Cursor): string {
  const { view } = cursor;
  let end = cursor.at;
  while (view.getUint8(end) !== 0) end++;
  let word = '';
  for (let at = cursor.at; at < end; at++) {
    word += String.fromCharCode(view.getUint8(at));
  }
  cursor.at += Math.ceil((end - cursor.at + 1) / 4) * 4;
  if (cursor.at > view.byteLength) throw new RangeError('cut short');
  return word;
}

const NUMBERS: Record<string, (view: DataView, at: number) => number> = {
  i: (view, at) => view.getInt32(at),
  f: (view, at) => view.getFloat32(at),
  d: (view, at) => view.getFloat64(at),
  h: (view, at) => Number(view.getBigInt64(at)),
};

function press(address: string, value: number): OscMessage {
  return { address, value, button: true };
}

function firstValue(
  address: string,
  tags: string,
  cursor: Cursor,
): OscMessage[] {
  const tag = tags.slice(1, 2);
  switch (tag) {
    case '':
    case 'I':
      return [press(address, 1), press(address, 0)];
    case 'T':
      return [press(address, 1)];
    case 'F':
      return [press(address, 0)];
    default: {
      const read = NUMBERS[tag];
      if (!read) return [];
      const value = read(cursor.view, cursor.at);
      return Number.isFinite(value) ? [{ address, value, button: false }] : [];
    }
  }
}

function readMessage(cursor: Cursor): OscMessage[] {
  const address = readString(cursor);
  if (!oscAddressSchema.safeParse(address).success) return [];
  if (cursor.at >= cursor.view.byteLength)
    return firstValue(address, ',', cursor);
  const tags = readString(cursor);
  if (!tags.startsWith(',')) return [];
  return firstValue(address, tags, cursor);
}

function isBundle(view: DataView): boolean {
  if (view.byteLength < 8) return false;
  for (let at = 0; at < BUNDLE.length; at++) {
    if (view.getUint8(at) !== BUNDLE.charCodeAt(at)) return false;
  }
  return view.getUint8(BUNDLE.length) === 0;
}

function readPacket(view: DataView, depth: number): OscMessage[] {
  const cursor: Cursor = { view, at: 0 };
  if (isBundle(view)) {
    if (depth >= MAX_DEPTH) return [];
    cursor.at = 16;
    const found: OscMessage[] = [];
    while (cursor.at < view.byteLength) {
      const size = view.getInt32(cursor.at);
      cursor.at += 4;
      if (cursor.at + size > view.byteLength) {
        throw new RangeError('cut short');
      }
      const inner = new DataView(
        view.buffer,
        view.byteOffset + cursor.at,
        size,
      );
      found.push(...readPacket(inner, depth + 1));
      cursor.at += size;
    }
    return found;
  }
  return readMessage(cursor);
}

export function readOsc(bytes: Uint8Array): OscMessage[] {
  try {
    return readPacket(
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      0,
    );
  } catch {
    return [];
  }
}
