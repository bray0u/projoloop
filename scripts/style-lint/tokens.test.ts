import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const TOKENS = path.join(
  import.meta.dirname,
  '..',
  '..',
  'src',
  'renderer',
  'styles',
  'tokens.css',
);

const THEME_TOKENS = ['--control-outline', '--line-frame', '--chosen-line'];
const PANELS = ['--surface', '--raised', '--inset'];
const LINE_GROUNDS = [...PANELS, '--surface-inner', '--raised-inner', '--face'];
const LANES = [1, 2, 3, 4, 5, 6].map((n) => `--lane-${String(n)}`);

type Rule = { selectors: string[]; tokens: Map<string, string> };

function rulesOf(css: string): Rule[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((found) => ({
    selectors: String(found[1])
      .split(',')
      .map((selector) => selector.trim()),
    tokens: new Map(
      [...String(found[2]).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
        (declared) => [String(declared[1]), String(declared[2]).trim()],
      ),
    ),
  }));
}

const rules = rulesOf(readFileSync(TOKENS, 'utf8'));
const ruleFor = (selector: string) => {
  const found = rules.find((rule) => rule.selectors.includes(selector));
  if (!found) throw new Error(`tokens.css has no ${selector} rule`);
  return found.tokens;
};
const root = ruleFor(':root');

function color(token: string): string {
  const value = root.get(token) ?? '';
  if (!/^#[\da-f]{6}$/i.test(value))
    throw new Error(`${token} is not a #rrggbb color: "${value}"`);
  return value;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort(
    (a, b) => b - a,
  );
  return (light + 0.05) / (dark + 0.05);
}

const isTheme = (selector: string) =>
  selector.startsWith(':root[data-theme') ||
  selector.startsWith('.theme-sample-');

describe('tokens.css', () => {
  it('computes the WCAG contrast of two colors', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrast('#17191c', '#17191c')).toBe(1);
  });

  it.each(LINE_GROUNDS)('--line-strong stands 3:1 or more on %s', (ground) => {
    expect(
      contrast(color('--line-strong'), color(ground)),
    ).toBeGreaterThanOrEqual(3);
  });

  it.each(LANES.flatMap((lane) => PANELS.map((ground) => [lane, ground])))(
    '%s stands 3:1 or more on %s',
    (lane, ground) => {
      expect(contrast(color(lane), color(ground))).toBeGreaterThanOrEqual(3);
    },
  );

  it('lets a theme block set only the outline, the frame line and the chosen line', () => {
    const themed = rules.filter((rule) => rule.selectors.some(isTheme));
    expect(themed.length).toBeGreaterThan(0);
    for (const rule of themed)
      expect(
        [...rule.tokens.keys()].filter((name) => !THEME_TOKENS.includes(name)),
        rule.selectors.join(', '),
      ).toEqual([]);
  });

  it('resets in the Standard sample every token High contrast sets, to its :root value', () => {
    const contrastSet = ruleFor(":root[data-theme='contrast']");
    const standard = ruleFor('.theme-sample-standard');
    expect(contrastSet.size).toBeGreaterThan(0);
    for (const name of contrastSet.keys())
      expect(standard.get(name), name).toBe(root.get(name));
  });
});
