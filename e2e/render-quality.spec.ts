import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launch } from './launch';

let parent: string;
test.beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'projoloop-quality-'));
});
test.afterEach(async () => {
  await rm(parent, { recursive: true, force: true });
});

async function savedQuality(data: string): Promise<string | undefined> {
  const file = path.join(data, 'machine-settings.json');
  return (
    JSON.parse(await readFile(file, 'utf8')) as { renderQuality?: string }
  ).renderQuality;
}

test('the Render quality chosen in Settings is kept after a restart', async () => {
  const data = path.join(parent, 'Data');
  const openRender = async (
    page: Awaited<ReturnType<typeof launch>>['page'],
  ) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Render' })
      .click();
  };
  let { app, page } = await launch({ dataFolder: data });
  try {
    await openRender(page);
    await expect(page.getByRole('radio', { name: 'Balanced' })).toBeChecked();
    expect(await savedQuality(data)).toBeUndefined();
    await page.getByRole('radio', { name: 'High' }).check();
    await expect.poll(() => savedQuality(data)).toBe('high');
  } finally {
    await app.close();
  }

  ({ app, page } = await launch({ dataFolder: data }));
  try {
    await openRender(page);
    await expect(page.getByRole('radio', { name: 'High' })).toBeChecked();
  } finally {
    await app.close();
  }
});

async function savedRate(data: string): Promise<number | undefined> {
  const file = path.join(data, 'machine-settings.json');
  return (JSON.parse(await readFile(file, 'utf8')) as { frameRate?: number })
    .frameRate;
}

test('the Frame rate chosen in Settings is kept after a restart (238)', async () => {
  const data = path.join(parent, 'Data');
  const rateChoice = async (
    page: Awaited<ReturnType<typeof launch>>['page'],
    name: string,
  ) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Render' })
      .click();
    return page
      .getByRole('group', { name: 'Frame rate' })
      .getByRole('button', { name });
  };
  let { app, page } = await launch({ dataFolder: data });
  try {
    await expect(await rateChoice(page, '60 fps')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const thirty = page
      .getByRole('group', { name: 'Frame rate' })
      .getByRole('button', { name: '30 fps' });
    await thirty.click();
    await expect(thirty).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await app.close();
  }
  expect(await savedRate(data)).toBe(30);

  ({ app, page } = await launch({ dataFolder: data }));
  try {
    await expect(await rateChoice(page, '30 fps')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  } finally {
    await app.close();
  }
});

const CPU_DECODE_SWITCH = 'disable-accelerated-video-decode';

type Launched = Awaited<ReturnType<typeof launch>>;

function startedOnCpu(app: Launched['app']): Promise<boolean> {
  return app.evaluate(
    ({ app: main }, name) => main.commandLine.hasSwitch(name),
    CPU_DECODE_SWITCH,
  );
}

function gpuVideoDecode(app: Launched['app']): Promise<string> {
  return app.evaluate(
    ({ app: main }) => main.getGPUFeatureStatus().video_decode,
  );
}

async function savedDecoding(data: string): Promise<string | undefined> {
  const file = path.join(data, 'machine-settings.json');
  return (
    JSON.parse(await readFile(file, 'utf8')) as { videoDecoding?: string }
  ).videoDecoding;
}

test('videos decode on the CPU; GPU chosen in Settings applies at the next start (237)', async () => {
  const data = path.join(parent, 'Data');
  const decodingChoice = async (page: Launched['page'], name: string) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Render' })
      .click();
    return page
      .getByRole('group', { name: 'Video decoding' })
      .getByRole('button', { name });
  };
  let { app, page } = await launch({ dataFolder: data });
  try {
    expect(await startedOnCpu(app)).toBe(true);
    await expect.poll(() => gpuVideoDecode(app)).not.toBe('enabled');
    await expect(await decodingChoice(page, 'CPU')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const gpu = page
      .getByRole('group', { name: 'Video decoding' })
      .getByRole('button', { name: 'GPU' });
    await gpu.click();
    await expect(gpu).toHaveAttribute('aria-pressed', 'true');
    expect(await startedOnCpu(app)).toBe(true);
  } finally {
    await app.close();
  }
  expect(await savedDecoding(data)).toBe('gpu');

  ({ app, page } = await launch({ dataFolder: data }));
  try {
    expect(await startedOnCpu(app)).toBe(false);
    await expect(await decodingChoice(page, 'GPU')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  } finally {
    await app.close();
  }
});
