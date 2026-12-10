import { describe, expect, it } from 'vitest';
import { edgeClass, firstRowLength, lastSpan, partEdges } from './slab';

describe('partEdges', () => {
  it('puts every side of a lone part on the slab’s edge', () => {
    expect(partEdges(0, 1, 1)).toEqual({
      top: true,
      right: true,
      bottom: true,
      left: true,
    });
  });

  it('knows the ends and the middle of one row', () => {
    expect(edgeClass(partEdges(0, 4, 4))).toBe('edge-t edge-b edge-l');
    expect(edgeClass(partEdges(1, 4, 4))).toBe('edge-t edge-b');
    expect(edgeClass(partEdges(3, 4, 4))).toBe('edge-t edge-r edge-b');
  });

  it('knows the corners of a full grid', () => {
    expect(edgeClass(partEdges(0, 4, 2))).toBe('edge-t edge-l');
    expect(edgeClass(partEdges(1, 4, 2))).toBe('edge-t edge-r');
    expect(edgeClass(partEdges(2, 4, 2))).toBe('edge-b edge-l');
    expect(edgeClass(partEdges(3, 4, 2))).toBe('edge-r edge-b');
  });

  it('closes the parts around the hole of an incomplete last row', () => {
    expect(edgeClass(partEdges(1, 3, 2))).toBe('edge-t edge-r edge-b');
    expect(edgeClass(partEdges(2, 3, 2))).toBe('edge-r edge-b edge-l');
  });

  it('takes a column count it cannot use as one row', () => {
    expect(edgeClass(partEdges(1, 2, 0))).toBe('edge-t edge-r edge-b');
    expect(edgeClass(partEdges(0, 2, 5))).toBe('edge-t edge-b edge-l');
  });
});

describe('firstRowLength', () => {
  it('counts the parts that share the first one’s line', () => {
    expect(firstRowLength([10, 10, 10, 84, 84])).toBe(3);
    expect(firstRowLength([0, 0])).toBe(2);
    expect(firstRowLength([0, 70, 140])).toBe(1);
  });

  it('is one for an empty slab', () => {
    expect(firstRowLength([])).toBe(1);
  });
});

describe('a slab whose last part fills its line', () => {
  it('spans the rest of an incomplete last row', () => {
    expect(lastSpan(3, 2)).toBe(2);
    expect(lastSpan(4, 3)).toBe(3);
    expect(lastSpan(5, 3)).toBe(2);
  });

  it('spans one column when the last row is full, or there is one row', () => {
    expect(lastSpan(4, 2)).toBe(1);
    expect(lastSpan(2, 2)).toBe(1);
    expect(lastSpan(1, 1)).toBe(1);
    expect(lastSpan(2, 0)).toBe(1);
    expect(lastSpan(0, 2)).toBe(1);
  });

  it('leaves no hole: the parts above the last row are not on the bottom edge', () => {
    expect(edgeClass(partEdges(0, 3, 2, true))).toBe('edge-t edge-l');
    expect(edgeClass(partEdges(1, 3, 2, true))).toBe('edge-t edge-r');
    expect(edgeClass(partEdges(2, 3, 2, true))).toBe('edge-r edge-b edge-l');
  });

  it('changes nothing for a full grid or one row', () => {
    expect(edgeClass(partEdges(1, 4, 2, true))).toBe('edge-t edge-r');
    expect(edgeClass(partEdges(3, 4, 2, true))).toBe('edge-r edge-b');
    expect(edgeClass(partEdges(0, 2, 2, true))).toBe('edge-t edge-b edge-l');
  });
});

describe('a slab one column wide', () => {
  it('puts only the first part on top and only the last at the bottom', () => {
    expect(edgeClass(partEdges(0, 2, 1))).toBe('edge-t edge-r edge-l');
    expect(edgeClass(partEdges(1, 2, 1))).toBe('edge-r edge-b edge-l');
  });
});
