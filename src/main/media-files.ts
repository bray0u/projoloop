import { constants } from 'node:fs';
import { copyFile, mkdir, open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { MediaKind } from '../domain/definitions/media';

const MEDIA_TYPES: Readonly<
  Record<string, { kind: MediaKind; contentType: string }>
> = {
  '.png': { kind: 'image', contentType: 'image/png' },
  '.jpg': { kind: 'image', contentType: 'image/jpeg' },
  '.jpeg': { kind: 'image', contentType: 'image/jpeg' },
  '.gif': { kind: 'image', contentType: 'image/gif' },
  '.webp': { kind: 'image', contentType: 'image/webp' },
  '.avif': { kind: 'image', contentType: 'image/avif' },
  '.bmp': { kind: 'image', contentType: 'image/bmp' },
  '.mp4': { kind: 'video', contentType: 'video/mp4' },
  '.m4v': { kind: 'video', contentType: 'video/mp4' },
  '.webm': { kind: 'video', contentType: 'video/webm' },
  '.mov': { kind: 'video', contentType: 'video/quicktime' },
  '.mkv': { kind: 'video', contentType: 'video/x-matroska' },
  '.ogv': { kind: 'video', contentType: 'video/ogg' },
};

function mediaTypeOf(fileName: string) {
  return MEDIA_TYPES[path.extname(fileName).toLowerCase()];
}

export function mediaKindOf(fileName: string): MediaKind | undefined {
  return mediaTypeOf(fileName)?.kind;
}

export function mediaContentType(fileName: string): string {
  return mediaTypeOf(fileName)?.contentType ?? 'application/octet-stream';
}

export function mediaExtensions(kind?: MediaKind): string[] {
  return Object.entries(MEDIA_TYPES)
    .filter(([, type]) => kind === undefined || type.kind === kind)
    .map(([extension]) => extension.slice(1));
}

const collator = new Intl.Collator('en-US', {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

export interface FoundFile {
  file: string;
  relative: string;
  byteSize: number;
  kind: MediaKind | undefined;
}

export async function describeFile(
  file: string,
  relative = path.basename(file),
): Promise<FoundFile | undefined> {
  try {
    const info = await stat(file);
    if (!info.isFile()) return undefined;
    return { file, relative, byteSize: info.size, kind: mediaKindOf(file) };
  } catch {
    return undefined;
  }
}

export async function scanFolder(
  folder: string,
  subfolders: boolean,
): Promise<{ files: FoundFile[]; unreadable: string[] }> {
  const files: FoundFile[] = [];
  const unreadable: string[] = [];
  async function walk(directory: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      unreadable.push(path.relative(folder, directory) || '.');
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(directory, entry.name);
      const relative = path.relative(folder, full).split(path.sep).join('/');
      if (entry.isDirectory()) {
        if (subfolders) await walk(full);
        continue;
      }
      const found = await describeFile(full, relative);
      if (found) files.push(found);
      else unreadable.push(relative);
    }
  }
  await walk(folder);
  files.sort((a, b) => naturalCompare(a.relative, b.relative));
  return { files, unreadable };
}

export function freeFileName(name: string, taken: ReadonlySet<string>): string {
  const lower = new Set([...taken].map((entry) => entry.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const extension = path.extname(name);
  const stem = name.slice(0, name.length - extension.length);
  let number = 2;
  const candidate = () => `${stem} ${String(number)}${extension}`;
  while (lower.has(candidate().toLowerCase())) number++;
  return candidate();
}

export async function copyIntoProject(
  projectFolder: string,
  file: string,
  taken: Set<string>,
): Promise<string> {
  const mediaFolder = path.join(projectFolder, 'Media');
  await mkdir(mediaFolder, { recursive: true });
  for (const existing of await readdir(mediaFolder)) taken.add(existing);
  const name = freeFileName(path.basename(file), taken);
  taken.add(name);
  await copyFile(file, path.join(mediaFolder, name), constants.COPYFILE_EXCL);
  return `Media/${name}`;
}

export async function copyFolderIntoProject(
  projectFolder: string,
  folder: string,
  frames: readonly string[],
  taken: Set<string>,
): Promise<string> {
  const mediaFolder = path.join(projectFolder, 'Media');
  await mkdir(mediaFolder, { recursive: true });
  for (const existing of await readdir(mediaFolder)) taken.add(existing);
  const name = freeFileName(path.basename(folder), taken);
  taken.add(name);
  const target = path.join(mediaFolder, name);
  await mkdir(target);
  for (const frame of frames) {
    await copyFile(
      path.join(folder, frame),
      path.join(target, frame),
      constants.COPYFILE_EXCL,
    );
  }
  return `Media/${name}`;
}

export interface PixelSize {
  width: number;
  height: number;
}

function pngSize(bytes: Buffer): PixelSize | undefined {
  if (bytes.toString('ascii', 12, 16) !== 'IHDR') return undefined;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function jpegSize(bytes: Buffer): PixelSize | undefined {
  let at = 2;
  while (at + 9 <= bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    const marker = bytes[at + 1] ?? 0;
    const length = bytes.readUInt16BE(at + 2);
    const frame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (frame) {
      return {
        height: bytes.readUInt16BE(at + 5),
        width: bytes.readUInt16BE(at + 7),
      };
    }
    at += 2 + length;
  }
  return undefined;
}

function webpSize(bytes: Buffer): PixelSize | undefined {
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') {
    return {
      width: bytes.readUInt16LE(26) & 0x3fff,
      height: bytes.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    return {
      width: bytes.readUIntLE(24, 3) + 1,
      height: bytes.readUIntLE(27, 3) + 1,
    };
  }
  return undefined;
}

export function pixelSize(bytes: Buffer): PixelSize | undefined {
  if (bytes.length < 30) return undefined;
  if (bytes.readUInt32BE(0) === 0x89504e47) return pngSize(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpegSize(bytes);
  if (bytes.toString('ascii', 0, 3) === 'GIF') {
    return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
  }
  if (bytes.toString('ascii', 8, 12) === 'WEBP') return webpSize(bytes);
  if (bytes.toString('ascii', 0, 2) === 'BM') {
    return {
      width: bytes.readInt32LE(18),
      height: Math.abs(bytes.readInt32LE(22)),
    };
  }
  return undefined;
}

export async function pixelSizeOf(
  file: string,
): Promise<PixelSize | undefined> {
  try {
    const handle = await open(file, 'r');
    try {
      const bytes = Buffer.alloc(65_536);
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
      return pixelSize(bytes.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  } catch {
    return undefined;
  }
}

export function relativeLink(
  projectFolder: string,
  file: string,
): string | null {
  const relative = path.relative(projectFolder, file);
  if (relative === '' || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

export async function fileExists(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}
