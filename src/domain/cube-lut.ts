export const LARGEST_SIDE = 65;

export interface CubeLut {
  size: number;
  values: Float32Array<ArrayBuffer>;
  min: readonly [number, number, number];
  max: readonly [number, number, number];
}

export type CubeRead =
  { ok: true; lut: CubeLut } | { ok: false; reason: string };

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

function triple(
  words: readonly string[],
): [number, number, number] | undefined {
  if (words.length !== 3 || !words.every((word) => NUMBER.test(word))) {
    return undefined;
  }
  return [Number(words[0]), Number(words[1]), Number(words[2])];
}

interface Header {
  size: number | undefined;
  min: [number, number, number];
  max: [number, number, number];
}

function sized(head: Header, word: string | undefined): string | undefined {
  const size = Number(word);
  if (!Number.isInteger(size) || size < 2 || size > LARGEST_SIDE) {
    return `LUT_3D_SIZE must be 2 to ${String(LARGEST_SIDE)}.`;
  }
  head.size = size;
  return undefined;
}

function keyword(
  head: Header,
  word: string,
  rest: string[],
): string | undefined {
  switch (word) {
    case 'TITLE':
      return undefined;
    case 'LUT_1D_SIZE':
      return 'Only 3D tables are read (this one is 1D).';
    case 'LUT_3D_SIZE':
      return sized(head, rest[0]);
    case 'DOMAIN_MIN':
    case 'DOMAIN_MAX': {
      const range = triple(rest);
      if (!range) return `${word} needs three numbers.`;
      head[word === 'DOMAIN_MIN' ? 'min' : 'max'] = range;
      return undefined;
    }
    default:
      return `Unknown line: ${word}.`;
  }
}

type Lines = { ok: true; head: Header; rows: number[] } | Refused;
type Refused = { ok: false; reason: string };

function linesOf(text: string): Lines {
  const head: Header = { size: undefined, min: [0, 0, 0], max: [1, 1, 1] };
  const rows: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (line === '') continue;
    const words = line.split(/\s+/);
    const first = words[0] ?? '';
    if (NUMBER.test(first)) {
      const row = triple(words);
      if (!row) {
        return {
          ok: false,
          reason: `A table line is not three numbers: ${line}`,
        };
      }
      rows.push(...row);
      continue;
    }
    if (rows.length > 0) {
      return { ok: false, reason: `${first} comes after the table.` };
    }
    const refused = keyword(head, first, words.slice(1));
    if (refused) return { ok: false, reason: refused };
  }
  return { ok: true, head, rows };
}

export function readCube(text: string): CubeRead {
  const lines = linesOf(text);
  if (!lines.ok) return lines;
  const { head, rows } = lines;
  const { size } = head;
  if (size === undefined) return { ok: false, reason: 'No LUT_3D_SIZE line.' };
  if (head.min.some((low, axis) => low >= (head.max[axis] ?? low))) {
    return { ok: false, reason: 'DOMAIN_MIN must be below DOMAIN_MAX.' };
  }
  if (rows.length !== size ** 3 * 3) {
    return {
      ok: false,
      reason: `The table has ${String(rows.length / 3)} lines, not ${String(size ** 3)}.`,
    };
  }
  return {
    ok: true,
    lut: { size, values: new Float32Array(rows), min: head.min, max: head.max },
  };
}
