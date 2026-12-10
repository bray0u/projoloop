import path from 'node:path';
import { APP_HOST } from './start-url';

export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; media-src 'self' projoloop-media:; img-src 'self' projoloop-media: blob: data:; connect-src 'self' projoloop-media:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

export function contentTypeFor(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
}

function decodedPathname(requestUrl: string): string | undefined {
  if (!URL.canParse(requestUrl)) return undefined;
  const url = new URL(requestUrl);
  if (url.protocol !== 'app:' || url.host !== APP_HOST) return undefined;
  try {
    const pathname = decodeURIComponent(url.pathname);
    return pathname.includes('\\') ? undefined : pathname;
  } catch {
    return undefined;
  }
}

export function resolveAppFile(
  requestUrl: string,
  rendererDir: string,
): string | undefined {
  const pathname = decodedPathname(requestUrl);
  if (pathname === undefined) return undefined;
  const relative = pathname === '/' ? 'index.html' : `.${pathname}`;
  const file = path.resolve(rendererDir, relative);
  return file.startsWith(rendererDir + path.sep) ? file : undefined;
}
