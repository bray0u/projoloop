import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { copyLicenses, ignored, licenseCopies } from './forge.config.js';
import packageJson from './package.json' with { type: 'json' };

describe('the files the portable app ships', () => {
  it.each([
    '',
    '/package.json',
    '/dist',
    '/dist/main/index.js',
    '/dist/renderer/assets/index.css',
    '/dist/website',
    '/native',
    '/native/link',
    '/native/link/build/Release',
    '/native/link/build/Release/projoloop_link.node',
  ])('keeps %s', (file) => {
    expect(ignored(file)).toBe(false);
  });

  it.each([
    '/node_modules',
    '/node_modules/react/index.js',
    '/src',
    '/package-lock.json',
    '/native/link/vendor',
    '/native/link/build/Release/obj/link.obj',
    '/native/link/link.cc',
    '/distant',
    '/dist/design-system',
    '/dist/design-system/project/README.md',
    '/dist/web',
    '/dist/web/page.html',
    '/dist/web/assets/index.js',
    '/dist/.web-built',
    '/dist/.web-build.log',
    '/release',
    '/assets/icon/projoloop.svg',
  ])('leaves out %s', (file) => {
    expect(ignored(file)).toBe(true);
  });
});

describe('the license files the portable app ships', () => {
  const copies = licenseCopies(packageJson.dependencies);
  const shipped = copies.map((copy) => copy.to);

  it('finds every one of them in the project', () => {
    expect(copies.filter((copy) => !existsSync(copy.from))).toEqual([]);
  });

  it('ships them in one licenses folder, each under its own name', () => {
    expect(shipped.every((name) => name.startsWith('licenses/'))).toBe(true);
    expect(new Set(shipped).size).toBe(shipped.length);
  });

  it("ships Projoloop's, Link's and asio's licenses", () => {
    expect(shipped).toEqual(
      expect.arrayContaining([
        'licenses/Projoloop.txt',
        'licenses/Ableton-Link-LICENSE.md',
        'licenses/Ableton-Link-GNU-GPL-v2.0.md',
        'licenses/asio-LICENSE_1_0.txt',
      ]),
    );
  });

  it('ships the license of every package the app is built with', () => {
    expect(licenseCopies({ '@fontsource/inter': '5.3.0', zod: '4' })).toEqual(
      expect.arrayContaining([
        {
          from: 'node_modules/@fontsource/inter/LICENSE',
          to: 'licenses/fontsource-inter.txt',
        },
        { from: 'node_modules/zod/LICENSE', to: 'licenses/zod.txt' },
      ]),
    );
  });
});

describe('copying the license files', () => {
  let folder = '';

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it('copies each one into the app folder', async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'projoloop-licenses-'));
    await copyLicenses(licenseCopies({ zod: '4' }), folder);
    expect(await readdir(path.join(folder, 'licenses'))).toContain('zod.txt');
  });

  it('stops the pack and names a package with no license file', async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'projoloop-licenses-'));
    await expect(
      copyLicenses(licenseCopies({ 'no-such-package': '1' }), folder),
    ).rejects.toThrow('node_modules/no-such-package/LICENSE');
  });
});
