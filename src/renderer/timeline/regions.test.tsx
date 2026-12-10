import { describe, expect, it } from 'vitest';
import { focusRegion, nextRegion, type Region } from './regions';

function page(regions: readonly Region[], bare: readonly Region[] = []) {
  document.body.innerHTML = '';
  const elements = new Map<Region, HTMLElement>();
  for (const region of regions) {
    const box = document.createElement('div');
    box.tabIndex = -1;
    if (!bare.includes(region)) {
      box.append(document.createElement('button'));
    }
    document.body.append(box);
    elements.set(region, box);
  }
  const button = (region: Region) => elements.get(region)!.firstElementChild;
  return { elements, button };
}

describe('nextRegion', () => {
  it('goes to the region after the one holding focus, and wraps', () => {
    const { elements, button } = page([
      'toolbar',
      'lanes',
      'canvas',
      'add',
      'inspector',
    ]);
    expect(nextRegion(elements, button('toolbar'), false)).toBe('lanes');
    expect(nextRegion(elements, button('add'), false)).toBe('inspector');
    expect(nextRegion(elements, button('inspector'), false)).toBe('toolbar');
    expect(nextRegion(elements, button('toolbar'), true)).toBe('inspector');
    expect(nextRegion(elements, button('canvas'), true)).toBe('lanes');
  });

  it('skips a region that is not on the page', () => {
    const { elements, button } = page(['toolbar', 'add']);
    expect(nextRegion(elements, button('toolbar'), false)).toBe('add');
    expect(nextRegion(elements, button('toolbar'), true)).toBe('add');
    expect(nextRegion(elements, button('add'), false)).toBe('toolbar');
  });

  it('starts at the first region when the focus is in none', () => {
    const { elements } = page(['lanes', 'canvas']);
    expect(nextRegion(elements, document.body, false)).toBe('lanes');
    expect(nextRegion(elements, null, true)).toBe('canvas');
  });

  it('is none with no region on the page', () => {
    expect(nextRegion(new Map(), document.body, false)).toBeUndefined();
  });
});

describe('focusRegion', () => {
  it('focuses the region’s first control, else the region itself', () => {
    const { elements, button } = page(['toolbar', 'lanes'], ['lanes']);
    focusRegion(elements, 'toolbar');
    expect(button('toolbar')).toHaveFocus();
    focusRegion(elements, 'lanes');
    expect(elements.get('lanes')).toHaveFocus();
  });

  it('does nothing for a region that is not on the page', () => {
    const { elements, button } = page(['toolbar']);
    focusRegion(elements, 'toolbar');
    expect(() => {
      focusRegion(elements, 'inspector');
    }).not.toThrow();
    expect(button('toolbar')).toHaveFocus();
  });
});
