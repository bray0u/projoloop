import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MediaFamily } from '../domain/bridge';
import type { Media } from '../domain/definitions/media';
import { sequentialIds } from '../domain/test-ids';
import type { FoundFile } from './media-files';
import { bestMatch, createMediaHost } from './media-host';
import { createMediaTokens } from './media-protocol';

let root: string;
let project: string;
let clips: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'projoloop-host-'));
  project = path.join(root, 'Show');
  clips = path.join(root, 'Clips');
  await mkdir(project);
  await mkdir(clips);
  await writeFile(path.join(clips, 'a.mp4'), 'aaaa');
  await writeFile(path.join(clips, 'b.png'), 'bb');
  await writeFile(path.join(clips, 'readme.txt'), 'x');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function setup(answer: string[] | undefined, open = true) {
  const machine = new Map<string, string>();
  const asked: MediaFamily[] = [];
  const host = createMediaHost({
    project: () => (open ? { folder: project, projectId: 'p1' } : undefined),
    ask: (family) => {
      asked.push(family);
      return Promise.resolve(answer);
    },
    linked: {
      get: (projectId, id) => machine.get(`${projectId}/${id}`),
      set: (projectId, id, file) => {
        machine.set(`${projectId}/${id}`, file);
        return Promise.resolve();
      },
    },
    tokens: createMediaTokens(sequentialIds()),
    newId: sequentialIds(100),
  });
  return { host, machine, asked };
}

describe('the media host', () => {
  it('reports a canceled picker', async () => {
    const { host, asked } = setup(undefined);
    expect(await host.choose('video')).toEqual({ kind: 'canceled' });
    expect(asked).toEqual(['video']);
  });

  it('lists a folder for review, naming files it does not recognize', async () => {
    const { host } = setup([clips]);
    const result = await host.choose('folder');
    expect(result.kind === 'chosen' && result.folderName).toBe('Clips');
    expect(
      result.kind === 'chosen' &&
        result.candidates.map((entry) => [entry.relative, entry.kind]),
    ).toEqual([
      ['a.mp4', 'video'],
      ['b.png', 'image'],
      ['readme.txt', null],
    ]);
    expect(JSON.stringify(result)).not.toContain(path.basename(root));
  });

  it('links a chosen file in place: the path stays in machine settings, a relative path in the project', async () => {
    const { host, machine } = setup([path.join(clips, 'a.mp4')]);
    const chosen = await host.choose('video');
    const ids =
      chosen.kind === 'chosen' ? chosen.candidates.map((c) => c.id) : [];
    const added = await host.add(ids, 'link');
    expect(added.ok).toBe(true);
    const media = added.ok ? added.media : [];
    expect(media).toEqual([
      {
        id: expect.any(String) as string,
        name: 'a.mp4',
        kind: 'video',
        byteSize: 4,
        location: { type: 'linked', relativePath: '../Clips/a.mp4' },
      },
    ]);
    expect([...machine.values()]).toEqual([path.join(clips, 'a.mp4')]);
    const [resolved] = await host.resolve(media);
    expect(resolved?.url).toMatch(/^projoloop-media:\/\/m\//);
  });

  it('names a chosen file it could not read', async () => {
    const { host } = setup([
      path.join(clips, 'a.mp4'),
      path.join(clips, 'nope.png'),
    ]);
    const chosen = await host.choose('files');
    expect(chosen.kind === 'chosen' && chosen.unreadable).toEqual(['nope.png']);
  });

  it('resolves a copied file inside Media/', async () => {
    const { host } = setup([path.join(clips, 'b.png')]);
    const chosen = await host.choose('image');
    const ids =
      chosen.kind === 'chosen' ? chosen.candidates.map((c) => c.id) : [];
    const added = await host.add(ids, 'copy');
    const [resolved] = await host.resolve(added.ok ? added.media : []);
    expect(resolved?.url).toMatch(/^projoloop-media:\/\/m\//);
  });

  it('finds a linked file by this computer’s path, then by the relative one', async () => {
    const { host, machine } = setup(undefined);
    const item = (n: number, relativePath: string): Media => ({
      id: `00000000-0000-4000-8000-00000000000${String(n)}` as Media['id'],
      name: 'a.mp4',
      kind: 'video',
      byteSize: 4,
      location: { type: 'linked', relativePath },
    });
    const here = path.join(clips, 'a.mp4');
    const gone = path.join(root, 'Old', 'a.mp4');
    machine.set(`p1/${item(1, '').id}`, here);
    machine.set(`p1/${item(2, '').id}`, gone);
    machine.set(`p1/${item(3, '').id}`, gone);
    const urls = (
      await host.resolve([
        item(1, '../Old/a.mp4'),
        item(2, '../Clips/a.mp4'),
        item(3, '../Old/a.mp4'),
        item(4, '../Clips/a.mp4'),
      ])
    ).map((entry) => entry.url !== null);
    expect(urls).toEqual([true, true, false, true]);
  });

  it('refuses to add or relink once the project is closed', async () => {
    const { host } = setup(undefined, false);
    const gone = { ok: false, reason: 'The folder can no longer be found.' };
    expect(await host.add(['t'], 'link')).toEqual(gone);
    expect(
      await host.relink([
        {
          media: {
            id: '00000000-0000-4000-8000-000000000001' as Media['id'],
            name: 'a.mp4',
            kind: 'video',
            byteSize: 4,
            location: { type: 'linked', relativePath: '../Clips/a.mp4' },
          },
          found: 't',
        },
      ]),
    ).toEqual(gone);
  });

  it('copies a chosen file into Media/ when asked', async () => {
    const { host, machine } = setup([path.join(clips, 'b.png')]);
    const chosen = await host.choose('image');
    const ids =
      chosen.kind === 'chosen' ? chosen.candidates.map((c) => c.id) : [];
    const added = await host.add(ids, 'copy');
    expect(added.ok && added.media[0]?.location).toEqual({
      type: 'imported',
      path: 'Media/b.png',
    });
    expect(machine.size).toBe(0);
  });

  it('refuses to add an unrecognized file, or a candidate it no longer has', async () => {
    const { host } = setup([clips]);
    const chosen = await host.choose('folder');
    const text =
      chosen.kind === 'chosen'
        ? chosen.candidates.find((c) => c.kind === null)?.id
        : undefined;
    expect((await host.add([text ?? 'x'], 'link')).ok).toBe(false);
    expect((await host.add(['unknown'], 'link')).ok).toBe(false);
  });

  it('resolves a missing file to no URL, and an imported path outside Media/ too', async () => {
    const { host } = setup(undefined);
    const missing: Media = {
      id: '00000000-0000-4000-8000-000000000001' as Media['id'],
      name: 'gone.mp4',
      kind: 'video',
      byteSize: 1,
      location: { type: 'linked', relativePath: '../Clips/gone.mp4' },
    };
    const outside: Media = {
      ...missing,
      id: '00000000-0000-4000-8000-000000000002' as Media['id'],
      location: { type: 'imported', path: 'Media/../../Clips/a.mp4' },
    };
    expect(await host.resolve([missing, outside])).toEqual([
      { id: missing.id, url: null },
      { id: outside.id, url: null },
    ]);
  });

  it('forgets every URL when the project closes', async () => {
    const { host } = setup([path.join(clips, 'a.mp4')]);
    const chosen = await host.choose('video');
    const ids =
      chosen.kind === 'chosen' ? chosen.candidates.map((c) => c.id) : [];
    const added = await host.add(ids, 'link');
    const media = added.ok ? added.media : [];
    host.close();
    expect((await host.add(ids, 'link')).ok).toBe(false);
    expect((await host.resolve(media))[0]?.url).toMatch(/^projoloop-media/);
  });
});

describe('locating missing media', () => {
  const gone = (
    over: Partial<Exclude<Media, { kind: 'sequence' }>> = {},
  ): Media => ({
    id: '00000000-0000-4000-8000-000000000901' as Media['id'],
    name: 'a.mp4',
    kind: 'video',
    byteSize: 4,
    location: { type: 'linked', relativePath: '../Old/a.mp4' },
    ...over,
  });

  it('takes the file pointed to, and refuses one of another kind', async () => {
    const one = setup([path.join(clips, 'a.mp4')]);
    expect(await one.host.locate('video')).toEqual({
      kind: 'chosen',
      found: { id: expect.any(String) as string, name: 'a.mp4', byteSize: 4 },
    });
    expect(one.asked).toEqual(['video']);
    const wrong = setup([path.join(clips, 'b.png')]);
    expect(await wrong.host.locate('video')).toEqual({
      kind: 'wrong-kind',
      name: 'b.png',
    });
    expect(await setup(undefined).host.locate('video')).toEqual({
      kind: 'canceled',
    });
    const unread = setup([path.join(clips, 'nope.mp4')]);
    expect(await unread.host.locate('video')).toEqual({
      kind: 'wrong-kind',
      name: 'nope.mp4',
    });
  });

  it('refuses a sequence pointed to with a file’s token', async () => {
    const { host } = setup(undefined);
    const frames: Media = {
      id: '00000000-0000-4000-8000-000000000902' as Media['id'],
      name: 'Shots',
      kind: 'sequence',
      byteSize: 2,
      frames: ['f1.png'],
      location: { type: 'linked', relativePath: '../Old/Shots' },
    };
    expect(await host.relink([{ media: frames, found: 'unknown' }])).toEqual({
      ok: false,
      reason: 'Choose the files again: the earlier choice was lost.',
    });
  });

  it('ranks the same size first, then the same exact name', () => {
    const found = (name: string, byteSize: number): FoundFile => ({
      file: path.join(clips, name),
      relative: name,
      byteSize,
      kind: 'image',
    });
    const missing = {
      id: 'm',
      name: 'Rain.png',
      byteSize: 2,
      kind: 'image' as const,
    };
    const copy = found('Rain (1).png', 2);
    expect(bestMatch(missing, [copy, found('Rain.png', 2)])).toEqual(
      found('Rain.png', 2),
    );
    expect(bestMatch(missing, [found('Rain.png', 9), copy])).toEqual(copy);
  });

  it('links the same item again: its id stays, its place, name and size are the new file’s', async () => {
    const { host, machine } = setup([path.join(clips, 'a.mp4')]);
    const located = await host.locate('video');
    const found = located.kind === 'chosen' ? located.found.id : '';
    const relinked = await host.relink([
      { media: gone({ byteSize: 9 }), found },
    ]);
    expect(relinked).toEqual({
      ok: true,
      media: [
        gone({
          byteSize: 4,
          location: { type: 'linked', relativePath: '../Clips/a.mp4' },
        }),
      ],
    });
    expect(machine.get(`p1/${gone().id}`)).toBe(path.join(clips, 'a.mp4'));
    expect((await host.relink([{ media: gone(), found }])).ok).toBe(false);
  });

  it('copies a copied item back into Media/', async () => {
    const { host } = setup([path.join(clips, 'b.png')]);
    const located = await host.locate('image');
    const found = located.kind === 'chosen' ? located.found.id : '';
    const relinked = await host.relink([
      {
        media: gone({
          name: 'b.png',
          kind: 'image',
          location: { type: 'imported', path: 'Media/b.png' },
        }),
        found,
      },
    ]);
    expect(relinked.ok && relinked.media[0]?.location).toEqual({
      type: 'imported',
      path: 'Media/b.png',
    });
  });

  it('looks in a folder and its subfolders: the best match of each, or none', async () => {
    await mkdir(path.join(clips, 'More'));
    await writeFile(path.join(clips, 'More', 'Rain (1).png'), 'rrr');
    await writeFile(path.join(clips, 'More', 'a.mp4'), 'aaaaaaaa');
    const { host, asked } = setup([clips]);
    const result = await host.locateIn([
      { id: 'm1', name: 'a.mp4', byteSize: 8, kind: 'video' },
      { id: 'm2', name: 'Rain.png', byteSize: 2, kind: 'image' },
      { id: 'm3', name: 'Intro.mp4', byteSize: 1, kind: 'video' },
      { id: 'm4', name: 'b.png', byteSize: 2, kind: 'video' },
    ]);
    expect(asked).toEqual(['folder']);
    expect(
      result.kind === 'looked' &&
        result.found.map(({ media, found }) => [
          media,
          found && [found.name, found.byteSize],
        ]),
    ).toEqual([
      ['m1', ['a.mp4', 8]],
      ['m2', ['Rain (1).png', 3]],
      ['m3', null],
      ['m4', null],
    ]);
    expect(result.kind === 'looked' && result.folderName).toBe('Clips');
  });
});
