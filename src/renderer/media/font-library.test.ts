import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddFontResult } from '../../domain/bridge';
import {
  APP_FONT_FAMILY,
  createFontLibrary,
  fontMissing,
} from './font-library';

const listing =
  (...families: string[]) =>
  () =>
    Promise.resolve(families.map((family) => ({ family })));

describe('the fonts a Text source draws with', () => {
  it('draws the app’s font by its bundled family', async () => {
    const fonts = createFontLibrary({ installed: listing() });
    expect(await fonts.family({ from: 'app' })).toBe(APP_FONT_FAMILY);
  });

  it('names a family that fonts.css bundles', () => {
    const sheet = readFileSync(
      path.join(import.meta.dirname, '..', 'fonts.css'),
      'utf8',
    );
    const bundled = [
      ...sheet.matchAll(/@font-face\s*\{[^}]*?font-family:\s*'?([^;']+)'?;/g),
    ].map((match) => match[1]);
    expect(bundled).toContain(APP_FONT_FAMILY);
  });

  it('lists each installed family once, by name', async () => {
    const fonts = createFontLibrary({
      installed: listing('Verdana', 'Arial', 'Arial'),
    });
    await fonts.family({ from: 'app' });
    await fonts.listed();
    expect(fonts.state.getState().installed).toEqual(['Arial', 'Verdana']);
  });

  it('draws an installed family by its name, a missing one in the app’s font', async () => {
    const fonts = createFontLibrary({ installed: listing('Arial') });
    expect(await fonts.family({ from: 'installed', family: 'Arial' })).toBe(
      'Arial',
    );
    expect(await fonts.family({ from: 'installed', family: 'Gone' })).toBe(
      APP_FONT_FAMILY,
    );
  });

  it.each([
    ['an empty list', listing()],
    ['a refused list', () => Promise.reject(new Error('denied'))],
    ['no way to list', undefined],
  ])('takes %s as unknown, not as every font missing', async (_, installed) => {
    const fonts = createFontLibrary({ installed });
    expect(await fonts.family({ from: 'installed', family: 'Gone' })).toBe(
      'Gone',
    );
    expect(fonts.state.getState().installed).toBeUndefined();
  });

  it('asks for the list once', async () => {
    let asked = 0;
    const fonts = createFontLibrary({
      installed: () => {
        asked++;
        return Promise.resolve([{ family: 'Arial' }]);
      },
    });
    await Promise.all([fonts.listed(), fonts.listed()]);
    expect(asked).toBe(1);
  });
});

function folder(...files: string[]) {
  const held = [...files];
  const loaded: string[] = [];
  let next: AddFontResult = { kind: 'canceled' };
  const fonts = createFontLibrary({
    installed: undefined,
    project: {
      projectFonts: () =>
        Promise.resolve(held.map((file) => ({ file, url: `u/${file}` }))),
      addFont: () => {
        if (next.kind === 'added') held.push(next.file);
        return Promise.resolve(next);
      },
    },
    load: (family, url) => {
      if (url.endsWith('broken.ttf')) return Promise.reject(new Error('bad'));
      loaded.push(`${family} <- ${url}`);
      return Promise.resolve();
    },
  });
  const answers = (result: AddFontResult) => {
    next = result;
  };
  return { fonts, loaded, answers };
}

describe('the fonts of the project’s folder', () => {
  const bebas = { from: 'added', file: 'Bebas.ttf' } as const;

  it('draws an added font under a family of its own, loaded once', async () => {
    const { fonts, loaded } = folder('Bebas.ttf');
    const family = await fonts.family(bebas);
    expect(await fonts.family(bebas)).toBe(family);
    expect(family).not.toBe('Bebas');
    expect(loaded).toEqual([`${family} <- u/Bebas.ttf`]);
  });

  it('draws the app’s font for a file that is not there or cannot load', async () => {
    const { fonts } = folder('broken.ttf');
    expect(await fonts.family(bebas)).toBe(APP_FONT_FAMILY);
    expect(await fonts.family({ from: 'added', file: 'broken.ttf' })).toBe(
      APP_FONT_FAMILY,
    );
    expect(fontMissing(fonts.state.getState(), bebas)).toBe(true);
  });

  it('lists a font once added, and says the texts must draw again', async () => {
    const { fonts, answers } = folder();
    await fonts.listed();
    const before = fonts.state.getState().revision;
    expect(await fonts.add()).toEqual({ kind: 'canceled' });
    expect(fonts.state.getState().revision).toBe(before);
    answers({ kind: 'added', file: 'Bebas.ttf' });
    await fonts.add();
    expect(fonts.state.getState().added).toEqual(['Bebas.ttf']);
    expect(fonts.state.getState().revision).toBeGreaterThan(before);
    expect(await fonts.family(bebas)).not.toBe(APP_FONT_FAMILY);
  });

  it('adds nothing where there is no project folder', async () => {
    const fonts = createFontLibrary({ installed: undefined });
    expect(await fonts.add()).toEqual({ kind: 'canceled' });
  });

  it('takes a folder that cannot be listed as unknown', async () => {
    const fonts = createFontLibrary({ installed: undefined });
    await fonts.listed();
    expect(fontMissing(fonts.state.getState(), bebas)).toBe(false);
  });
});

describe('loading a face from the project’s file', () => {
  const added: string[] = [];

  function page(ok: boolean) {
    added.length = 0;
    vi.stubGlobal('fetch', () =>
      Promise.resolve({
        ok,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
      }),
    );
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(readonly family: string) {}
        load() {
          return Promise.resolve(this);
        }
      },
    );
    vi.stubGlobal('document', {
      fonts: { add: (face: { family: string }) => added.push(face.family) },
    });
    return createFontLibrary({
      installed: undefined,
      project: {
        projectFonts: () => Promise.resolve([{ file: 'a.ttf', url: 'u' }]),
        addFont: () => Promise.resolve({ kind: 'canceled' }),
      },
    });
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds the face to the page under the family it draws with', async () => {
    const family = await page(true).family({ from: 'added', file: 'a.ttf' });
    expect(added).toEqual([family]);
  });

  it('draws the app’s font when the file cannot be read', async () => {
    const family = await page(false).family({ from: 'added', file: 'a.ttf' });
    expect(family).toBe(APP_FONT_FAMILY);
    expect(added).toEqual([]);
  });
});
