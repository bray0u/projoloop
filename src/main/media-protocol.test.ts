import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMediaTokens, parseRange, serveMedia } from './media-protocol';

describe('parseRange', () => {
  it('serves the whole file without a range', () => {
    expect(parseRange(null, 100)).toBeUndefined();
    expect(parseRange('bytes=-', 100)).toBeUndefined();
    expect(parseRange('items=0-1', 100)).toBeUndefined();
    expect(parseRange('bytes=0-1,5-6', 100)).toBeUndefined();
  });

  it('reads a closed, an open, and a suffix range', () => {
    expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-500', 100)).toEqual({ start: 0, end: 99 });
  });

  it('cuts an end past the file to its last byte', () => {
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
  });

  it('refuses a range outside the file', () => {
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=20-10', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
  });
});

describe('createMediaTokens', () => {
  it('gives each file one stable URL and maps it back', () => {
    let count = 0;
    const tokens = createMediaTokens(() => `t${String(++count)}`);
    const url = tokens.urlFor('C:/a.mp4');
    expect(url).toBe('projoloop-media://m/t1');
    expect(tokens.urlFor('C:/a.mp4')).toBe(url);
    expect(tokens.fileFor(url)).toBe('C:/a.mp4');
    expect(tokens.fileFor('projoloop-media://m/t9')).toBeUndefined();
    expect(tokens.fileFor('app://m/t1')).toBeUndefined();
    expect(tokens.fileFor('projoloop-media://x/t1')).toBeUndefined();
  });

  it('forgets every file when cleared', () => {
    const tokens = createMediaTokens();
    const url = tokens.urlFor('C:/a.mp4');
    tokens.clear();
    expect(tokens.fileFor(url)).toBeUndefined();
  });
});

describe('serveMedia', () => {
  let folder: string;
  let file: string;
  const tokens = createMediaTokens();
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'projoloop-media-'));
    file = path.join(folder, 'clip.mp4');
    await writeFile(file, '0123456789');
  });
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  const get = (headers: Record<string, string> = {}) =>
    serveMedia(new Request(tokens.urlFor(file), { headers }), tokens);

  it('serves the whole file with its type, saying it takes ranges', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('video/mp4');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(await response.text()).toBe('0123456789');
  });

  it('serves only the bytes a range asks for', async () => {
    const response = await get({ range: 'bytes=2-4' });
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 2-4/10');
    expect(response.headers.get('content-length')).toBe('3');
    expect(await response.text()).toBe('234');
  });

  it('answers 416 for a range outside the file, and 404 for an unknown token or a gone file', async () => {
    expect((await get({ range: 'bytes=20-' })).status).toBe(416);
    const unknown = await serveMedia(
      new Request('projoloop-media://m/nothing'),
      tokens,
    );
    expect(unknown.status).toBe(404);
    const gone = tokens.urlFor(path.join(folder, 'gone.mp4'));
    expect((await serveMedia(new Request(gone), tokens)).status).toBe(404);
  });
});

describe('media requests, closely', () => {
  let folder: string;
  const tokens = createMediaTokens();
  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'projoloop-media-'));
    await writeFile(path.join(folder, 'one.png'), 'x');
  });
  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it('reads a range of one byte, at the start or at the end', () => {
    expect(parseRange('bytes=5-5', 10)).toEqual({ start: 5, end: 5 });
    expect(parseRange('bytes=-1', 10)).toEqual({ start: 9, end: 9 });
  });

  it('serves a one-byte file, with no origin header unless one is allowed', async () => {
    const url = tokens.urlFor(path.join(folder, 'one.png'));
    const response = await serveMedia(new Request(url), tokens);
    expect(await response.text()).toBe('x');
    expect(response.headers.has('access-control-allow-origin')).toBe(false);
  });

  it('lets the allowed origin read the bytes', async () => {
    const url = tokens.urlFor(path.join(folder, 'one.png'));
    const response = await serveMedia(
      new Request(url),
      tokens,
      'app://projoloop',
    );
    expect(response.headers.get('access-control-allow-origin')).toBe(
      'app://projoloop',
    );
  });
});
