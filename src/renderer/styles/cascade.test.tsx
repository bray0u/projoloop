import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const STYLES = import.meta.dirname;

function drawn(sheets: string[], markup: string, theme = 'standard') {
  document.documentElement.dataset.theme = theme;
  const style = document.createElement('style');
  style.textContent = ['tokens.css', ...sheets]
    .map((sheet) => readFileSync(path.join(STYLES, sheet), 'utf8'))
    .join('\n');
  document.head.append(style);
  document.body.innerHTML = markup;
}

const styleOf = (selector: string) =>
  getComputedStyle(document.querySelector(selector)!);

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  delete document.documentElement.dataset.theme;
});

describe('the kit and the views, cascaded', () => {
  it.each(['standard', 'contrast'])(
    'Blackout in the On Air tray keeps its left edge in the danger color (%s)',
    (theme) => {
      drawn(
        ['kit/buttons.css', 'kit/trays.css', 'views/on-air.css'],
        [
          '<div class="tray joined on-air-status">',
          '<button class="btn on-air-control">On Air</button>',
          '<button class="btn blackout-control">Blackout</button>',
          '</div>',
        ].join(''),
        theme,
      );
      expect(styleOf('.blackout-control').borderLeftColor).toBe('#ff8a80');
    },
  );

  it.each(['.clip', '.running-pin'])(
    'hides a hidden %s, whose view sets a display of its own',
    (part) => {
      drawn(
        ['kit/base.css', 'views/arrange.css'],
        `<div class="running-frame"><div class="${part.slice(1)}" hidden></div></div>`,
      );
      expect(styleOf(part).display).toBe('none');
    },
  );
});
