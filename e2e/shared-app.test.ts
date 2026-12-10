import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SPECS_WITH_THEIR_OWN_APP: Record<string, string> = {
  'disk-load': 'a measure with its own data folder and Windows counters',
  'effect-look': 'a measure with its own report folder and data',
  link: 'Link settings, and a Link stand-in process beside the app',
  'midi-clock': 'a stand-in Web MIDI port installed before the page loads',
  presets: 'reads the presets saved in its data folder',
  projects: 'quits, reopens, crashes and reads the recent list',
  'render-quality': 'reads the settings file after the app closed',
  stress: 'a measure with GPU switches',
  'system-audio': 'no fake media switches, real permission checks',
  theme: 'a first start, and a theme kept between starts',
};

async function specs(): Promise<Map<string, string>> {
  const folder = import.meta.dirname;
  const names = (await readdir(folder)).filter((name) =>
    name.endsWith('.spec.ts'),
  );
  return new Map(
    await Promise.all(
      names.map(
        async (name) =>
          [
            name.replace(/\.spec\.ts$/, ''),
            await readFile(path.join(folder, name), 'utf8'),
          ] as const,
      ),
    ),
  );
}

describe('the specs share one app per file', () => {
  it('starts an app only through the shared app, unless the spec is listed', async () => {
    const found = await specs();
    const launching = [...found]
      .filter(([, text]) => /\blaunch\(/.test(text))
      .map(([name]) => name)
      .sort();
    expect(launching).toEqual(Object.keys(SPECS_WITH_THEIR_OWN_APP).sort());
  });

  it('takes test from the shared app in every other spec', async () => {
    const found = await specs();
    const elsewhere = [...found]
      .filter(([name]) => !(name in SPECS_WITH_THEIR_OWN_APP))
      .filter(
        ([, text]) =>
          !/import \{[^}]*\btest\b[^}]*\} from '\.\/shared-app';/.test(text),
      )
      .map(([name]) => name);
    expect(elsewhere).toEqual([]);
  });
});
