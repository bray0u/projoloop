import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  copyIntoProject,
  freeFileName,
  mediaKindOf,
  mediaContentType,
  naturalCompare,
  relativeLink,
  mediaExtensions,
  scanFolder,
} from './media-files';

describe('mediaKindOf', () => {
  it('recognizes images and videos by extension, in any case', () => {
    expect(mediaKindOf('a.PNG')).toBe('image');
    expect(mediaKindOf('loop.gif')).toBe('image');
    expect(mediaKindOf('clip.mp4')).toBe('video');
    expect(mediaKindOf('clip.WebM')).toBe('video');
    expect(mediaKindOf('notes.txt')).toBeUndefined();
    expect(mediaKindOf('noextension')).toBeUndefined();
  });
});

describe('naturalCompare', () => {
  it('puts frame2 before frame10 and ignores case', () => {
    expect(
      ['frame10.png', 'Frame2.png', 'frame1.png'].sort(naturalCompare),
    ).toEqual(['frame1.png', 'Frame2.png', 'frame10.png']);
  });

  it('keeps one order for names that differ only in case', () => {
    expect(['b', 'B'].sort(naturalCompare)).toEqual(['B', 'b']);
    expect(['B', 'b'].sort(naturalCompare)).toEqual(['B', 'b']);
  });
});

describe('freeFileName', () => {
  it('keeps a free name and numbers a taken one, ignoring case', () => {
    expect(freeFileName('a.mp4', new Set())).toBe('a.mp4');
    expect(freeFileName('a.mp4', new Set(['A.MP4']))).toBe('a 2.mp4');
    expect(freeFileName('a.mp4', new Set(['a.mp4', 'a 2.mp4']))).toBe(
      'a 3.mp4',
    );
  });
});

describe('relativeLink', () => {
  it('gives the path from the project folder with forward slashes', () => {
    const project = path.resolve('shows', 'Show');
    expect(relativeLink(project, path.resolve('clips', 'a.mp4'))).toBe(
      '../../clips/a.mp4',
    );
  });

  it.runIf(process.platform === 'win32')(
    'gives none for a file on another drive',
    () => {
      expect(relativeLink('C:\\Shows\\Show', 'D:\\Clips\\a.mp4')).toBeNull();
    },
  );
});

describe('files on disk', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'projoloop-files-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('scans a folder in natural order, names unrecognized files, skips hidden ones, and enters subfolders only when asked', async () => {
    await writeFile(path.join(root, 'b10.png'), 'x');
    await writeFile(path.join(root, 'b2.png'), 'x');
    await writeFile(path.join(root, 'notes.txt'), 'x');
    await writeFile(path.join(root, '.hidden.png'), 'x');
    await mkdir(path.join(root, 'more'));
    await writeFile(path.join(root, 'more', 'c.mp4'), 'xyz');

    const flat = await scanFolder(root, false);
    expect(flat.files.map((file) => [file.relative, file.kind])).toEqual([
      ['b2.png', 'image'],
      ['b10.png', 'image'],
      ['notes.txt', undefined],
    ]);

    const deep = await scanFolder(root, true);
    expect(deep.files.map((file) => file.relative)).toContain('more/c.mp4');
    expect(
      deep.files.find((file) => file.relative === 'more/c.mp4')?.byteSize,
    ).toBe(3);
  });

  it('names a folder it cannot read instead of failing: the scanned one as "."', async () => {
    const gone = await scanFolder(path.join(root, 'missing'), true);
    expect(gone).toEqual({ files: [], unreadable: ['.'] });
  });

  it('offers a picker every media extension, or one kind’s, without the dot', () => {
    const all = mediaExtensions();
    expect(all).toContain('png');
    expect(all).toContain('mp4');
    expect(all.every((extension) => !extension.startsWith('.'))).toBe(true);
    const images = mediaExtensions('image');
    expect(images).toContain('png');
    expect(images).not.toContain('mp4');
    expect(mediaExtensions('video')).toContain('mp4');
    expect(mediaExtensions('video')).not.toContain('png');
    expect(all).toHaveLength(images.length + mediaExtensions('video').length);
  });

  it('copies a file into Media/ under a free name, never overwriting', async () => {
    const project = path.join(root, 'Show');
    await mkdir(project);
    const source = path.join(root, 'clip.mp4');
    await writeFile(source, 'video');
    const taken = new Set<string>();
    expect(await copyIntoProject(project, source, taken)).toBe(
      'Media/clip.mp4',
    );
    expect(await copyIntoProject(project, source, taken)).toBe(
      'Media/clip 2.mp4',
    );
    expect(
      await readFile(path.join(project, 'Media', 'clip 2.mp4'), 'utf8'),
    ).toBe('video');
  });
});

describe('media files, closely', () => {
  it('serves an unknown kind of file as plain bytes', () => {
    expect(mediaContentType('notes.txt')).toBe('application/octet-stream');
  });

  it('reads a name as equal to itself, and orders names by case after that', () => {
    expect(naturalCompare('a', 'a')).toBe(0);
    expect(naturalCompare('a', 'A')).toBeGreaterThan(0);
    expect(naturalCompare('A', 'a')).toBeLessThan(0);
  });

  it('has no link to the project folder itself', () => {
    const project = path.resolve('shows', 'Show');
    expect(relativeLink(project, project)).toBeNull();
  });
});
