// `npm run dist`: the portable Windows app as a zip in release/.
// The built files carry every npm package the app uses, so no node_modules
// ships; only the Link add-on stays outside the archive, where it can load.
import { access, copyFile, mkdir, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import packageJson from './package.json' with { type: 'json' };

const LINK = 'native/link/build/Release/projoloop_link.node';

/** The files that ship, and the folders on the way to them. */
const SHIPPED = ['package.json', 'dist/', LINK];

/** Built into dist/ but no part of the app. */
const NOT_SHIPPED = /^dist\/(design-system(\/|$)|web(\/|$)|\.)/;

const LICENSES = 'licenses';

const LINK_LICENSES = 'native/link/vendor/link';

const OWN_LICENSES = [
  { from: 'LICENSE', to: `${LICENSES}/Projoloop.txt` },
  {
    from: `${LINK_LICENSES}/LICENSE.md`,
    to: `${LICENSES}/Ableton-Link-LICENSE.md`,
  },
  {
    from: `${LINK_LICENSES}/GNU-GPL-v2.0.md`,
    to: `${LICENSES}/Ableton-Link-GNU-GPL-v2.0.md`,
  },
  {
    from: 'native/link/vendor/asio/LICENSE_1_0.txt',
    to: `${LICENSES}/asio-LICENSE_1_0.txt`,
  },
];

/** @param {Record<string, string>} dependencies */
export function licenseCopies(dependencies) {
  return [
    ...OWN_LICENSES,
    ...Object.keys(dependencies).map((name) => ({
      from: `node_modules/${name}/LICENSE`,
      to: `${LICENSES}/${name.replace(/^@/, '').replace('/', '-')}.txt`,
    })),
  ];
}

/**
 * @param {{ from: string, to: string }[]} copies
 * @param {string} folder
 */
export async function copyLicenses(copies, folder) {
  await mkdir(path.join(folder, LICENSES), { recursive: true });
  for (const { from, to } of copies) {
    await access(from).catch(() => {
      throw new Error(`No license file: ${from}`);
    });
    await copyFile(from, path.join(folder, to));
  }
}

/** @param {string} file */
export function ignored(file) {
  if (file === '') return false;
  const own = file.slice(1);
  if (NOT_SHIPPED.test(own)) return true;
  return !SHIPPED.some(
    (kept) =>
      own === kept.replace(/\/$/, '') ||
      (kept.endsWith('/') && own.startsWith(kept)) ||
      kept.startsWith(`${own}/`),
  );
}

/** Everything in one `Projoloop` folder, so the zip unpacks as one folder. */
async function intoOneFolder(/** @type {string} */ folder) {
  const inner = path.join(folder, 'Projoloop');
  const files = await readdir(folder);
  await mkdir(inner);
  for (const file of files) {
    await rename(path.join(folder, file), path.join(inner, file));
  }
}

/** Electron's interface languages but English. */
async function englishOnly(/** @type {string} */ folder) {
  const locales = path.join(folder, 'locales');
  for (const file of await readdir(locales)) {
    if (file !== 'en-US.pak') await rm(path.join(locales, file));
  }
}

/** @type {import('@electron-forge/shared-types').ForgeConfig} */
export default {
  outDir: 'release',
  packagerConfig: {
    name: 'Projoloop',
    executableName: 'Projoloop',
    icon: 'assets/icon/projoloop',
    asar: { unpack: '**/*.node' },
    prune: false,
    ignore: ignored,
    win32metadata: {
      ProductName: 'Projoloop',
      FileDescription: 'Projoloop',
    },
  },
  rebuildConfig: { onlyModules: [] },
  makers: [{ name: '@electron-forge/maker-zip', platforms: ['win32'] }],
  hooks: {
    async postPackage(_config, { outputPaths }) {
      for (const folder of outputPaths) {
        await englishOnly(folder);
        await copyFile(
          'THIRD_PARTY_NOTICES.md',
          path.join(folder, 'THIRD_PARTY_NOTICES.md'),
        );
        await copyLicenses(licenseCopies(packageJson.dependencies), folder);
        await intoOneFolder(folder);
      }
    },
    async postMake(_config, results) {
      for (const result of results) {
        result.artifacts = await Promise.all(
          result.artifacts.map(async (made) => {
            if (!made.endsWith('.zip')) return made;
            const named = path.join(
              'release',
              `Projoloop-${packageJson.version}-win-${result.arch}.zip`,
            );
            await rename(made, named);
            return named;
          }),
        );
      }
      return results;
    },
  },
};
