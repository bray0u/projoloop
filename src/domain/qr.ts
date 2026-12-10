export type QrCode = boolean[][];

interface Version {
  data: number;
  ec: number;
  blocks: number;
}

const VERSIONS: readonly Version[] = [
  { data: 16, ec: 10, blocks: 1 },
  { data: 28, ec: 16, blocks: 1 },
  { data: 44, ec: 26, blocks: 1 },
  { data: 32, ec: 18, blocks: 2 },
  { data: 43, ec: 24, blocks: 2 },
  { data: 27, ec: 16, blocks: 4 },
];

const HEAD_BITS = 12;
const MASKS = 8;

function utf8(text: string): number[] {
  const bytes: number[] = [];
  const escaped = encodeURIComponent(text);
  for (let at = 0; at < escaped.length; at += 1) {
    if (escaped[at] === '%') {
      bytes.push(parseInt(escaped.slice(at + 1, at + 3), 16));
      at += 2;
    } else {
      bytes.push(escaped.charCodeAt(at));
    }
  }
  return bytes;
}

function dataCodewords(bytes: readonly number[], capacity: number): number[] {
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit -= 1)
      bits.push((value >> bit) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const byte of bytes) push(byte, 8);
  push(0, 4);
  const words: number[] = [];
  for (let at = 0; at < bits.length; at += 8) {
    words.push(bits.slice(at, at + 8).reduce((word, bit) => word * 2 + bit, 0));
  }
  for (let pad = 0xec; words.length < capacity; pad ^= 0xec ^ 0x11) {
    words.push(pad);
  }
  return words;
}

function fieldProduct(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >> 7) * 0x11d);
    product ^= ((b >> bit) & 1) * a;
  }
  return product;
}

function divisor(degree: number): number[] {
  const terms = Array<number>(degree).fill(0);
  terms[degree - 1] = 1;
  let root = 1;
  for (let step = 0; step < degree; step += 1) {
    for (let at = 0; at < degree; at += 1) {
      terms[at] = fieldProduct(terms[at] ?? 0, root) ^ (terms[at + 1] ?? 0);
    }
    root = fieldProduct(root, 2);
  }
  return terms;
}

function errorCorrection(data: readonly number[], degree: number): number[] {
  const terms = divisor(degree);
  const rest = Array<number>(degree).fill(0);
  for (const word of data) {
    const factor = word ^ (rest.shift() ?? 0);
    rest.push(0);
    terms.forEach((term, at) => {
      rest[at] = (rest[at] ?? 0) ^ fieldProduct(term, factor);
    });
  }
  return rest;
}

function allCodewords(data: readonly number[], version: Version): number[] {
  const blocks = Array.from({ length: version.blocks }, (_, block) =>
    data.slice(block * version.data, (block + 1) * version.data),
  );
  const corrections = blocks.map((block) => errorCorrection(block, version.ec));
  const interleaved = (rows: readonly number[][], length: number) =>
    Array.from({ length }, (_, at) => rows.map((row) => row[at] ?? 0)).flat();
  return [
    ...interleaved(blocks, version.data),
    ...interleaved(corrections, version.ec),
  ];
}

interface Grid {
  size: number;
  dark: boolean[][];
  fixed: boolean[][];
}

function emptyGrid(size: number): Grid {
  const rows = () =>
    Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  return { size, dark: rows(), fixed: rows() };
}

function setFixed(grid: Grid, x: number, y: number, dark: boolean): void {
  const row = grid.dark[y];
  const fixed = grid.fixed[y];
  if (!row || !fixed || x < 0 || x >= grid.size) return;
  row[x] = dark;
  fixed[x] = true;
}

function drawFinder(grid: Grid, cx: number, cy: number): void {
  for (let dy = -4; dy <= 4; dy += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      const ring = Math.max(Math.abs(dx), Math.abs(dy));
      setFixed(grid, cx + dx, cy + dy, ring !== 2 && ring !== 4);
    }
  }
}

function drawAlignment(grid: Grid, cx: number, cy: number): void {
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      setFixed(
        grid,
        cx + dx,
        cy + dy,
        Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
      );
    }
  }
}

function formatBits(mask: number): number {
  let rest = mask;
  for (let step = 0; step < 10; step += 1) {
    rest = (rest << 1) ^ ((rest >> 9) * 0x537);
  }
  return ((mask << 10) | rest) ^ 0x5412;
}

function drawFormat(grid: Grid, mask: number): void {
  const { size } = grid;
  const bits = formatBits(mask);
  const bit = (at: number) => ((bits >> at) & 1) === 1;
  for (let at = 0; at <= 5; at += 1) setFixed(grid, 8, at, bit(at));
  setFixed(grid, 8, 7, bit(6));
  setFixed(grid, 8, 8, bit(7));
  setFixed(grid, 7, 8, bit(8));
  for (let at = 9; at < 15; at += 1) setFixed(grid, 14 - at, 8, bit(at));
  for (let at = 0; at < 8; at += 1) setFixed(grid, size - 1 - at, 8, bit(at));
  for (let at = 8; at < 15; at += 1) setFixed(grid, 8, size - 15 + at, bit(at));
  setFixed(grid, 8, size - 8, true);
}

function drawFixed(grid: Grid, version: number): void {
  const { size } = grid;
  for (let at = 0; at < size; at += 1) {
    setFixed(grid, 6, at, at % 2 === 0);
    setFixed(grid, at, 6, at % 2 === 0);
  }
  drawFinder(grid, 3, 3);
  drawFinder(grid, size - 4, 3);
  drawFinder(grid, 3, size - 4);
  if (version > 1) drawAlignment(grid, size - 7, size - 7);
  drawFormat(grid, 0);
}

const bitAt = (codewords: readonly number[], at: number) =>
  (((codewords[at >> 3] ?? 0) >> (7 - (at & 7))) & 1) === 1;

function drawData(grid: Grid, codewords: readonly number[]): void {
  const { size } = grid;
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
        const row = grid.dark[y];
        if (!row || grid.fixed[y]?.[x]) continue;
        row[x] = bitAt(codewords, at);
        at += 1;
      }
    }
  }
}

const MASK_RULES: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function masked(grid: Grid, mask: number): Grid {
  const rule = MASK_RULES[mask] ?? (() => false);
  const made: Grid = {
    size: grid.size,
    fixed: grid.fixed,
    dark: grid.dark.map((row, y) =>
      row.map((dark, x) => (grid.fixed[y]?.[x] ? dark : dark !== rule(x, y))),
    ),
  };
  drawFormat(made, mask);
  return made;
}

const FINDER_LIKE = [
  [true, false, true, true, true, false, true, false, false, false, false],
  [false, false, false, false, true, false, true, true, true, false, true],
];

function linePenalty(line: readonly boolean[]): number {
  let penalty = 0;
  let run = 1;
  for (let at = 1; at <= line.length; at += 1) {
    if (at < line.length && line[at] === line[at - 1]) {
      run += 1;
      continue;
    }
    if (run >= 5) penalty += run - 2;
    run = 1;
  }
  for (let at = 0; at + 11 <= line.length; at += 1) {
    if (
      FINDER_LIKE.some((shape) =>
        shape.every((dark, step) => line[at + step] === dark),
      )
    ) {
      penalty += 40;
    }
  }
  return penalty;
}

function penaltyOf(dark: QrCode): number {
  const size = dark.length;
  const columns = dark.map((_, x) => dark.map((row) => row[x] ?? false));
  let penalty = 0;
  for (const line of [...dark, ...columns]) penalty += linePenalty(line);
  let count = 0;
  dark.forEach((row, y) => {
    row.forEach((module, x) => {
      if (module) count += 1;
      const below = dark[y + 1];
      if (
        below &&
        x + 1 < size &&
        module === row[x + 1] &&
        module === below[x] &&
        module === below[x + 1]
      ) {
        penalty += 3;
      }
    });
  });
  const percent = (count * 100) / (size * size);
  return penalty + Math.floor(Math.abs(percent - 50) / 5) * 10;
}

export function qrCode(text: string): QrCode | undefined {
  const bytes = utf8(text);
  const index = VERSIONS.findIndex(
    (version) =>
      bytes.length * 8 + HEAD_BITS <= version.data * version.blocks * 8,
  );
  const version = VERSIONS[index];
  if (!version) return undefined;
  const grid = emptyGrid(17 + (index + 1) * 4);
  drawFixed(grid, index + 1);
  drawData(
    grid,
    allCodewords(dataCodewords(bytes, version.data * version.blocks), version),
  );
  let best: QrCode | undefined;
  let lowest = Infinity;
  for (let mask = 0; mask < MASKS; mask += 1) {
    const { dark } = masked(grid, mask);
    const penalty = penaltyOf(dark);
    if (penalty < lowest) {
      lowest = penalty;
      best = dark;
    }
  }
  return best;
}
