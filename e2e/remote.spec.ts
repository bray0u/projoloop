import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  expect,
  type ElectronApplication,
  type Locator,
  type Page,
} from '@playwright/test';
import { answerDialogs, createProject, prepareReady } from './launch';
import { OWN_APP, openApp, openOwnApp, releaseApp, test } from './shared-app';

let app: ElectronApplication;
let page: Page;
let parent: string;

test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-remote-'));
  ({ app, page } = await openApp());
  await answerDialogs(app, { folder: path.join(parent, 'Phone Show') });
  await createProject(page, path.join(parent, 'Phone Show'));
  await prepareReady(page);
});

test.afterEach(async () => {
  await releaseApp();
  await rm(parent, { recursive: true, force: true });
});

function phoneSwitch(settings: Locator, name: 'On' | 'Off') {
  return settings
    .getByRole('group', { name: 'Run from a phone' })
    .getByRole('button', { name, exact: true });
}

function listen(address: string) {
  const url = new URL(address);
  const heard: unknown[] = [];
  const state = { status: 0, ended: false };
  let rest = '';
  const request = http.get(
    { host: url.hostname, port: url.port, path: `/events${url.search}` },
    (response) => {
      state.status = response.statusCode ?? 0;
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        rest += chunk;
        const parts = rest.split('\n\n');
        rest = parts.pop() ?? '';
        for (const part of parts) {
          if (part.startsWith('data: ')) heard.push(JSON.parse(part.slice(6)));
        }
      });
      response.on('close', () => {
        state.ended = true;
      });
    },
  );
  request.on('error', () => {
    state.ended = true;
  });
  return {
    heard,
    state,
    last: () => heard.at(-1) as { blackout: boolean; held: boolean },
  };
}

test(
  'Remote: off by default; on, a phone with the key sees the show and blacks it out; Disconnect all and Off shut it',
  OWN_APP,
  async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Remote' })
      .click();
    await expect(
      settings.getByText('Off: nothing listens on the network'),
    ).toBeVisible();

    await phoneSwitch(settings, 'On').click();
    await expect(settings.locator('.phones-count')).toHaveText('None');
    await expect(settings.locator('.phone-address')).toHaveCount(0);
    await settings.getByRole('button', { name: 'Show code' }).click();
    await expect(
      settings.getByRole('img', { name: 'Code to scan with a phone' }),
    ).toBeVisible();
    const address = await settings.locator('.phone-address').innerText();
    const url = new URL(address);
    expect(url.searchParams.get('t')).toMatch(/^[\w-]{22}$/);

    const opened = await fetch(address);
    expect(opened.status).toBe(200);
    expect(await opened.text()).toContain('<html');
    expect((await fetch(url.origin)).status).toBe(403);
    expect((await fetch(`${url.origin}/?t=${'A'.repeat(22)}`)).status).toBe(
      403,
    );

    const phone = listen(address);
    await expect
      .poll(() => phone.last())
      .toMatchObject({
        name: 'Phone Show',
        blackout: false,
      });
    await expect(settings.locator('.phones-count')).toHaveText('1');

    const press = (kind: string) =>
      fetch(`${url.origin}/press`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-projoloop-token': url.searchParams.get('t') ?? '',
        },
        body: JSON.stringify({ kind }),
      });
    expect((await press('blackout')).status).toBe(204);
    await expect.poll(() => phone.last().blackout).toBe(true);
    await expect.poll(() => phone.last().held).toBe(true);
    expect((await press('release')).status).toBe(204);
    await page.waitForTimeout(600);
    expect(phone.last()).toMatchObject({ blackout: true, held: true });
    expect((await press('quit')).status).toBe(400);

    await settings.getByRole('button', { name: 'Disconnect all' }).click();
    await expect.poll(() => phone.state.ended).toBe(true);
    await expect(settings.locator('.phones-count')).toHaveText('None');
    expect((await fetch(address)).status).toBe(403);
    await expect(settings.locator('.phone-address')).not.toHaveText(address);
    const renewed = await settings.locator('.phone-address').innerText();
    expect((await fetch(renewed)).status).toBe(200);

    await phoneSwitch(settings, 'Off').click();
    await expect
      .poll(() =>
        fetch(renewed).then(
          () => 'answers',
          () => 'refused',
        ),
      )
      .toBe('refused');
  },
);

test(
  'the phone page draws the show with nothing refused by its content security policy',
  OWN_APP,
  async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Remote' })
      .click();
    await phoneSwitch(settings, 'On').click();
    await settings.getByRole('button', { name: 'Show code' }).click();
    const address = await settings.locator('.phone-address').innerText();

    const opened = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, url) => {
      const phone = new BrowserWindow({ show: false });
      const messages: string[] = [];
      Object.assign(globalThis, { phoneMessages: messages });
      phone.webContents.on('console-message', (details) => {
        messages.push(details.message);
      });
      void phone.loadURL(url);
    }, address);
    const phone = await opened;
    await expect(
      phone.getByRole('heading', { name: 'Phone Show' }),
    ).toBeVisible();
    const messages = await app.evaluate(
      () => (globalThis as { phoneMessages?: string[] }).phoneMessages ?? [],
    );
    expect(
      messages.filter((line) => /Content.Security.Policy/i.test(line)),
    ).toEqual([]);
  },
);

test('Remote stays on at the next start, with a new key', async () => {
  const data = path.join(parent, 'Own data');
  ({ app, page } = await openOwnApp({ dataFolder: data }));
  await answerDialogs(app, { folder: path.join(parent, 'Own Show') });
  await createProject(page, path.join(parent, 'Own Show'));
  await prepareReady(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const openRemote = async (dialog: typeof settings) => {
    await dialog
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Remote' })
      .click();
  };
  await openRemote(settings);
  await phoneSwitch(settings, 'On').click();
  await settings.getByRole('button', { name: 'Show code' }).click();
  const first = await settings.locator('.phone-address').innerText();

  await releaseApp();
  ({ app, page } = await openOwnApp({ dataFolder: data }));
  await page.getByRole('button', { name: /^Settings/ }).click();
  const again = page.getByRole('dialog', { name: 'Settings' });
  await openRemote(again);
  await again.getByRole('button', { name: 'Show code' }).click();
  const second = await again.locator('.phone-address').innerText();
  expect(second).not.toBe(first);
  expect((await fetch(second)).status).toBe(200);
});

test(
  'with the output showing and healthy, the phone releases Blackout',
  OWN_APP,
  async () => {
    await page.getByRole('button', { name: 'Show on display…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Show on display' });
    await dialog.getByRole('combobox', { name: 'Display' }).click();
    await page.getByRole('listbox').getByRole('option').first().click();
    await dialog.getByRole('button', { name: 'Show' }).click();
    await expect
      .poll(() =>
        app.windows().some((window) => window.url() === 'about:blank'),
      )
      .toBe(true);
    await page.bringToFront();

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Remote' })
      .click();
    await phoneSwitch(settings, 'On').click();
    await settings.getByRole('button', { name: 'Show code' }).click();
    const address = await settings.locator('.phone-address').innerText();
    const url = new URL(address);
    const phone = listen(address);
    const press = (kind: string) =>
      fetch(`${url.origin}/press`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-projoloop-token': url.searchParams.get('t') ?? '',
        },
        body: JSON.stringify({ kind }),
      });
    await expect.poll(() => phone.last()).toMatchObject({ held: false });
    await press('blackout');
    await expect
      .poll(() => phone.last())
      .toMatchObject({ blackout: true, held: false });
    await press('release');
    await expect.poll(() => phone.last().blackout).toBe(false);
  },
);
