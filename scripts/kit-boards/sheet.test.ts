import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { appCss, STYLES, standardTokens } from './sheet.mjs';

describe("the kit boards' style sheet", () => {
  it("sets the theme on the board's root, not on the page", () => {
    const css = appCss();
    expect(css).not.toContain(':root[data-theme');
    expect(css).toContain(".kit[data-theme='contrast']");
  });
});

describe('the Standard tokens', () => {
  it('take the plain block, not the High contrast one that sets them again', () => {
    const tokens = standardTokens(
      ":root { --line: #333; --gap: 4px; --font:\n    Inter,\n    sans-serif; }\n:root[data-theme='contrast'] { --line: #fff; }\n",
    );
    expect(tokens.get('line')).toBe('#333');
    expect(tokens.get('gap')).toBe('4px');
    expect(tokens.get('font')).toBe('Inter, sans-serif');
  });

  it("come first in the app's tokens.css", () => {
    const sheet = readFileSync(path.join(STYLES, 'tokens.css'), 'utf8');
    expect(sheet.indexOf(':root {')).toBeGreaterThanOrEqual(0);
    expect(sheet.indexOf(':root {')).toBeLessThan(
      sheet.indexOf(':root[data-theme'),
    );
    expect(standardTokens().size).toBeGreaterThan(10);
  });
});
