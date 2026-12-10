import {
  expect,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { attachLastRead, launch } from './launch';

export interface OpenedApp {
  app: ElectronApplication;
  page: Page;
  dataFolder: string;
}

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface HeldApp extends OpenedApp {
  file: string;
  switches: string;
  own: boolean;
  startBounds: Bounds;
}

const RESET_TIMEOUT_MS = 10_000;

let held: HeldApp | undefined;

export const test = base.extend<object, { closesTheSharedApp: undefined }>({
  closesTheSharedApp: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's needs from this pattern, and this one needs none.
    async ({}, use) => {
      await use(undefined);
      await closeApp();
    },
    { scope: 'worker', auto: true },
  ],
});

export const OWN_APP = { tag: '@own-app' };

export async function openApp(
  options: { switches?: string[] } = {},
): Promise<OpenedApp> {
  if (test.info().tags.includes(OWN_APP.tag)) return openOwnApp(options);
  const file = test.info().file;
  const switches = (options.switches ?? []).join(' ');
  if (held?.file === file && held.switches === switches) {
    return held;
  }
  await closeApp();
  held = await hold(await launch(options), { file, switches, own: false });
  return held;
}

export async function openOwnApp(
  options: Parameters<typeof launch>[0] = {},
): Promise<OpenedApp> {
  await closeApp();
  held = await hold(await launch(options), {
    file: '',
    switches: '',
    own: true,
  });
  return held;
}

async function hold(
  opened: OpenedApp,
  key: Pick<HeldApp, 'file' | 'switches' | 'own'>,
): Promise<HeldApp> {
  const id = await editorId(opened);
  const startBounds = await opened.app.evaluate(
    ({ BrowserWindow }, windowId) =>
      BrowserWindow.fromId(windowId)?.getBounds() ?? {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
      },
    id,
  );
  return { ...opened, ...key, startBounds };
}

async function editorId({ app, page }: OpenedApp): Promise<number> {
  const editor = await app.browserWindow(page);
  return editor.evaluate((window: { id: number }) => window.id);
}

export async function releaseApp(): Promise<void> {
  await attachLastRead();
  if (held && !held.own && (await reset(held))) return;
  await closeApp();
}

export async function closeApp(): Promise<void> {
  const closing = held;
  held = undefined;
  await closing?.app.close();
}

function clickMenuLine(app: ElectronApplication, id: string): Promise<void> {
  return app.evaluate(({ Menu }, itemId) => {
    Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click();
  }, id);
}

function appLeft(app: ElectronApplication, id: number) {
  return app.evaluate(({ BrowserWindow, Menu }, windowId) => {
    const menu = Menu.getApplicationMenu();
    return {
      windows: BrowserWindow.getAllWindows().length,
      projectOpen: menu?.getMenuItemById('close')?.enabled ?? true,
      recents: menu?.getMenuItemById('noRecents') === null,
      bounds: BrowserWindow.fromId(windowId)?.getBounds(),
    };
  }, id);
}

async function reset(opened: HeldApp): Promise<boolean> {
  const { app, page } = opened;
  try {
    const id = await editorId(opened);
    await clickMenuLine(app, 'close');
    await expect
      .poll(() => appLeft(app, id), { timeout: RESET_TIMEOUT_MS })
      .toMatchObject({ windows: 1, projectOpen: false });
    await clickMenuLine(app, 'clearRecents');
    await page.reload();
    await page
      .getByText('No projects yet.')
      .waitFor({ timeout: RESET_TIMEOUT_MS });
    await app.evaluate(
      ({ BrowserWindow }, { editor, bounds }) => {
        BrowserWindow.fromId(editor)?.setBounds(bounds);
      },
      { editor: id, bounds: opened.startBounds },
    );
    await expect
      .poll(() => appLeft(app, id), { timeout: RESET_TIMEOUT_MS })
      .toEqual({
        windows: 1,
        projectOpen: false,
        recents: false,
        bounds: opened.startBounds,
      });
    return true;
  } catch (error) {
    console.warn(
      `The shared app did not reset; the next test starts a fresh app. ${String(error)}`,
    );
    return false;
  }
}
