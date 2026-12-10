export const NOISE_2D_SIZE = 256;
export const NOISE_3D_SIZE = 32;

export const NOISE_SHIFT = [37, 17] as const;

function bytesFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) & 0xff;
  };
}

export function noise2d(): Uint8Array {
  const size = NOISE_2D_SIZE;
  const next = bytesFrom(0x51ad_e227);
  const data = new Uint8Array(size * size * 4);
  for (let pixel = 0; pixel < size * size; pixel += 1) {
    data[pixel * 4] = next();
    data[pixel * 4 + 2] = next();
  }
  const [dx, dy] = NOISE_SHIFT;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const from =
        (((y - dy + size) % size) * size + ((x - dx + size) % size)) * 4;
      const to = (y * size + x) * 4;
      data.set(data.subarray(from, from + 1), to + 1);
      data.set(data.subarray(from + 2, from + 3), to + 3);
    }
  }
  return data;
}

export function noise3d(): Uint8Array {
  const next = bytesFrom(0x3d_0227);
  return Uint8Array.from({ length: NOISE_3D_SIZE ** 3 * 4 }, next);
}
