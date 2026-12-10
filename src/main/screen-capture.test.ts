import { describe, expect, it } from 'vitest';
import {
  createScreenCapture,
  surfaceCard,
  surfaceKind,
  type CaptureSource,
} from './screen-capture';

function source(id: string, name: string, picture = ''): CaptureSource {
  return {
    id,
    name,
    thumbnail: {
      isEmpty: () => picture === '',
      toDataURL: () => picture,
    },
  };
}

const SCREEN = source('screen:0:0', 'Screen 1', 'data:image/png;base64,AA');
const WINDOW = source('window:42:0', 'Notes');
const OWN = source('window:7:0', 'Projoloop');

function capture(sources = [SCREEN, WINDOW, OWN]) {
  const asked: { width: number; height: number }[] = [];
  const screens = createScreenCapture({
    list: (options) => {
      asked.push(options.thumbnailSize);
      return Promise.resolve(sources);
    },
    ownIds: () => [OWN.id],
  });
  return { screens, asked };
}

describe('surfaceKind', () => {
  it('tells a screen from a window by its ID', () => {
    expect(surfaceKind('screen:1:0')).toBe('screen');
    expect(surfaceKind('window:1:0')).toBe('window');
  });
});

describe('surfaceCard', () => {
  it('carries the thumbnail, or nothing for an empty one', () => {
    const none = new Set<string>();
    expect(surfaceCard(SCREEN, none).thumbnail).toBe(
      'data:image/png;base64,AA',
    );
    expect(surfaceCard(WINDOW, none).thumbnail).toBe('');
  });

  it('marks the app’s own windows', () => {
    const own = new Set([OWN.id]);
    expect(surfaceCard(OWN, own).own).toBe(true);
    expect(surfaceCard(WINDOW, own).own).toBe(false);
  });
});

describe('createScreenCapture', () => {
  it('lists screens and windows with thumbnails', async () => {
    const { screens, asked } = capture();
    const cards = await screens.surfaces();
    expect(cards.map((card) => [card.name, card.kind, card.own])).toEqual([
      ['Screen 1', 'screen', false],
      ['Notes', 'window', false],
      ['Projoloop', 'window', true],
    ]);
    expect(asked).toEqual([{ width: 320, height: 180 }]);
  });

  it('keeps a pick, without thumbnails, for one request', async () => {
    const { screens, asked } = capture();
    expect(await screens.pick(WINDOW.id)).toBe(true);
    expect(asked).toEqual([{ width: 0, height: 0 }]);
    expect(screens.take()).toBe(WINDOW);
    expect(screens.take()).toBeUndefined();
  });

  it('says so when the surface has gone, and keeps nothing', async () => {
    const { screens } = capture([SCREEN]);
    expect(await screens.pick(WINDOW.id)).toBe(false);
    expect(screens.take()).toBeUndefined();
  });

  it('drops an older pick for a newer one', async () => {
    const { screens } = capture();
    await screens.pick(WINDOW.id);
    await screens.pick(SCREEN.id);
    expect(screens.take()).toBe(SCREEN);
  });
});
