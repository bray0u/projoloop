import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { mediaContentType } from './media-files';

export const MEDIA_SCHEME = 'projoloop-media';
export const MEDIA_HOST = 'm';

export interface MediaTokens {
  urlFor(file: string): string;
  fileFor(requestUrl: string): string | undefined;
  clear(): void;
}

export function createMediaTokens(
  newToken: () => string = randomUUID,
): MediaTokens {
  const files = new Map<string, string>();
  const tokens = new Map<string, string>();
  return {
    urlFor(file) {
      let token = tokens.get(file);
      if (token === undefined) {
        token = newToken();
        tokens.set(file, token);
        files.set(token, file);
      }
      return `${MEDIA_SCHEME}://${MEDIA_HOST}/${token}`;
    },
    fileFor(requestUrl) {
      if (!URL.canParse(requestUrl)) return undefined;
      const url = new URL(requestUrl);
      if (url.protocol !== `${MEDIA_SCHEME}:` || url.host !== MEDIA_HOST) {
        return undefined;
      }
      return files.get(url.pathname.slice(1));
    },
    clear() {
      files.clear();
      tokens.clear();
    },
  };
}

export interface ByteRange {
  start: number;
  end: number;
}

export function parseRange(
  header: string | null,
  size: number,
): ByteRange | 'unsatisfiable' | undefined {
  if (header === null) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return undefined;
  const [, first = '', last = ''] = match;
  if (first === '' && last === '') return undefined;
  if (first === '') return suffixRange(Number(last), size);
  const start = Number(first);
  const end = last === '' ? size - 1 : Math.min(Number(last), size - 1);
  if (start >= size || end < start) return 'unsatisfiable';
  return { start, end };
}

function suffixRange(
  length: number,
  size: number,
): ByteRange | 'unsatisfiable' {
  if (length === 0 || size === 0) return 'unsatisfiable';
  return { start: Math.max(0, size - length), end: size - 1 };
}

export async function serveMedia(
  request: Request,
  tokens: MediaTokens,
  allowedOrigin?: string,
): Promise<Response> {
  const file = tokens.fileFor(request.url);
  const size = file === undefined ? undefined : await sizeOf(file);
  if (file === undefined || size === undefined) {
    return new Response(null, { status: 404 });
  }
  const headers = {
    'content-type': mediaContentType(file),
    'accept-ranges': 'bytes',
    ...(allowedOrigin && { 'access-control-allow-origin': allowedOrigin }),
  };
  const range = parseRange(request.headers.get('range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${String(size)}` },
    });
  }
  return range
    ? new Response(bytes(file, size, range), {
        status: 206,
        headers: {
          ...headers,
          'content-length': String(range.end - range.start + 1),
          'content-range': `bytes ${String(range.start)}-${String(range.end)}/${String(size)}`,
        },
      })
    : new Response(bytes(file, size, { start: 0, end: size - 1 }), {
        status: 200,
        headers: { ...headers, 'content-length': String(size) },
      });
}

async function sizeOf(file: string): Promise<number | undefined> {
  try {
    return (await stat(file)).size;
  } catch {
    return undefined;
  }
}

function bytes(
  file: string,
  size: number,
  { start, end }: ByteRange,
): ReadableStream | null {
  if (size === 0) return null;
  return Readable.toWeb(
    createReadStream(file, { start, end }),
  ) as ReadableStream;
}
