import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  emptyMachineSettings,
  entriesFor,
  machineDataFolder,
  MACHINE_SETTINGS_FILE,
  readMachineSettings,
  readMachineSettingsSync,
  startSwitches,
  withEntry,
  withOpenProject,
  writeMachineSettings,
} from './machine-settings';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'projoloop-machine-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe('machine settings', () => {
  it('starts empty without a file, and with a damaged or foreign one', async () => {
    expect(await readMachineSettings(folder)).toEqual(emptyMachineSettings());
    await writeFile(path.join(folder, MACHINE_SETTINGS_FILE), '{oops');
    expect(await readMachineSettings(folder)).toEqual(emptyMachineSettings());
    await writeFile(path.join(folder, MACHINE_SETTINGS_FILE), '{"version":9}');
    expect(await readMachineSettings(folder)).toEqual(emptyMachineSettings());
  });

  it('keeps the chosen theme, and has none before the user is asked', async () => {
    expect((await readMachineSettings(folder)).theme).toBeUndefined();
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"neon"}',
    );
    expect(await readMachineSettings(folder)).toEqual(emptyMachineSettings());
  });

  it('keeps the column widths, and drops a bad one without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      columns: { preview: 600 },
    });
    expect((await readMachineSettings(folder)).columns).toEqual({
      preview: 600,
    });
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","columns":{"layers":null,"preview":500,"inspector":600}}',
    );
    const read = await readMachineSettings(folder);
    expect(read.theme).toBe('contrast');
    expect(read.columns).toEqual({ preview: 500 });
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","columns":"wide"}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('keeps the tooltip delay, and drops a bad one without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      tooltipDelay: 400,
    });
    expect((await readMachineSettings(folder)).tooltipDelay).toBe(400);
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","tooltipDelay":5000}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('keeps the pad rate and the shaders per scene, and drops bad ones without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      padRate: 60,
      shadersPerScene: 4,
    });
    const kept = await readMachineSettings(folder);
    expect([kept.padRate, kept.shadersPerScene]).toEqual([60, 4]);
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","padRate":61,"shadersPerScene":9}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('keeps whether output windows close On Air, and drops a bad value without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      outputsClosable: false,
    });
    expect((await readMachineSettings(folder)).outputsClosable).toBe(false);
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","outputsClosable":"no"}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('keeps the Render quality, and drops a bad one without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      renderQuality: 'high',
    });
    expect((await readMachineSettings(folder)).renderQuality).toBe('high');
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","renderQuality":"ultra"}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('reads a Render quality saved as Fast, a step that is gone, as none', async () => {
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","renderQuality":"fast"}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('keeps the Inspector’s order, and drops a bad one without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      drivenFirst: true,
    });
    expect((await readMachineSettings(folder)).drivenFirst).toBe(true);
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","drivenFirst":"yes"}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('keeps the recent projects, the startup choice, and the open project', async () => {
    const recent = {
      folder: 'D:/Shows/Warehouse Set',
      name: 'Warehouse Set',
      projectId: 'p1',
      firstSceneId: null,
      openedAt: '2026-11-18T10:00:00.000Z',
    };
    const open = { folder: recent.folder, name: recent.name };
    const settings = withOpenProject(
      { ...emptyMachineSettings(), recents: [recent], startup: 'reopen' },
      open,
    );
    await writeMachineSettings(folder, settings);
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      recents: [recent],
      startup: 'reopen',
      openProject: open,
    });
    const closed = withOpenProject(settings, undefined);
    expect(closed).not.toHaveProperty('openProject');
    expect(closed.recents).toEqual([recent]);
    expect(withOpenProject(emptyMachineSettings(), undefined)).toEqual(
      emptyMachineSettings(),
    );
  });

  it('starts on the start screen, with no recent project', async () => {
    await writeFile(path.join(folder, MACHINE_SETTINGS_FILE), '{"version":1}');
    expect(await readMachineSettings(folder)).toMatchObject({
      recents: [],
      startup: 'start',
    });
  });

  it('keeps entries by project and writes them back readable', async () => {
    let settings = withEntry(
      emptyMachineSettings(),
      'linkedMedia',
      'p1',
      'm1',
      'D:/a.mp4',
    );
    settings = withEntry(settings, 'linkedMedia', 'p1', 'm2', 'D:/b.mp4');
    settings = withEntry(settings, 'cameras', 'p2', 's1', {
      deviceId: 'd',
      label: 'Cam',
    });
    settings = withEntry(settings, 'audio', 'p1', 'a1', { kind: 'system' });
    settings = withEntry(settings, 'audio', 'p1', 'a2', {
      kind: 'device',
      deviceId: 'mic',
      label: 'Line in',
    });
    settings = withEntry(settings, 'controllers', 'p1', 'c1', {
      kind: 'midi',
      input: { id: 'in', name: 'Pads' },
      output: null,
    });
    settings = withEntry(settings, 'controllers', 'p1', 'c2', {
      kind: 'gamepad',
      model: 'Xbox',
    });
    settings = withEntry(settings, 'controllers', 'p1', 'c3', null);
    settings = withEntry(settings, 'displays', 'p1', 'o1', {
      displayId: '202',
      label: 'EPSON PJ',
      width: 1920,
      height: 1080,
    });
    const inside = path.join(folder, 'Projoloop Data');
    await writeMachineSettings(inside, settings);
    expect(await readMachineSettings(inside)).toEqual({
      ...emptyMachineSettings(),
      linkedMedia: { p1: { m1: 'D:/a.mp4', m2: 'D:/b.mp4' } },
      cameras: { p2: { s1: { deviceId: 'd', label: 'Cam' } } },
      audio: {
        p1: {
          a1: { kind: 'system' },
          a2: { kind: 'device', deviceId: 'mic', label: 'Line in' },
        },
      },
      controllers: {
        p1: {
          c1: { kind: 'midi', input: { id: 'in', name: 'Pads' }, output: null },
          c2: { kind: 'gamepad', model: 'Xbox' },
          c3: null,
        },
      },
      displays: {
        p1: {
          o1: {
            displayId: '202',
            label: 'EPSON PJ',
            width: 1920,
            height: 1080,
          },
        },
      },
    });
    expect(
      await readFile(path.join(inside, MACHINE_SETTINGS_FILE), 'utf8'),
    ).toMatch(/^\{\n {2}"version": 1,/);
  });
});

describe('machineDataFolder', () => {
  const base = {
    exePath: path.join('apps', 'Projoloop.exe'),
    userDataPath: 'user',
  };
  it('sits beside the application when packaged, in user data otherwise, or where the test says', () => {
    expect(
      machineDataFolder({ ...base, isPackaged: true, override: undefined }),
    ).toBe(path.join('apps', 'Projoloop Data'));
    expect(
      machineDataFolder({ ...base, isPackaged: false, override: undefined }),
    ).toBe(path.join('user', 'Projoloop Data'));
    expect(
      machineDataFolder({ ...base, isPackaged: true, override: 'T' }),
    ).toBe('T');
  });
});

describe('entriesFor', () => {
  const settings = withEntry(
    withEntry(
      withEntry(emptyMachineSettings(), 'controllers', 'p1', 'c1', {
        kind: 'gamepad',
        model: 'Xbox',
      }),
      'controllers',
      'p1',
      'c2',
      null,
    ),
    'controllers',
    'p2',
    'c3',
    { kind: 'gamepad', model: 'Other' },
  );

  it('returns the asked IDs saved under the project, without null ones', () => {
    expect(
      entriesFor(settings, 'controllers', 'p1', ['c1', 'c2', 'c3', 'c4']),
    ).toEqual({ c1: { kind: 'gamepad', model: 'Xbox' } });
  });

  it('is empty without a project, settings, or saved project', () => {
    expect(entriesFor(settings, 'controllers', undefined, ['c1'])).toEqual({});
    expect(entriesFor(undefined, 'controllers', 'p1', ['c1'])).toEqual({});
    expect(entriesFor(settings, 'cameras', 'p1', ['c1'])).toEqual({});
  });
});

describe('Video decoding (237)', () => {
  it('is kept, and a bad one is dropped without losing the rest', async () => {
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      videoDecoding: 'gpu',
    });
    expect((await readMachineSettings(folder)).videoDecoding).toBe('gpu');
    await writeFile(
      path.join(folder, MACHINE_SETTINGS_FILE),
      '{"version":1,"theme":"contrast","videoDecoding":"both"}',
    );
    expect(await readMachineSettings(folder)).toEqual({
      ...emptyMachineSettings(),
      theme: 'contrast',
    });
  });

  it('is read before the app is ready: the same settings, empty without a readable file', async () => {
    expect(readMachineSettingsSync(folder)).toEqual(emptyMachineSettings());
    await writeFile(path.join(folder, MACHINE_SETTINGS_FILE), '{oops');
    expect(readMachineSettingsSync(folder)).toEqual(emptyMachineSettings());
    await writeMachineSettings(folder, {
      ...emptyMachineSettings(),
      videoDecoding: 'gpu',
      theme: 'contrast',
    });
    expect(readMachineSettingsSync(folder)).toEqual(
      await readMachineSettings(folder),
    );
    expect(readMachineSettingsSync(folder).videoDecoding).toBe('gpu');
  });

  it('starts Chromium without GPU video decoding, unless GPU is chosen', () => {
    expect(startSwitches(emptyMachineSettings())).toEqual([
      'disable-accelerated-video-decode',
    ]);
    expect(
      startSwitches({ ...emptyMachineSettings(), videoDecoding: 'cpu' }),
    ).toEqual(['disable-accelerated-video-decode']);
    expect(
      startSwitches({ ...emptyMachineSettings(), videoDecoding: 'gpu' }),
    ).toEqual([]);
  });
});
