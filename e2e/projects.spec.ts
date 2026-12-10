import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import {
  answerDialogs,
  brightness,
  launch,
  openTab,
  createProject,
  createProjectOnSource,
  previewDrawn,
} from './launch';

let app: ElectronApplication | undefined;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-e2e-'));
});

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  await rm(parent, { recursive: true, force: true });
});

async function start(dataFolder?: string): Promise<ElectronApplication> {
  const launched = await launch(dataFolder ? { dataFolder } : {});
  page = launched.page;
  app = launched.app;
  return app;
}

function running(): ElectronApplication {
  if (!app) throw new Error('The app is not running.');
  return app;
}

async function quit(): Promise<void> {
  const running = app;
  app = undefined;
  await running?.close();
}

const saveStatus = () => page.getByRole('group', { name: 'Save status' });
const angle = () => page.getByRole('textbox', { name: 'Angle (°)' });

function windowTitle(running: ElectronApplication) {
  return running.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.getTitle(),
  );
}

async function savedAngle(folder: string): Promise<unknown> {
  const text = await readFile(path.join(folder, 'project.json'), 'utf8');
  const project = JSON.parse(text) as {
    scenes: { layers: { source: { parameters: { angle: unknown } } }[] }[];
  };
  return project.scenes[0]?.layers[0]?.source.parameters.angle;
}

async function newProject(folder: string): Promise<void> {
  await answerDialogs(await start(), { folder });
  await createProject(page, folder);
  await expect(saveStatus()).toHaveText(/Saved/);
}

async function turnTo(degrees: string): Promise<void> {
  await openTab(page, 'Source');
  await angle().fill(degrees);
  await angle().press('Enter');
}

test('New project: a form checks the name, makes a missing location, and starts there next time', async () => {
  await start(path.join(parent, 'Data'));
  await mkdir(path.join(parent, 'Gigs', 'Taken'), { recursive: true });
  await page.getByRole('button', { name: 'New project' }).click();
  const form = page.getByRole('dialog', { name: 'New project' });
  const name = form.getByRole('textbox', { name: 'Name' });
  const location = form.getByRole('textbox', { name: 'Location' });
  const create = form.getByRole('button', { name: 'Create' });

  await location.fill(path.join(parent, 'Gigs'));
  await name.fill('Taken');
  await expect(form.getByRole('alert')).toHaveText(
    'Taken is already in this location.',
  );
  await expect(create).toBeDisabled();
  expect(
    await page.evaluate((place) => window.projoloop.newProject(place), {
      name: 'Taken',
      location: path.join(parent, 'Gigs'),
    }),
  ).toMatchObject({
    kind: 'failed',
    reasons: ['Taken is already in this location.'],
  });
  await name.fill('Club 12/03');
  await expect(form.getByRole('alert')).toHaveText('A name can’t hold "/".');

  const made = path.join(parent, 'Gigs', 'Festival 2027');
  await location.fill(made);
  await name.fill('Main stage');
  await expect(form).toContainText(`Creates ${path.join(made, 'Main stage')}`);
  await expect(form).toContainText(
    'This location does not exist yet: Create makes it.',
  );
  await name.press('Enter');
  await expect(saveStatus()).toHaveText(/Saved/);
  expect(
    await readFile(path.join(made, 'Main stage', 'project.json'), 'utf8'),
  ).toContain('"schemaVersion"');

  await running().evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById('new')?.click();
  });
  await expect(name).toHaveValue('My project');
  await expect(location).toHaveValue(made);
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
});

test('Create leaves the focus on Change source…; Settings closed with Escape gives it back to its button', async () => {
  await start();
  await createProjectOnSource(page, path.join(parent, 'Focus Show'));
  await expect(saveStatus()).toHaveText(/Saved/);
  await expect(page.getByRole('tab', { name: 'Source' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Change source…' }),
  ).toBeFocused();

  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(settings).toBeFocused();
});

test('the start screen offers New project and Open… and the notice', async () => {
  const running = await start();
  await expect(page.getByRole('heading', { name: 'Projoloop' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open…' })).toBeVisible();
  await expect(
    page.getByRole('complementary', { name: 'Photosensitivity' }),
  ).toContainText('photosensitive people');
  expect(await windowTitle(running)).toBe('Projoloop');

  expect(
    await page.evaluate(
      (folder) => window.projoloop.openRecent(folder),
      parent,
    ),
  ).toEqual({ kind: 'canceled' });
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
});

test('edit, quit, reopen: the same picture', async () => {
  const folder = path.join(parent, 'Reopen Show');
  await newProject(folder);
  await expect
    .poll(() => windowTitle(running()))
    .toBe('Reopen Show — Projoloop');
  await running().evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.once(
      'page-title-updated',
      (_event, title) => {
        Object.assign(globalThis, { pageTitle: title });
      },
    );
  });
  await page.evaluate(() => {
    document.title = 'Page title';
  });
  await expect
    .poll(() =>
      running().evaluate(
        () => (globalThis as { pageTitle?: string }).pageTitle,
      ),
    )
    .toBe('Page title');
  expect(await windowTitle(running())).toBe('Reopen Show — Projoloop');

  await turnTo('90');
  await expect(saveStatus()).toHaveText(/Saved/);
  await quit();
  expect(await savedAngle(folder)).toBe(90);

  await answerDialogs(await start(), { folder });
  await page.getByRole('button', { name: 'Open…' }).click();
  await openTab(page, 'Source');
  await expect(angle()).toHaveValue('90');
  await previewDrawn(page);
  await expect
    .poll(async () => {
      const [top = 255, bottom = 0] = await brightness(
        running(),
        page,
        'Scene 1',
        [
          [0.5, 0.03],
          [0.5, 0.97],
        ],
      );
      return top < 60 && bottom > 200;
    })
    .toBe(true);
});

test('an invalid project.json opens nothing and stays untouched', async () => {
  const folder = path.join(parent, 'Broken');
  await mkdir(folder);
  await writeFile(path.join(folder, 'project.json'), '{ nope');
  await answerDialogs(await start(), { folder });
  await page.getByRole('button', { name: 'Open…' }).click();

  const alert = page.getByRole('alert');
  await expect(
    alert.getByRole('heading', { name: 'Could not open Broken' }),
  ).toBeVisible();
  await expect(alert).toContainText('it is not valid JSON');
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  expect(await readFile(path.join(folder, 'project.json'), 'utf8')).toBe(
    '{ nope',
  );
});

test('a failed save shows Save failed, and Retry save recovers', async () => {
  const folder = path.join(parent, 'Lost Show');
  await newProject(folder);
  await rm(folder, { recursive: true });

  await turnTo('90');
  await expect(saveStatus()).toContainText(
    'Save failed. The folder can no longer be found.',
  );

  await mkdir(folder);
  await saveStatus().getByRole('button', { name: 'Retry save' }).click();
  await expect(saveStatus()).toHaveText(/Saved/);
  expect(await savedAngle(folder)).toBe(90);
});

test('quitting after a failed save asks, and Close without saving quits', async () => {
  const folder = path.join(parent, 'Lost Show');
  await newProject(folder);
  await rm(folder, { recursive: true });
  await turnTo('90');
  await expect(saveStatus()).toContainText('Save failed');

  await answerDialogs(running(), { close: 'discard' });
  await quit();
});

test('after the interface crashes, quitting closes at once with no save question', async () => {
  await newProject(path.join(parent, 'Crash Show'));
  await running().evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer();
  });
  await expect
    .poll(() =>
      running().evaluate(
        ({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.webContents.isCrashed() ?? false,
      ),
    )
    .toBe(true);
  const crashed = running();
  app = undefined;
  const closed = await Promise.race([
    crashed.close().then(() => 'closed'),
    new Promise((done) => {
      setTimeout(() => {
        done('still open');
      }, 15_000);
    }),
  ]);
  if (closed !== 'closed') crashed.process().kill();
  expect(closed).toBe('closed');
});

async function machineSettings(data: string): Promise<Record<string, unknown>> {
  const text = await readFile(path.join(data, 'machine-settings.json'), 'utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

test('quitting leaves no unexpected stop; the last project reopens at start when asked; a stop shows the banner instead', async () => {
  const data = path.join(parent, 'Data');
  const folder = path.join(parent, 'Stop Show');
  const settingsFile = path.join(data, 'machine-settings.json');
  await answerDialogs(await start(data), { folder });
  await createProject(page, folder);
  await expect(saveStatus()).toHaveText(/Saved/);
  await expect
    .poll(async () => (await machineSettings(data))['openProject'])
    .toEqual({ folder, name: 'Stop Show' });
  await quit();

  const kept = await machineSettings(data);
  expect(kept['openProject']).toBeUndefined();
  expect(kept['recents']).toHaveLength(1);

  await writeFile(settingsFile, JSON.stringify({ ...kept, startup: 'reopen' }));
  await start(data);
  await expect(saveStatus()).toHaveText(/Saved/);
  await openTab(page, 'Source');
  await expect(angle()).toBeVisible();
  await expect(page.getByText('OFF AIR')).toBeVisible();
  await quit();

  await writeFile(
    settingsFile,
    JSON.stringify({
      ...(await machineSettings(data)),
      openProject: { folder, name: 'Stop Show' },
    }),
  );
  await start(data);
  const banner = page.getByRole('region', { name: 'Unexpected stop' });
  await expect(
    banner.getByRole('heading', {
      name: 'Projoloop stopped unexpectedly while Stop Show was open',
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  expect((await machineSettings(data))['openProject']).toBeUndefined();
  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toHaveCount(0);
  await page.getByRole('button', { name: 'Open project Stop Show' }).click();
  await openTab(page, 'Source');
  await expect(angle()).toBeVisible();
});

test('a closed project is on the start screen as a card, opens from it, and Settings there lists this computer only', async () => {
  const folder = path.join(parent, 'Card Show');
  await newProject(folder);
  await turnTo('30');
  await expect(saveStatus()).toHaveText(/Saved/);
  await running().evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById('close')?.click();
  });
  const recents = page.getByRole('region', { name: 'Recent projects' });
  await expect(recents.getByRole('listitem')).toHaveCount(1);
  await expect(recents.getByText('Today')).toBeVisible();
  await expect(recents.getByText(folder)).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Unexpected stop' }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Settings…' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const sections = settings.getByRole('navigation', {
    name: 'Settings sections',
  });
  await expect(sections.getByRole('button')).toHaveText([
    'Startup',
    'Appearance',
    'Render',
    'Remote',
  ]);
  await sections.getByRole('button', { name: 'Startup' }).click();
  await settings
    .getByRole('button', { name: 'Reopen the last project' })
    .click();
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);

  await page.getByRole('button', { name: 'Open project Card Show' }).click();
  await openTab(page, 'Source');
  await expect(angle()).toHaveValue('30');
});

test('Close project returns to the start screen, and the project opens again', async () => {
  const folder = path.join(parent, 'Again Show');
  await newProject(folder);
  await turnTo('45');
  await expect(saveStatus()).toHaveText(/Saved/);

  await running().evaluate(({ Menu }) => {
    Menu.getApplicationMenu()?.getMenuItemById('close')?.click();
  });
  await expect(page.getByRole('button', { name: 'Open…' })).toBeVisible();
  await expect.poll(() => windowTitle(running())).toBe('Projoloop');

  await page.getByRole('button', { name: 'Open…' }).click();
  await openTab(page, 'Source');
  await expect(angle()).toHaveValue('45');
  await previewDrawn(page);
});

function menuLine(id: string) {
  return running().evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(itemId);
    return item ? { label: item.label, enabled: item.enabled } : undefined;
  }, id);
}

function clickMenuLine(id: string) {
  return running().evaluate(({ Menu }, itemId) => {
    Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click();
  }, id);
}

test('File > Open recent opens another project, Clear list empties it, and Quit Projoloop closes the project first', async () => {
  const data = path.join(parent, 'Data');
  const first = path.join(parent, 'First Show');
  const second = path.join(parent, 'Second Show');
  await answerDialogs(await start(data), { folder: first });
  await createProject(page, first);
  await turnTo('30');
  await expect(saveStatus()).toHaveText(/Saved/);
  await clickMenuLine('close');
  await createProject(page, second);
  await expect(saveStatus()).toHaveText(/Saved/);

  await expect
    .poll(() => menuLine('recent.0'))
    .toEqual({ label: 'Second Show', enabled: false });
  expect(await menuLine('recent.1')).toEqual({
    label: 'First Show',
    enabled: true,
  });
  await clickMenuLine('recent.1');
  await expect
    .poll(() => windowTitle(running()))
    .toBe('First Show — Projoloop');
  await openTab(page, 'Source');
  await expect(angle()).toHaveValue('30');
  await expect
    .poll(() => menuLine('recent.0'))
    .toEqual({ label: 'First Show', enabled: false });

  await clickMenuLine('clearRecents');
  await expect
    .poll(() => menuLine('noRecents'))
    .toEqual({ label: 'No projects yet', enabled: false });
  expect((await machineSettings(data))['recents']).toEqual([]);

  const closed = running().waitForEvent('close');
  await clickMenuLine('quit');
  await closed;
  app = undefined;
  expect((await machineSettings(data))['openProject']).toBeUndefined();
});
