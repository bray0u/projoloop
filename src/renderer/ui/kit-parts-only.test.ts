import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const root = path.join(__dirname, '..');

const HAND_WRITTEN: Record<string, RegExp> = {
  'a raw <button>': /<button\b/g,
  'a hand-written title': /className="[^"]*\b(panel-head|region-heading)\b/g,
  'a hand-written hint': /<p\b[^<>]*className="(hint|note)\b/g,
  'a hand-written grip': /className="[^"]*\bgrip(?![-\w])/g,
};

const RAW_BUTTONS: Record<string, number> = {
  'app/StartScreen.tsx: a raw <button>': 1,
  'arrange/ArrangeClips.tsx: a raw <button>': 1,
  'arrange/ArrangeTracks.tsx: a raw <button>': 1,
  'color/ColorSetting.tsx: a raw <button>': 1,
  'color/GradientStops.tsx: a raw <button>': 1,
  'scene/inspector/EntryValues.tsx: a raw <button>': 1,
  'scene/inspector/PlaylistEntries.tsx: a raw <button>': 1,
  'timeline/TimelineLanes.tsx: a raw <button>': 1,
};

describe('kit parts only', () => {
  it('no view writes a title, a hint, a grip or a button by hand; the raw buttons only shrink', () => {
    const found: Record<string, number> = {};
    for (const file of walk(root)) {
      if (!file.endsWith('.tsx') || file.includes('.test.')) continue;
      const name = path.relative(root, file).split(path.sep).join('/');
      if (name.startsWith('ui/')) continue;
      const source = readFileSync(file, 'utf8');
      for (const [what, pattern] of Object.entries(HAND_WRITTEN)) {
        const count = [...source.matchAll(pattern)].length;
        if (count > 0) found[`${name}: ${what}`] = count;
      }
    }
    expect(found).toEqual(RAW_BUTTONS);
  });
});
