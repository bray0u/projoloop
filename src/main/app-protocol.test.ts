import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentTypeFor, resolveAppFile } from './app-protocol';

const root = path.resolve('renderer-root');

describe('resolveAppFile', () => {
  it('maps an app address to a file inside the renderer folder', () => {
    expect(resolveAppFile('app://projoloop/index.html', root)).toBe(
      path.join(root, 'index.html'),
    );
    expect(resolveAppFile('app://projoloop/assets/a%20b.js?x=1', root)).toBe(
      path.join(root, 'assets', 'a b.js'),
    );
  });

  it('serves the start page for the bare address', () => {
    expect(resolveAppFile('app://projoloop/', root)).toBe(
      path.join(root, 'index.html'),
    );
  });

  it.each([
    'app://other/index.html',
    'file:///index.html',
    'app://projoloop/%2e%2e%2fsecret.txt',
    'app://projoloop/..%5Csecret.txt',
    'app://projoloop/assets%5Ca.js',
    'app://projoloop/%E0%A4%A',
    'not a url',
  ])('refuses %s', (url) => {
    expect(resolveAppFile(url, root)).toBeUndefined();
  });
});

describe('contentTypeFor', () => {
  it.each([
    ['index.html', 'text/html; charset=utf-8'],
    ['assets/app.js', 'text/javascript; charset=utf-8'],
    ['assets/app.css', 'text/css; charset=utf-8'],
    ['icon.svg', 'image/svg+xml'],
    ['IMAGE.PNG', 'image/png'],
    ['unknown.bin', 'application/octet-stream'],
    ['no-extension', 'application/octet-stream'],
  ])('%s is %s', (file, type) => {
    expect(contentTypeFor(file)).toBe(type);
  });
});
