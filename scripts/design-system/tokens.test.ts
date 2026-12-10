import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { themeBlocks } from './tokens.mjs';

const tokensCss = readFileSync(
  path.join(import.meta.dirname, '../../src/renderer/styles/tokens.css'),
  'utf8',
);

describe('themeBlocks', () => {
  it("copies the app's theme samples whole, each resetting what the contrast theme changes", () => {
    const blocks = themeBlocks(tokensCss);
    expect(tokensCss).toContain(blocks);
    const contrast = blocks.slice(0, blocks.indexOf('.theme-sample-standard'));
    const standard = blocks.slice(blocks.indexOf('.theme-sample-standard'));
    expect(contrast).toMatch(
      /^:root\[data-theme='contrast'\],\n\.theme-sample-contrast \{/,
    );
    expect(standard).toMatch(/\}$/);
    const changed = [...contrast.matchAll(/--([\w-]+):/g)].map(
      (found) => found[1],
    );
    expect(changed.length).toBeGreaterThan(0);
    for (const name of changed)
      expect(standard).toContain(`--${String(name)}:`);
  });

  it('takes the samples from the very start of a sheet', () => {
    const sheet =
      ":root[data-theme='contrast'],\n.theme-sample-contrast {\n  --a: 1;\n}\n\n.theme-sample-standard {\n  --a: 0;\n}";
    expect(themeBlocks(`${sheet}\n\n.after {\n}\n`)).toBe(sheet);
  });

  it('refuses a sheet without the theme samples', () => {
    expect(() => themeBlocks(':root {\n  --bg: #000;\n}\n')).toThrow(
      'tokens.css has changed',
    );
    expect(() =>
      themeBlocks(
        ":root[data-theme='contrast'],\n.theme-sample-contrast {\n}\n",
      ),
    ).toThrow('tokens.css has changed');
  });
});
