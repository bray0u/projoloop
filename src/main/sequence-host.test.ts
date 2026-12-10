import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mediaSchema, type Media } from '../domain/definitions/media';
import { sequentialIds } from '../domain/test-ids';
import { pixelSize } from './media-files';
import { createMediaHost } from './media-host';
import { createMediaTokens } from './media-protocol';

let root: string;
let project: string;
let shots: string;

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(40);
  bytes.writeUInt32BE(0x89504e47, 0);
  bytes.writeUInt32BE(0x0d0a1a0a, 4);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'ascii');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'projoloop-sequence-'));
  project = path.join(root, 'Show');
  shots = path.join(root, 'Shots');
  await mkdir(project);
  await mkdir(path.join(shots, 'old'), { recursive: true });
  await writeFile(path.join(shots, 'f10.png'), png(64, 32));
  await writeFile(path.join(shots, 'f2.png'), png(64, 32));
  await writeFile(path.join(shots, 'f3.png'), png(32, 32));
  await writeFile(path.join(shots, 'notes.txt'), 'x');
  await writeFile(path.join(shots, 'old', 'f1.png'), png(64, 32));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function setup(answer: string[] | undefined) {
  const machine = new Map<string, string>();
  const host = createMediaHost({
    project: () => ({ folder: project, projectId: 'p1' }),
    ask: () => Promise.resolve(answer),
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
  return { host, machine };
}

async function added(way: 'link' | 'copy') {
  const { host, machine } = setup([shots]);
  const chosen = await host.choose('sequence');
  if (chosen.kind !== 'chosen') throw new Error('not chosen');
  const frames = chosen.candidates.filter(
    (entry) => entry.kind === 'image' && !entry.relative.includes('/'),
  );
  const result = await host.add(
    frames.map((entry) => entry.id),
    way,
  );
  if (!result.ok) throw new Error(result.reason);
  const [item] = result.media;
  return { host, machine, item: item!, chosen };
}

describe('an image’s size from its first bytes', () => {
  it('reads PNG, JPEG, GIF, BMP and WebP', () => {
    expect(pixelSize(png(1920, 1080))).toEqual({ width: 1920, height: 1080 });
    const jpeg = Buffer.alloc(40);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0], 0);
    jpeg.set([0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00], 8);
    expect(pixelSize(jpeg)).toEqual({ width: 1280, height: 720 });
    const gif = Buffer.alloc(30);
    gif.write('GIF89a', 0, 'ascii');
    gif.writeUInt16LE(320, 6);
    gif.writeUInt16LE(200, 8);
    expect(pixelSize(gif)).toEqual({ width: 320, height: 200 });
    const bmp = Buffer.alloc(40);
    bmp.write('BM', 0, 'ascii');
    bmp.writeInt32LE(640, 18);
    bmp.writeInt32LE(-480, 22);
    expect(pixelSize(bmp)).toEqual({ width: 640, height: 480 });
    const webp = Buffer.alloc(40);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBPVP8X', 8, 'ascii');
    webp.writeUIntLE(99, 24, 3);
    webp.writeUIntLE(49, 27, 3);
    expect(pixelSize(webp)).toEqual({ width: 100, height: 50 });
  });

  it('reads a JPEG frame marker that ends at the last byte read', () => {
    const jpeg = Buffer.alloc(40);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x1b], 0);
    jpeg.set([0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00], 31);
    expect(pixelSize(jpeg)).toEqual({ width: 1280, height: 720 });
  });

  it('knows none of a JPEG cut before its frame, or a file that only starts like one', () => {
    const cut = Buffer.alloc(30);
    cut.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x18], 0);
    cut.set([0xff, 0xe1], 28);
    expect(pixelSize(cut)).toBeUndefined();
    const lookalike = Buffer.alloc(30);
    lookalike.set([0xff, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0], 0);
    expect(pixelSize(lookalike)).toBeUndefined();
  });

  it('knows none of another format, or of a short file', () => {
    expect(pixelSize(Buffer.from('not an image at all, just words.'))).toBe(
      undefined,
    );
    expect(pixelSize(Buffer.alloc(4))).toBeUndefined();
  });
});

describe('an image sequence in main', () => {
  it('lists the folder for review, each image with its size', async () => {
    const { host } = setup([shots]);
    const chosen = await host.choose('sequence');
    expect(chosen.kind === 'chosen' && chosen.folderName).toBe('Shots');
    expect(
      chosen.kind === 'chosen' &&
        chosen.candidates.map((entry) => [entry.relative, entry.pixels]),
    ).toEqual([
      ['f2.png', { width: 64, height: 32 }],
      ['f3.png', { width: 32, height: 32 }],
      ['f10.png', { width: 64, height: 32 }],
      ['notes.txt', undefined],
      ['old/f1.png', undefined],
    ]);
  });

  it('adds the folder as one item, linked in place', async () => {
    const { item, machine } = await added('link');
    expect(item).toEqual({
      id: item.id,
      name: 'Shots',
      kind: 'sequence',
      byteSize: 120,
      frames: ['f2.png', 'f3.png', 'f10.png'],
      location: { type: 'linked', relativePath: '../Shots' },
    });
    expect(mediaSchema.parse(item)).toEqual(item);
    expect(machine.get(`p1/${item.id}`)).toBe(shots);
  });

  it('copies the frames into a folder of Media/, under a free name', async () => {
    await mkdir(path.join(project, 'Media', 'Shots'), { recursive: true });
    const { item } = await added('copy');
    expect(item.location).toEqual({ type: 'imported', path: 'Media/Shots 2' });
    expect(
      (await readdir(path.join(project, 'Media', 'Shots 2'))).sort(),
    ).toEqual(['f10.png', 'f2.png', 'f3.png']);
  });

  it('gives each frame a URL while the folder is there; none once it is gone', async () => {
    const { host, item } = await added('link');
    const [resolved] = await host.resolve([item]);
    expect(resolved?.frames).toHaveLength(3);
    expect(resolved?.url).toBe(resolved?.frames?.[0]);
    await rm(shots, { recursive: true });
    expect(await host.resolve([item])).toEqual([{ id: item.id, url: null }]);
  });

  it('still gives a URL to a frame whose file is gone', async () => {
    const { host, item } = await added('link');
    await rm(path.join(shots, 'f3.png'));
    const [resolved] = await host.resolve([item]);
    expect(resolved?.frames).toHaveLength(3);
  });

  it('finds a copied folder in Media/, and a linked one by its relative path on another computer', async () => {
    const copied = await added('copy');
    const [inside] = await copied.host.resolve([copied.item]);
    expect(inside?.frames).toHaveLength(3);
    const linked = await added('link');
    const { host } = setup(undefined);
    const [there] = await host.resolve([linked.item]);
    expect(there?.frames).toHaveLength(3);
    const [nowhere] = await host.resolve([
      { ...linked.item, location: { type: 'linked', relativePath: null } },
    ]);
    expect(nowhere).toEqual({ id: linked.item.id, url: null });
    const [outside] = await host.resolve([
      { ...linked.item, location: { type: 'imported', path: 'Media/../..' } },
    ]);
    expect(outside?.url).toBeNull();
  });

  it('finds a linked folder by this computer’s own path first', async () => {
    const { host, item, machine } = await added('link');
    expect(machine.size).toBe(1);
    const [found] = await host.resolve([
      { ...item, location: { type: 'linked', relativePath: null } },
    ]);
    expect(found?.frames).toHaveLength(3);
  });

  it('locates a moved folder, and links the same item there', async () => {
    const { item, machine } = await added('link');
    const moved = path.join(root, 'Moved');
    await mkdir(moved);
    for (const frame of ['f2.png', 'f3.png', 'f10.png']) {
      await writeFile(path.join(moved, frame), png(64, 32));
    }
    const { host } = setup([moved]);
    const answer = await host.locate('sequence');
    expect(answer).toEqual({
      kind: 'chosen',
      found: {
        id: '00000000-0000-4000-8000-000000000101',
        name: 'Moved',
        byteSize: 120,
      },
    });
    if (answer.kind !== 'chosen') return;
    const relinked = await host.relink([
      { media: item, found: answer.found.id },
    ]);
    expect(relinked).toEqual({
      ok: true,
      media: [
        {
          ...item,
          name: 'Moved',
          location: { type: 'linked', relativePath: '../Moved' },
        },
      ],
    });
    expect(machine.size).toBe(1);
  });

  it('keeps the frames it was added with when relinked to a folder holding more', async () => {
    const { item } = await added('link');
    const moved = path.join(root, 'Moved');
    await mkdir(moved);
    for (const frame of ['f2.png', 'f3.png', 'f10.png', 'g1.png']) {
      await writeFile(path.join(moved, frame), png(64, 32));
    }
    const { host } = setup([moved]);
    const answer = await host.locate('sequence');
    if (answer.kind !== 'chosen') throw new Error('not chosen');
    const relinked = await host.relink([
      { media: item, found: answer.found.id },
    ]);
    expect(relinked.ok && relinked.media[0]).toMatchObject({
      frames: ['f2.png', 'f3.png', 'f10.png'],
    });
  });

  it('refuses a folder with no image', async () => {
    const empty = path.join(root, 'Empty');
    await mkdir(empty);
    const { host } = setup([empty]);
    expect(await host.locate('sequence')).toEqual({
      kind: 'wrong-kind',
      name: 'Empty',
    });
  });

  it('refuses a sequence saved with a frame in a subfolder', () => {
    const bad = {
      id: '00000000-0000-4000-8000-000000000901',
      name: 'Shots',
      kind: 'sequence',
      byteSize: 1,
      frames: ['old/f1.png'],
      location: { type: 'imported', path: 'Media/Shots' },
    };
    expect(mediaSchema.safeParse(bad).success).toBe(false);
    expect(
      mediaSchema.safeParse({ ...bad, frames: ['f1.png'] } satisfies object)
        .success,
    ).toBe(true);
    const file: Media = { ...bad, kind: 'image', frames: undefined } as never;
    expect(mediaSchema.safeParse(file).success).toBe(false);
  });
});
