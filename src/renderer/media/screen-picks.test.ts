import { describe, expect, it } from 'vitest';
import type { ScreenSurface } from '../../domain/bridge';
import { createScreenPicks, screenConstraints } from './screen-picks';

const NOTES: ScreenSurface = {
  id: 'window:42:0',
  name: 'Notes',
  kind: 'window',
};

function picks(found: boolean) {
  const told: string[] = [];
  const asked: DisplayMediaStreamOptions[] = [];
  const stream = {} as MediaStream;
  const made = createScreenPicks(
    {
      pickScreen: (id) => {
        told.push(id);
        return Promise.resolve(found);
      },
    },
    {
      getDisplayMedia: (options) => {
        asked.push(options ?? {});
        return Promise.resolve(stream);
      },
    },
  );
  return { ...made, told, asked, stream };
}

describe('screenConstraints', () => {
  it('asks for video only, at the frame rate, with the cursor or without', () => {
    expect(screenConstraints({ fps: 24, cursor: true })).toEqual({
      audio: false,
      video: { frameRate: { ideal: 24, max: 24 }, cursor: 'always' },
    });
    expect(screenConstraints({ fps: 30, cursor: false }).video).toEqual({
      frameRate: { ideal: 30, max: 30 },
      cursor: 'never',
    });
  });
});

describe('createScreenPicks', () => {
  it('knows each source’s pick from its store', () => {
    const { picks: store, host } = picks(true);
    expect(host.pick('a')).toBeUndefined();
    store.setState({ a: NOTES } as never);
    expect(host.pick('a')).toBe(NOTES);
  });

  it('tells main the pick, then asks the page for it', async () => {
    const made = picks(true);
    const opened = await made.host.open(NOTES, { fps: 30, cursor: false });
    expect(made.told).toEqual([NOTES.id]);
    expect(made.asked).toEqual([screenConstraints({ fps: 30, cursor: false })]);
    expect(opened).toBe(made.stream);
  });

  it('fails as not found, asking nothing, when the surface has gone', async () => {
    const made = picks(false);
    await expect(
      made.host.open(NOTES, { fps: 30, cursor: false }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
    expect(made.asked).toEqual([]);
  });
});
