import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPickFolders, type PickKind } from './pick-folders';

function setup(existing: readonly string[] = []) {
  const saved = new Map<PickKind, string>();
  const picks = createPickFolders({
    get: (kind) => saved.get(kind),
    set: (kind, folder) => {
      saved.set(kind, folder);
      return Promise.resolve();
    },
    exists: (folder) => existing.includes(folder),
  });
  return { saved, picks };
}

const clips = path.join('D:', 'Shows', 'Clips');

describe('the folder a pick window opens in', () => {
  it('is none before a first pick of that kind', () => {
    expect(setup().picks.from('image')).toBeUndefined();
  });

  it('is the folder that holds the file picked last, per kind', async () => {
    const { picks } = setup([clips]);
    await picks.chose('image', [path.join(clips, 'a.png')]);
    expect(picks.from('image')).toBe(clips);
    expect(picks.from('video')).toBeUndefined();
  });

  it('is the folder that holds the chosen folder', async () => {
    const { picks } = setup([path.dirname(clips)]);
    await picks.chose('folder', [clips]);
    expect(picks.from('folder')).toBe(path.dirname(clips));
  });

  it('is none once that folder has gone', async () => {
    const { picks } = setup([]);
    await picks.chose('lut', [path.join(clips, 'look.cube')]);
    expect(picks.from('lut')).toBeUndefined();
  });

  it('a pick window opens there, and its pick is remembered', async () => {
    const { picks } = setup([clips]);
    const asked: (string | undefined)[] = [];
    const show = (from: string | undefined) => {
      asked.push(from);
      return Promise.resolve({
        canceled: false,
        filePaths: [path.join(clips, 'a.png')],
      });
    };
    const options = (from: string | undefined) => from;
    expect(await picks.pick('image', options, show)).toEqual([
      path.join(clips, 'a.png'),
    ]);
    await picks.pick('image', options, show);
    expect(asked).toEqual([undefined, clips]);
  });

  it('a canceled pick window gives nothing and remembers nothing', async () => {
    const { picks, saved } = setup([clips]);
    const show = () =>
      Promise.resolve({ canceled: true, filePaths: [path.join(clips, 'a')] });
    expect(await picks.pick('video', () => ({}), show)).toBeUndefined();
    expect(saved.size).toBe(0);
  });

  it('keeps the last one when a pick brings nothing', async () => {
    const { picks, saved } = setup([clips]);
    await picks.chose('files', [path.join(clips, 'a.png')]);
    await picks.chose('files', []);
    expect(saved.get('files')).toBe(clips);
  });
});
