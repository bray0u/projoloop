import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { linearToSrgb, srgbToLinear } from '../src/domain/values';
import {
  answerDialogs,
  brightness,
  openTab,
  prepareReady,
  choose,
  chooseBlend,
  createProject,
  goOnAir,
  previewDrawn,
  showOnDisplay,
} from './launch';
import { OWN_APP, openApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Scene 1 Show') });
  await createProject(page, path.join(parent, 'Scene 1 Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

function previewBrightness(
  points: [x: number, y: number][],
): Promise<number[]> {
  return brightness(app, page, 'Scene 1', points);
}

test('the window opens from app:// and shows the Layers view', async () => {
  expect(page.url()).toBe('app://projoloop/index.html');
  await expect(
    page
      .getByRole('navigation', { name: 'Scenes' })
      .getByRole('tab', { name: 'Scene 1', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
  const layers = page.getByRole('navigation', { name: 'Layers' });
  await expect(
    layers.getByRole('button', { name: /^Layer 1, / }),
  ).toBeVisible();
  await expect(
    layers.getByRole('button', { name: 'Layer 1, Gradient', exact: true }),
  ).toHaveText('Layer 1 - Gradient');
  await expect(
    page.getByRole('complementary', { name: 'Inspector' }),
  ).toBeVisible();
});

test('the preview shows the default black-to-white gradient', async () => {
  await previewDrawn(page);

  const across = await previewBrightness([
    [0.02, 0.5],
    [0.25, 0.5],
    [0.5, 0.5],
    [0.75, 0.5],
    [0.98, 0.5],
  ]);
  expect(across[0]).toBeLessThan(40);
  expect(across[4]).toBeGreaterThan(215);
  expect(across).toEqual([...across].sort((a, b) => a - b));

  const stops = [0.1, 0.25, 0.5, 0.75];
  const expected = stops.map((x) => 255 * linearToSrgb(srgbToLinear(x)));
  await expect
    .poll(async () => {
      const read = await previewBrightness(stops.map((x) => [x, 0.5]));
      return read.every(
        (value, index) => Math.abs(value - (expected[index] ?? 0)) <= 3,
      )
        ? 'matches'
        : `${read.join()} for ${expected.map(Math.round).join()}`;
    })
    .toBe('matches');

  const down = await previewBrightness([
    [0.5, 0.05],
    [0.5, 0.5],
    [0.5, 0.95],
  ]);
  expect(Math.max(...down) - Math.min(...down)).toBeLessThanOrEqual(3);
});

test('the preview keeps the 16:9 frame inside its area', async () => {
  const preview = page.getByRole('img', { name: 'Preview of Scene 1' });
  await expect
    .poll(async () => {
      const box = await preview.boundingBox();
      return box && box.height > 0 ? box.width / box.height : 0;
    })
    .toBeCloseTo(16 / 9, 1);
});

test('the version crosses the preload bridge from the main process', async () => {
  const info = await page.evaluate(() => window.projoloop.getAppInfo());
  expect(info.name).toBe('Projoloop');
  expect(info.version).toMatch(/^\d+\.\d+\.\d+$/);
});

test('the interface cannot reach Node or Electron', async () => {
  const exposed = await page.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    process: typeof (globalThis as { process?: unknown }).process,
    api: Object.keys(window.projoloop),
  }));
  expect(exposed).toEqual({
    require: 'undefined',
    process: 'undefined',
    api: [
      'getAppInfo',
      'showHistory',
      'onHistoryCommand',
      'placeStart',
      'checkPlace',
      'chooseLocation',
      'newProject',
      'openProject',
      'saveProject',
      'closeProject',
      'confirmClose',
      'onFileCommand',
      'showOnAir',
      'onWorkspaceCommand',
      'listBackups',
      'readBackup',
      'backupBeforeRestore',
      'backupStatus',
      'onBackupStatus',
      'chooseRecordFile',
      'writeRecord',
      'finishRecord',
      'chooseLut',
      'readLut',
      'chooseMedia',
      'addMedia',
      'resolveMedia',
      'projectFonts',
      'addFont',
      'locateMedia',
      'locateIn',
      'relinkMedia',
      'cameraPairings',
      'pairCamera',
      'cameraSettings',
      'openCameraSettings',
      'screenSurfaces',
      'pickScreen',
      'audioPairings',
      'pairAudio',
      'controllerPairings',
      'pairController',
      'displays',
      'onDisplaysChanged',
      'displayAssignments',
      'assignDisplay',
      'theme',
      'chooseTheme',
      'onThemeChanged',
      'columns',
      'saveColumns',
      'shadersTrying',
      'saveShadersTrying',
      'shadersPerScene',
      'saveShadersPerScene',
      'padRate',
      'savePadRate',
      'tooltipDelay',
      'saveTooltipDelay',
      'renderQuality',
      'saveRenderQuality',
      'frameRate',
      'saveFrameRate',
      'videoDecoding',
      'saveVideoDecoding',
      'drivenFirst',
      'saveDrivenFirst',
      'perfGraph',
      'savePerfGraph',
      'outputsClosable',
      'saveOutputsClosable',
      'myPresets',
      'savePreset',
      'renamePreset',
      'deletePreset',
      'myShaderPresets',
      'saveShaderPreset',
      'renameShaderPreset',
      'deleteShaderPreset',
      'shaderStills',
      'showPresets',
      'saveShowPresets',
      'machineLoad',
      'readLink',
      'scenePictures',
      'saveScenePicture',
      'remoteStatus',
      'setRemote',
      'disconnectRemotes',
      'onRemoteChanged',
      'onRemotePress',
      'showRemote',
      'oscStatus',
      'setOsc',
      'onOscChanged',
      'onOscMessage',
      'startState',
      'openRecent',
      'locateRecent',
      'removeRecent',
      'dismissStopped',
      'setStartup',
      'onOpenSettings',
      'onOpenKeys',
      'onOpenRecent',
      'onRecentsChanged',
    ],
  });
});

test('navigation and new windows are blocked', async () => {
  await prepareReady(page);
  await app.evaluate(({ BrowserWindow }) => {
    const [editor] = BrowserWindow.getAllWindows();
    if (!editor) throw new Error('No editor window.');
    Object.assign(globalThis, {
      navigationRefused: new Promise<boolean>((resolve) => {
        editor.webContents.once('will-navigate', (event) => {
          resolve(event.defaultPrevented);
        });
      }),
    });
  });

  const opened = await page.evaluate(() => {
    const child = window.open('https://example.com/');
    window.location.href = 'https://example.com/';
    return child !== null;
  });
  const refused = await app.evaluate(
    () =>
      (globalThis as unknown as { navigationRefused: Promise<boolean> })
        .navigationRefused,
  );
  expect({ opened, refused }).toEqual({ opened: false, refused: true });
  const windows = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      url: window.webContents.getURL(),
      loading: window.webContents.isLoading(),
    })),
  );
  expect(windows).toEqual([
    { url: 'app://projoloop/index.html', loading: false },
  ]);
});

const field = (name: string) => page.getByRole('textbox', { name });
const choice = (name: string) => page.getByRole('combobox', { name });

async function commit(name: string, value: string): Promise<void> {
  await field(name).fill(value);
  await field(name).press('Enter');
}

async function expectBrightness(
  point: [x: number, y: number],
  bounds: { above?: number; below?: number },
): Promise<void> {
  await expect
    .poll(async () => {
      const [value = -1] = await previewBrightness([point]);
      return value > (bounds.above ?? -1) && value < (bounds.below ?? 256);
    })
    .toBe(true);
}

function menuItem(id: string) {
  return app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    return item ? { label: item.label, enabled: item.enabled } : undefined;
  }, id);
}

function clickMenuItem(id: string) {
  return app.evaluate(({ Menu }, itemId) => {
    Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click();
  }, id);
}

function pressCtrl(keyCode: string) {
  return app.evaluate(({ BrowserWindow }, key) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
    for (const type of ['keyDown', 'keyUp'] as const) {
      contents?.sendInputEvent({ type, keyCode: key, modifiers: ['control'] });
    }
  }, keyCode);
}

test('View shows Prepare, Map and Run from its menu lines and from Ctrl+1, Ctrl+2 and Ctrl+3', async () => {
  const views = page.getByRole('navigation', { name: 'Workspaces' });
  const shown = views.locator('button[aria-pressed="true"]');
  expect(await menuItem('view.prepare')).toEqual({
    label: 'Prepare',
    enabled: true,
  });
  await expect(shown).toHaveText('Prepare');
  await clickMenuItem('view.map');
  await expect(shown).toHaveText('Map');
  await clickMenuItem('view.run');
  await expect(shown).toHaveText('Run');
  await clickMenuItem('view.prepare');
  await expect(shown).toHaveText('Prepare');
  await pressCtrl('2');
  await expect(shown).toHaveText('Map');
  await pressCtrl('3');
  await expect(shown).toHaveText('Run');
  await pressCtrl('1');
  await expect(shown).toHaveText('Prepare');
});

test('F1 opens Keys and bindings on the place with the focus, and Help > Keys and bindings opens it too', async () => {
  const sheet = page.getByRole('dialog', { name: 'Keys and bindings' });
  const opened = sheet.getByRole('button', { expanded: true });
  expect(await menuItem('keys')).toEqual({
    label: 'Keys and bindings',
    enabled: true,
  });
  const layer = page.getByRole('button', { name: /^Layer 1, / });
  await layer.focus();
  await expect(layer).toBeFocused();
  await page.keyboard.press('F1');
  await expect(opened).toHaveText([/Layers and effects/, /Everywhere/]);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(layer).toBeFocused();
  await clickMenuItem('keys');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Your bindings…' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});

test('F1 right after View > Map opens Keys and bindings on Map', async () => {
  await clickMenuItem('view.map');
  await page.keyboard.press('F1');
  await expect(
    page
      .getByRole('dialog', { name: 'Keys and bindings' })
      .getByRole('button', { expanded: true }),
  ).toHaveText([/Map/, /Everywhere/]);
});

test(
  'On Air turns off View > Prepare and Restore a backup…, and Leave turns them on again',
  OWN_APP,
  async () => {
    await showOnDisplay(app, page);
    await goOnAir(page);
    await expect
      .poll(() => menuItem('view.prepare'))
      .toEqual({ label: 'Prepare', enabled: false });
    expect(await menuItem('restore')).toMatchObject({ enabled: false });
    expect(await menuItem('view.map')).toMatchObject({ enabled: true });
    await page.getByRole('button', { name: /^LIVE.*Leave$/ }).click();
    await expect
      .poll(() => menuItem('view.prepare'))
      .toEqual({ label: 'Prepare', enabled: true });
    expect(await menuItem('restore')).toMatchObject({ enabled: true });
  },
);

test('the first layer is selected at start, its Gradient one tab away', async () => {
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(
    inspector.getByRole('heading', { name: 'Layer 1' }),
  ).toBeVisible();
  await expect(inspector.getByRole('tab', { name: 'Source' })).toHaveAttribute(
    'data-tip',
    'Visual source: Gradient',
  );
  await openTab(page, 'Source');
  await expect(field('Angle (°)')).toHaveValue('0');
  expect(await menuItem('undo')).toEqual({ label: 'Undo', enabled: false });
  expect(await menuItem('redo')).toEqual({ label: 'Redo', enabled: false });
});

test('a hover shows the app’s own tooltip at once, and the system’s none', async () => {
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const source = inspector.getByRole('tab', { name: 'Source' });
  await source.hover();
  const tooltip = page.locator('.tooltip');
  await expect(tooltip).toHaveText('Visual source: Gradient', {
    timeout: 300,
  });
  const [tab, tip] = await Promise.all([
    source.boundingBox(),
    tooltip.boundingBox(),
  ]);
  expect(tip && tab && tip.y >= tab.y + tab.height).toBe(true);
  expect(await page.locator('[title]').count()).toBe(0);
  await source.click();
  await page.waitForTimeout(100);
  await expect(tooltip).toHaveCount(0);
  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);
});

test(
  'Tooltip delay (ms) in Settings, Appearance makes the first tip wait',
  OWN_APP,
  async () => {
    const setDelay = async (ms: string) => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      const settings = page.getByRole('dialog', { name: 'Settings' });
      await settings.getByRole('button', { name: 'Appearance' }).click();
      const typed = settings.getByRole('textbox', {
        name: 'Tooltip delay (ms)',
      });
      await typed.fill(ms);
      await typed.press('Enter');
      await expect(
        settings.getByRole('slider', { name: 'Tooltip delay (ms)' }),
      ).toHaveValue(ms);
      await settings.getByRole('button', { name: 'Close' }).click();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(400);
    };
    await setDelay('500');
    const tooltip = page.locator('.tooltip');
    await page
      .getByRole('complementary', { name: 'Inspector' })
      .getByRole('tab', { name: 'Source' })
      .hover();
    await page.waitForTimeout(200);
    await expect(tooltip).toHaveCount(0);
    await expect(tooltip).toHaveText('Visual source: Gradient', {
      timeout: 1000,
    });
  },
);

test('at the narrowest window the project header keeps one row, nothing past its edge', async () => {
  const bar = page.locator('.project-bar');
  const wide = await bar.boundingBox();
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(600, 900);
  });
  await expect
    .poll(() => page.evaluate(() => window.innerWidth))
    .toBeLessThan(1220);
  const narrow = await bar.evaluate((header) => {
    const box = header.getBoundingClientRect();
    const edge = box.right - parseFloat(getComputedStyle(header).paddingRight);
    return {
      height: box.height,
      past: [...header.children]
        .filter((part) => part.getBoundingClientRect().right > edge + 0.5)
        .map((part) => part.className),
    };
  });
  expect(narrow).toEqual({ height: wide?.height, past: [] });
});

test('changing the angle turns the gradient; Undo and Redo follow', async () => {
  await openTab(page, 'Source');
  await previewDrawn(page);
  await expectBrightness([0.02, 0.5], { below: 40 });

  await commit('Angle (°)', '90');
  await expectBrightness([0.5, 0.03], { below: 60 });
  await expectBrightness([0.5, 0.97], { above: 200 });
  const across = await previewBrightness([
    [0.05, 0.5],
    [0.95, 0.5],
  ]);
  expect(Math.abs((across[0] ?? 0) - (across[1] ?? 255))).toBeLessThanOrEqual(
    3,
  );
  await expect
    .poll(() => menuItem('undo'))
    .toEqual({ label: 'Undo Change angle', enabled: true });

  await page.keyboard.press('Control+z');
  await expect(field('Angle (°)')).toHaveValue('0');
  await expectBrightness([0.02, 0.5], { below: 40 });
  await expectBrightness([0.98, 0.5], { above: 215 });
  await expect
    .poll(() => menuItem('redo'))
    .toEqual({ label: 'Redo Change angle', enabled: true });
  expect(await menuItem('undo')).toEqual({ label: 'Undo', enabled: false });

  await clickMenuItem('redo');
  await expect(field('Angle (°)')).toHaveValue('90');
  await expectBrightness([0.5, 0.03], { below: 60 });
  await clickMenuItem('undo');
  await expect(field('Angle (°)')).toHaveValue('0');

  await page.keyboard.press('Control+y');
  await expect(field('Angle (°)')).toHaveValue('90');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+z');
  await expect(field('Angle (°)')).toHaveValue('90');
});

test('a value outside its range is refused and the picture stays', async () => {
  await openTab(page, 'Source');
  await previewDrawn(page);
  await commit('Angle (°)', '400');
  await expect(page.getByRole('alert')).toHaveText(
    'Enter a number from 0 to 360.',
  );
  await expect(field('Angle (°)')).toHaveValue('400');
  expect(await menuItem('undo')).toEqual({ label: 'Undo', enabled: false });
  await expectBrightness([0.02, 0.5], { below: 40 });

  await field('Angle (°)').press('Escape');
  await expect(field('Angle (°)')).toHaveValue('0');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Ctrl+Z in a field with uncommitted text undoes the text, not the project', async () => {
  await openTab(page, 'Source');
  await commit('Angle (°)', '90');
  await field('Angle (°)').pressSequentially('5');
  await expect(field('Angle (°)')).toHaveValue('905');
  await page.keyboard.press('Control+z');
  expect(await menuItem('undo')).toEqual({
    label: 'Undo Change angle',
    enabled: true,
  });
  await field('Angle (°)').press('Escape');
  await expect(field('Angle (°)')).toHaveValue('90');
});

test('the Radial type draws from the center out, and the repeat modes repeat it', async () => {
  await openTab(page, 'Source');
  await previewDrawn(page);
  await choose(choice('Type'), 'radial');
  await expectBrightness([0.5, 0.5], { below: 40 });
  await expectBrightness([0.5, 0.02], { above: 215 });
  await expectBrightness([0.02, 0.5], { above: 240 });

  await commit('Radius', '0.25');
  await expectBrightness([0.5, 0.8], { above: 240 });
  await expectBrightness([0.5, 0.95], { above: 240 });

  await choose(choice('Repeat'), 'repeat');
  await expectBrightness([0.5, 0.8], { below: 160 });
  await expectBrightness([0.5, 0.95], { above: 170 });

  await choose(choice('Repeat'), 'mirror');
  await expectBrightness([0.5, 0.8], { above: 170 });
  await expectBrightness([0.5, 0.95], { below: 160 });

  await choose(choice('Repeat'), 'none');
  await commit('Center X', '0.25');
  await commit('Center Y', '0.75');
  await expectBrightness([0.25, 0.75], { below: 40 });
  await expectBrightness([0.25, 0.25], { above: 240 });
  await expectBrightness([0.75, 0.75], { above: 240 });
});

test('the Angular type sweeps one turn around the center', async () => {
  await openTab(page, 'Source');
  await previewDrawn(page);
  await choose(choice('Type'), 'angular');
  await expectBrightness([0.9, 0.56], { below: 70 });
  await expectBrightness([0.9, 0.44], { above: 215 });
  await expectBrightness([0.1, 0.5], { above: 100, below: 160 });

  await commit('Angle (°)', '90');
  await expectBrightness([0.47, 0.9], { below: 70 });
  await expectBrightness([0.53, 0.9], { above: 215 });
});

test('color stops change the picture', async () => {
  await openTab(page, 'Source');
  await previewDrawn(page);
  const stops = page.getByRole('group', { name: 'Color stops' });
  const color = stops.getByRole('textbox', { name: 'Color' });
  await color.fill('#FFFFFF');
  await color.press('Enter');
  await expectBrightness([0.02, 0.5], { above: 240 });

  await stops.getByRole('button', { name: 'Add stop' }).click();
  await expect(stops.getByRole('textbox', { name: 'Position' })).toHaveValue(
    '0.5',
  );
  await color.fill('#000000');
  await color.press('Enter');
  await expectBrightness([0.5, 0.5], { below: 40 });
  await expectBrightness([0.98, 0.5], { above: 215 });

  await stops.getByRole('button', { name: 'Delete stop 2' }).click();
  await stops.getByRole('button', { name: 'Confirm delete' }).click();
  await expectBrightness([0.5, 0.5], { above: 240 });
  await expect(stops.getByRole('button', { name: /^Stop \d+$/ })).toHaveCount(
    2,
  );
});

test('the layer opacity and visibility change the picture', async () => {
  await previewDrawn(page);
  await page.getByRole('button', { name: /^Layer 1, / }).click();

  await commit('Opacity (%)', '50');
  await expectBrightness([0.98, 0.5], { above: 165, below: 205 });

  await page.getByRole('checkbox', { name: 'Visible' }).uncheck();
  await expectBrightness([0.98, 0.5], { below: 10 });

  await page.keyboard.press('Control+z');
  await expectBrightness([0.98, 0.5], { above: 165, below: 205 });
  await page.keyboard.press('Control+z');
  await expectBrightness([0.98, 0.5], { above: 215 });
});

test('a Solid color layer on top covers the gradient, and its blend mode mixes them', async () => {
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page
    .getByRole('dialog', { name: 'Add layer' })
    .getByRole('button', { name: 'Solid color' })
    .click();
  await expectBrightness([0.02, 0.5], { above: 245 });

  await openTab(page, 'Source');
  await commit('Color', '#808080');
  await expectBrightness([0.02, 0.5], { above: 118, below: 138 });

  await openTab(page, 'Layer');
  await chooseBlend(page, 'Multiply');
  await expectBrightness([0.02, 0.5], { below: 25 });
  await expectBrightness([0.98, 0.5], { above: 118, below: 138 });

  await chooseBlend(page, 'Add');
  await expectBrightness([0.02, 0.5], { above: 118, below: 138 });
  await expectBrightness([0.98, 0.5], { above: 245 });

  await chooseBlend(page, 'Difference');
  await expectBrightness([0.98, 0.5], { above: 215, below: 240 });
});
