import { describe, expect, it } from 'vitest';
import { inListBox } from './list-box';

const element = (html: string) => {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return holder.firstElementChild;
};

describe('inListBox', () => {
  it.each([
    '<button role="combobox">One</button>',
    '<button role="option">One</button>',
  ])('is true for a part of a list box: %s', (html) => {
    expect(inListBox(element(html))).toBe(true);
  });

  it.each(['<button>Go</button>', '<div role="listitem"></div>'])(
    'is false elsewhere: %s',
    (html) => {
      expect(inListBox(element(html))).toBe(false);
    },
  );

  it('is false when nothing has the keyboard', () => {
    expect(inListBox(null)).toBe(false);
  });
});
