import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AddFontResult, MediaApi } from '../../domain/bridge';
import type { TextFont } from '../../domain/definitions/text';

export const APP_FONT_FAMILY = 'Space Grotesk';

export interface Fonts {
  installed: readonly string[] | undefined;
  added: readonly string[] | undefined;
  revision: number;
}

export interface FontLibrary {
  state: Pick<StoreApi<Fonts>, 'getState' | 'getInitialState' | 'subscribe'>;
  listed(): Promise<void>;
  family(font: TextFont): Promise<string>;
  add(): Promise<AddFontResult>;
}

export type InstalledQuery = () => Promise<readonly { family: string }[]>;

export type ProjectFonts = Pick<MediaApi, 'projectFonts' | 'addFont'>;

export type LoadFont = (family: string, url: string) => Promise<void>;

export function localFonts(): InstalledQuery | undefined {
  const page = globalThis as { queryLocalFonts?: InstalledQuery };
  return page.queryLocalFonts?.bind(globalThis);
}

async function loadFace(family: string, url: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('No font file.');
  const face = new FontFace(family, await response.arrayBuffer());
  document.fonts.add(await face.load());
}

async function installedFamilies(
  query: InstalledQuery | undefined,
): Promise<string[] | undefined> {
  const faces = await query?.().catch(() => undefined);
  if (!faces?.length) return undefined;
  const names = new Set(faces.map((face) => face.family));
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function fontMissing(
  { installed, added }: Fonts,
  font: TextFont,
): boolean {
  if (font.from === 'app') return false;
  const [list, name] =
    font.from === 'added' ? [added, font.file] : [installed, font.family];
  return list !== undefined && !list.includes(name);
}

export function fontLabel(font: Exclude<TextFont, { from: 'app' }>): string {
  return font.from === 'added'
    ? font.file.replace(/\.[^.]*$/, '')
    : font.family;
}

export function missingFonts(
  asked: readonly TextFont[],
  fonts: Fonts,
): string[] {
  const names = asked.flatMap((font) =>
    font.from !== 'app' && fontMissing(fonts, font) ? [fontLabel(font)] : [],
  );
  return [...new Set(names)];
}

function projectFolder(
  api: ProjectFonts | undefined,
  load: LoadFont,
  list: (files: string[]) => void,
) {
  let urls = new Map<string, string>();
  const loaded = new Map<string, Promise<string>>();
  return {
    async read(): Promise<void> {
      const fonts = await api?.projectFonts().catch(() => undefined);
      if (!fonts) return;
      urls = new Map(fonts.map(({ file, url }) => [file, url]));
      list([...urls.keys()]);
    },
    family(file: string): Promise<string> {
      const url = urls.get(file);
      if (url === undefined) return Promise.resolve(APP_FONT_FAMILY);
      const alias = `projoloop-added ${file}`;
      let family = loaded.get(alias);
      if (!family) {
        family = load(alias, url).then(
          () => alias,
          () => {
            loaded.delete(alias);
            return APP_FONT_FAMILY;
          },
        );
        loaded.set(alias, family);
      }
      return family;
    },
  };
}

export function createFontLibrary(options: {
  installed: InstalledQuery | undefined;
  project?: ProjectFonts;
  load?: LoadFont;
}): FontLibrary {
  const state = createStore<Fonts>(() => ({
    installed: undefined,
    added: undefined,
    revision: 0,
  }));
  const folder = projectFolder(
    options.project,
    options.load ?? loadFace,
    (added) => {
      state.setState({ added });
    },
  );
  let looking: Promise<unknown> | undefined;
  const listed = async () => {
    looking ??= Promise.all([
      installedFamilies(options.installed).then((installed) => {
        state.setState({ installed });
      }),
      folder.read(),
    ]);
    await looking;
  };
  return {
    state,
    listed,
    async family(font) {
      if (font.from === 'app') return APP_FONT_FAMILY;
      await listed();
      if (font.from === 'added') return folder.family(font.file);
      return fontMissing(state.getState(), font)
        ? APP_FONT_FAMILY
        : font.family;
    },
    async add() {
      const result = (await options.project?.addFont()) ?? {
        kind: 'canceled' as const,
      };
      if (result.kind === 'added') {
        await listed();
        await folder.read();
        state.setState({ revision: state.getState().revision + 1 });
      }
      return result;
    },
  };
}
