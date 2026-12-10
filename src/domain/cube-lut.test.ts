import { describe, expect, it } from 'vitest';
import { readCube } from './cube-lut';

function identity(size: number, header = ''): string {
  const lines = [header, `LUT_3D_SIZE ${String(size)}`];
  const step = (i: number) => (i / (size - 1)).toFixed(6);
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++)
        lines.push(`${step(r)} ${step(g)} ${step(b)}`);
    }
  }
  return lines.join('\n');
}

describe('reading a .cube table', () => {
  it('reads its size and values, red changing fastest', () => {
    const read = readCube(identity(2));
    if (!read.ok) throw new Error(read.reason);
    expect(read.lut.size).toBe(2);
    expect([...read.lut.values.slice(0, 6)]).toEqual([0, 0, 0, 1, 0, 0]);
    expect(read.lut.values).toHaveLength(24);
    expect(read.lut.min).toEqual([0, 0, 0]);
    expect(read.lut.max).toEqual([1, 1, 1]);
  });

  it('skips comments, blank lines and a title, with Windows line ends', () => {
    const text = identity(2, '# made by hand\nTITLE "Warm"\n').replaceAll(
      '\n',
      '\r\n',
    );
    expect(readCube(text).ok).toBe(true);
  });

  it('reads a domain', () => {
    const read = readCube(identity(2, 'DOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2'));
    expect(read.ok && read.lut.max).toEqual([2, 2, 2]);
  });

  it('refuses a table with too few lines', () => {
    const text = identity(3).split('\n').slice(0, -1).join('\n');
    expect(readCube(text)).toEqual({
      ok: false,
      reason: 'The table has 26 lines, not 27.',
    });
  });

  it('refuses a line that is not three numbers', () => {
    for (const line of ['0.5 abc 1', '0 0 0 0', '0 0']) {
      expect(readCube(`${identity(2)}\n${line}`)).toEqual({
        ok: false,
        reason: `A table line is not three numbers: ${line}`,
      });
    }
    expect(readCube(identity(2, 'DOMAIN_MAX 1 1'))).toEqual({
      ok: false,
      reason: 'DOMAIN_MAX needs three numbers.',
    });
  });

  it('reads the largest side, 65', () => {
    const read = readCube(identity(65));
    expect(read.ok && read.lut.size).toBe(65);
  });

  it('refuses a 1D table, no size, a size past 65, and a bad domain', () => {
    expect(readCube('LUT_1D_SIZE 4\n0 0 0')).toEqual({
      ok: false,
      reason: 'Only 3D tables are read (this one is 1D).',
    });
    expect(readCube('0 0 0')).toEqual({
      ok: false,
      reason: 'No LUT_3D_SIZE line.',
    });
    for (const size of ['66', '1', '2.5', 'two']) {
      expect(readCube(`LUT_3D_SIZE ${size}`)).toEqual({
        ok: false,
        reason: 'LUT_3D_SIZE must be 2 to 65.',
      });
    }
    expect(readCube(identity(2, 'DOMAIN_MIN 1 0 0')).ok).toBe(false);
  });

  it('refuses a keyword after the table, and an unknown one', () => {
    expect(readCube(`${identity(2)}\nTITLE "late"`).ok).toBe(false);
    expect(readCube(`LUT_SHAPE 3\n${identity(2)}`)).toEqual({
      ok: false,
      reason: 'Unknown line: LUT_SHAPE.',
    });
  });
});
