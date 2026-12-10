import { describe, expect, it } from 'vitest';
import {
  APP_INFO_CHANNEL,
  FILE_COMMAND_CHANNEL,
  HISTORY_COMMAND_CHANNEL,
  HISTORY_STATE_CHANNEL,
  PROJECT_CLOSE_CHANNEL,
  PROJECT_CONFIRM_CLOSE_CHANNEL,
  PROJECT_NEW_CHANNEL,
  PROJECT_PLACE_CHECK_CHANNEL,
  PROJECT_PLACE_CHOOSE_CHANNEL,
  PROJECT_OPEN_CHANNEL,
  PROJECT_SAVE_CHANNEL,
  type FileCommand,
  type HistoryCommand,
} from '../domain/bridge';
import { createNewProject } from '../domain/new-project';
import { sequentialIds } from '../domain/test-ids';
import { createApi, type IpcPort } from './api';

function fakeIpc(answer?: unknown) {
  const invoked: [string, unknown][] = [];
  const sent: [string, unknown][] = [];
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const ipc: IpcPort = {
    invoke(channel, payload) {
      invoked.push([channel, payload]);
      return Promise.resolve(answer);
    },
    send(channel, payload) {
      sent.push([channel, payload]);
    },
    on(channel, listener) {
      const set = listeners.get(channel) ?? new Set();
      listeners.set(channel, set.add(listener));
      return () => set.delete(listener);
    },
  };
  const fromMain = (channel: string, payload: unknown) => {
    for (const listener of listeners.get(channel) ?? []) listener(payload);
  };
  return { ipc, invoked, sent, fromMain };
}

describe('createApi', () => {
  it('exposes exactly the agreed functions', () => {
    expect(Object.keys(createApi(fakeIpc().ipc))).toEqual([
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
    ]);
  });

  it('asks main what the start screen shows, and checks the answer', async () => {
    const state = {
      recents: [
        {
          folder: 'D:\\Shows\\Warehouse Set',
          name: 'Warehouse Set',
          openedAt: '2026-11-18T10:00:00.000Z',
          missing: false,
          picture: new Uint8Array([1]),
        },
      ],
      stopped: null,
      startup: 'reopen',
    };
    const { ipc, invoked } = fakeIpc(state);
    await expect(createApi(ipc).startState()).resolves.toEqual(state);
    expect(invoked).toEqual([['start:state', undefined]]);
    await expect(
      createApi(fakeIpc({ ...state, startup: 'party' }).ipc).startState(),
    ).rejects.toThrow();
    await expect(
      createApi(
        fakeIpc({ ...state, recents: [{ folder: '' }] }).ipc,
      ).startState(),
    ).rejects.toThrow();
  });

  it('opens, locates, and removes a recent project by its folder', async () => {
    const opened = fakeIpc({ kind: 'canceled' });
    await expect(createApi(opened.ipc).openRecent('D:\\A')).resolves.toEqual({
      kind: 'canceled',
    });
    const located = fakeIpc('different');
    await expect(createApi(located.ipc).locateRecent('D:\\A')).resolves.toBe(
      'different',
    );
    await expect(
      createApi(fakeIpc('elsewhere').ipc).locateRecent('D:\\A'),
    ).rejects.toThrow();
    const removed = fakeIpc();
    await createApi(removed.ipc).removeRecent('D:\\A');
    expect([...opened.invoked, ...located.invoked, ...removed.invoked]).toEqual(
      [
        ['recent:open', { folder: 'D:\\A' }],
        ['recent:locate', { folder: 'D:\\A' }],
        ['recent:remove', { folder: 'D:\\A' }],
      ],
    );
  });

  it('tells main the banner was dismissed and what to do at startup', async () => {
    const { ipc, invoked } = fakeIpc();
    const api = createApi(ipc);
    await api.dismissStopped();
    await api.setStartup('reopen');
    expect(invoked).toEqual([
      ['start:dismiss-stopped', undefined],
      ['startup:set', 'reopen'],
    ]);
  });

  it('hears the menu ask for Settings, until told to stop', () => {
    const { ipc, fromMain } = fakeIpc();
    let heard = 0;
    const stop = createApi(ipc).onOpenSettings(() => {
      heard += 1;
    });
    fromMain('settings:open', undefined);
    fromMain('another:channel', undefined);
    stop();
    fromMain('settings:open', undefined);
    expect(heard).toBe(1);
  });

  it('hears the menu ask for the keys sheet, until told to stop', () => {
    const { ipc, fromMain } = fakeIpc();
    let heard = 0;
    const stop = createApi(ipc).onOpenKeys(() => {
      heard += 1;
    });
    fromMain('keys:open', undefined);
    fromMain('settings:open', undefined);
    stop();
    fromMain('keys:open', undefined);
    expect(heard).toBe(1);
  });

  it("hears the menu's Open recent with a checked folder, until told to stop", () => {
    const { ipc, fromMain } = fakeIpc();
    const heard: string[] = [];
    const stop = createApi(ipc).onOpenRecent((folder) => heard.push(folder));
    fromMain('recent:menu-open', { folder: 'D:\\A' });
    fromMain('recent:menu-open', { folder: '' });
    fromMain('recent:menu-open', 'D:\\B');
    stop();
    fromMain('recent:menu-open', { folder: 'D:\\C' });
    expect(heard).toEqual(['D:\\A']);
  });

  it('hears that the recent list changed, until told to stop', () => {
    const { ipc, fromMain } = fakeIpc();
    let heard = 0;
    const stop = createApi(ipc).onRecentsChanged(() => {
      heard += 1;
    });
    fromMain('recents:changed', undefined);
    stop();
    fromMain('recents:changed', undefined);
    expect(heard).toBe(1);
  });

  it('asks main for the displays and hears when they change, checking both', async () => {
    const display = {
      id: '202',
      label: 'EPSON PJ',
      width: 1920,
      height: 1080,
      editor: false,
    };
    const { ipc, invoked, fromMain } = fakeIpc([display]);
    const api = createApi(ipc);
    await expect(api.displays()).resolves.toEqual([display]);
    expect(invoked).toEqual([['displays:list', undefined]]);
    const heard: unknown[] = [];
    api.onDisplaysChanged((displays) => heard.push(displays));
    fromMain('displays:changed', [{ ...display, width: -1 }]);
    fromMain('displays:changed', []);
    expect(heard).toEqual([[]]);
    await expect(
      createApi(fakeIpc([{ id: '' }]).ipc).displays(),
    ).rejects.toThrow();
  });

  it('asks main for scene pictures and hands it new ones, checking what comes back', async () => {
    const project = '00000000-0000-4000-8000-000000000001';
    const scene = '00000000-0000-4000-8000-000000000002';
    const picture = new Uint8Array([1, 2, 3]);
    const { ipc, invoked } = fakeIpc({ [scene]: picture });
    const api = createApi(ipc);
    await expect(api.scenePictures(project, [scene])).resolves.toEqual({
      [scene]: picture,
    });
    await api.saveScenePicture(project, scene, picture);
    expect(invoked).toEqual([
      ['scene-pictures:read', { projectId: project, sceneIds: [scene] }],
      ['scene-pictures:save', { projectId: project, sceneId: scene, picture }],
    ]);
    await expect(
      createApi(fakeIpc({ [scene]: 'text' }).ipc).scenePictures(project, []),
    ).rejects.toThrow();
    await expect(
      createApi(fakeIpc({ 'not-a-scene': picture }).ipc).scenePictures(
        project,
        [],
      ),
    ).rejects.toThrow();
  });

  it('asks main for the theme, saves a choice, and hears changes, checking both', async () => {
    const state = { choice: null, system: 'contrast' };
    const { ipc, invoked, fromMain } = fakeIpc(state);
    const api = createApi(ipc);
    await expect(api.theme()).resolves.toEqual(state);
    await api.chooseTheme('system');
    expect(invoked).toEqual([
      ['theme:get', undefined],
      ['theme:set', 'system'],
    ]);
    const heard: unknown[] = [];
    const stop = api.onThemeChanged((changed) => heard.push(changed));
    fromMain('theme:changed', { choice: 'neon', system: 'standard' });
    fromMain('theme:changed', { choice: 'contrast', system: 'standard' });
    stop();
    fromMain('theme:changed', { choice: 'standard', system: 'standard' });
    expect(heard).toEqual([{ choice: 'contrast', system: 'standard' }]);
    await expect(
      createApi(fakeIpc({ choice: 'neon', system: 'standard' }).ipc).theme(),
    ).rejects.toThrow();
  });

  it('asks main for the column widths and saves new ones, dropping a bad width', async () => {
    const { ipc, invoked } = fakeIpc({ layers: 300, preview: 'wide' });
    const api = createApi(ipc);
    await expect(api.columns()).resolves.toEqual({ layers: 300 });
    await api.saveColumns({ preview: 500 });
    expect(invoked).toEqual([
      ['columns:get', undefined],
      ['columns:set', { preview: 500 }],
    ]);
  });

  it('lists and reads backups through main, checking each answer', async () => {
    const project = createNewProject(sequentialIds());
    const id = { place: 'project', file: '2026-12-08T10-05-07-042Z.json' };
    const entry = {
      state: 'ok',
      id,
      at: 1,
      kind: 'timed',
      counts: null,
      size: { scenes: 1, layers: 1 },
    };
    const listing = fakeIpc([entry]);
    await expect(createApi(listing.ipc).listBackups()).resolves.toEqual([
      entry,
    ]);
    await expect(
      createApi(fakeIpc([{ ...entry, at: 'now' }]).ipc).listBackups(),
    ).rejects.toThrow();
    const reading = fakeIpc({ ok: true, project });
    await expect(
      createApi(reading.ipc).readBackup(
        id as Parameters<ReturnType<typeof createApi>['readBackup']>[0],
      ),
    ).resolves.toEqual({ ok: true, project });
    expect(reading.invoked).toEqual([['backup:read', id]]);
    await expect(
      createApi(fakeIpc({ ok: true, project: { scenes: 1 } }).ipc).readBackup(
        id as Parameters<ReturnType<typeof createApi>['readBackup']>[0],
      ),
    ).resolves.toEqual({ ok: false });
    const before = fakeIpc({ ok: true });
    await expect(createApi(before.ipc).backupBeforeRestore()).resolves.toEqual({
      ok: true,
    });
    expect(before.invoked).toEqual([['backup:before-restore', undefined]]);
  });

  it('reads and hears the backup status, dropping what is not one', async () => {
    const { ipc, fromMain } = fakeIpc({ kind: 'ok' });
    const api = createApi(ipc);
    await expect(api.backupStatus()).resolves.toEqual({ kind: 'ok' });
    const heard: unknown[] = [];
    const stop = api.onBackupStatus((status) => heard.push(status));
    fromMain('backup:status-changed', { kind: 'failed', reason: 'Disk full.' });
    fromMain('backup:status-changed', { kind: 'gone' });
    stop();
    fromMain('backup:status-changed', { kind: 'ok' });
    expect(heard).toEqual([{ kind: 'failed', reason: 'Disk full.' }]);
  });

  it('tells main the On Air state for its menu', () => {
    const { ipc, sent } = fakeIpc();
    const api = createApi(ipc);
    api.showOnAir(true);
    api.showOnAir(false);
    expect(sent).toEqual([
      ['menu:on-air', true],
      ['menu:on-air', false],
    ]);
  });

  it('hears the view the menu shows, dropping what is not a view', () => {
    const { ipc, fromMain } = fakeIpc();
    const heard: unknown[] = [];
    const stop = createApi(ipc).onWorkspaceCommand((workspace) =>
      heard.push(workspace),
    );
    fromMain('workspace:command', 'map');
    fromMain('workspace:command', 'scene');
    fromMain('workspace:command', 3);
    fromMain('workspace:command', 'run');
    stop();
    fromMain('workspace:command', 'prepare');
    expect(heard).toEqual(['map', 'run']);
  });

  it('reads and sets Remote through main, checking each status', async () => {
    const status = {
      on: true,
      phones: 2,
      address: 'http://192.168.1.2:47820/?t=k',
    };
    const { ipc, invoked } = fakeIpc(status);
    const api = createApi(ipc);
    await expect(api.remoteStatus()).resolves.toEqual(status);
    await expect(api.setRemote(true)).resolves.toEqual(status);
    await expect(api.disconnectRemotes()).resolves.toEqual(status);
    expect(invoked).toEqual([
      ['remote:status', undefined],
      ['remote:set', true],
      ['remote:disconnect-all', undefined],
    ]);
    await expect(
      createApi(fakeIpc({ on: 'yes' }).ipc).remoteStatus(),
    ).rejects.toThrow();
  });

  it('hears Remote change and a phone press, dropping what is not one; tells main the show', () => {
    const { ipc, sent, fromMain } = fakeIpc();
    const api = createApi(ipc);
    const statuses: unknown[] = [];
    const presses: unknown[] = [];
    const stop = api.onRemoteChanged((status) => statuses.push(status));
    api.onRemotePress((press) => presses.push(press));
    fromMain('remote:changed', { on: false, phones: 0, address: null });
    fromMain('remote:changed', { on: false });
    fromMain('remote:press', { kind: 'recall', preset: 'p1' });
    fromMain('remote:press', { kind: 'on-air' });
    stop();
    fromMain('remote:changed', { on: true, phones: 1, address: null });
    expect(statuses).toEqual([{ on: false, phones: 0, address: null }]);
    expect(presses).toEqual([{ kind: 'recall', preset: 'p1' }]);
    api.showRemote(null);
    expect(sent).toEqual([['remote:show', null]]);
  });

  it('reads and sets OSC through main, checking each status', async () => {
    const status = {
      on: true,
      port: 8000,
      state: 'listening',
      address: '192.168.1.2',
    };
    const { ipc, invoked } = fakeIpc(status);
    const api = createApi(ipc);
    await expect(api.oscStatus()).resolves.toEqual(status);
    await expect(api.setOsc({ on: true, port: 8000 })).resolves.toEqual(status);
    expect(invoked).toEqual([
      ['osc:status', undefined],
      ['osc:set', { on: true, port: 8000 }],
    ]);
    await expect(
      createApi(fakeIpc({ on: 'yes' }).ipc).oscStatus(),
    ).rejects.toThrow();
  });

  it('hears OSC change and its messages, dropping what is not one', () => {
    const { ipc, fromMain } = fakeIpc();
    const api = createApi(ipc);
    const statuses: unknown[] = [];
    const messages: unknown[] = [];
    const stop = api.onOscChanged((status) => statuses.push(status));
    api.onOscMessage((message) => messages.push(message));
    const off = { on: false, port: 8000, state: 'off', address: null };
    fromMain('osc:changed', off);
    fromMain('osc:changed', { on: false });
    fromMain('osc:message', { address: '/a', value: 0.5, button: false });
    fromMain('osc:message', { address: 'a', value: 0.5, button: false });
    fromMain('osc:message', { address: '/a', value: 'x', button: false });
    stop();
    fromMain('osc:changed', { ...off, on: true });
    expect(statuses).toEqual([off]);
    expect(messages).toEqual([{ address: '/a', value: 0.5, button: false }]);
  });

  it('asks main for the shader mark and saves it; a bad mark reads as none', async () => {
    const { ipc, invoked } = fakeIpc(true);
    const api = createApi(ipc);
    await expect(api.shadersTrying()).resolves.toBe(true);
    await api.saveShadersTrying(false);
    expect(invoked).toEqual([
      ['shaders-trying:get', undefined],
      ['shaders-trying:set', false],
    ]);
    await expect(createApi(fakeIpc('x').ipc).shadersTrying()).resolves.toBe(
      false,
    );
  });

  it('asks main for the pad rate and saves a new one; a bad rate reads as 30', async () => {
    const { ipc, invoked } = fakeIpc(60);
    const api = createApi(ipc);
    await expect(api.padRate()).resolves.toBe(60);
    await api.savePadRate(10);
    expect(invoked).toEqual([
      ['pad-rate:get', undefined],
      ['pad-rate:set', 10],
    ]);
    await expect(createApi(fakeIpc(61).ipc).padRate()).resolves.toBe(30);
  });

  it('asks main for the shaders per scene and saves a new one; a bad count reads as 2', async () => {
    const { ipc, invoked } = fakeIpc(8);
    const api = createApi(ipc);
    await expect(api.shadersPerScene()).resolves.toBe(8);
    await api.saveShadersPerScene(1);
    expect(invoked).toEqual([
      ['shaders-per-scene:get', undefined],
      ['shaders-per-scene:set', 1],
    ]);
    await expect(createApi(fakeIpc(0).ipc).shadersPerScene()).resolves.toBe(2);
  });

  it('asks main for the tooltip delay and saves a new one; a bad delay reads as none', async () => {
    const { ipc, invoked } = fakeIpc(400);
    const api = createApi(ipc);
    await expect(api.tooltipDelay()).resolves.toBe(400);
    await api.saveTooltipDelay(250);
    expect(invoked).toEqual([
      ['tooltip-delay:get', undefined],
      ['tooltip-delay:set', 250],
    ]);
    const bad = createApi(fakeIpc(-5).ipc);
    await expect(bad.tooltipDelay()).resolves.toBe(0);
  });

  it('asks main for the Render quality and saves a new one; a bad one reads as Balanced', async () => {
    const { ipc, invoked } = fakeIpc('high');
    const api = createApi(ipc);
    await expect(api.renderQuality()).resolves.toBe('high');
    await api.saveRenderQuality('balanced');
    expect(invoked).toEqual([
      ['render-quality:get', undefined],
      ['render-quality:set', 'balanced'],
    ]);
    const bad = createApi(fakeIpc('ultra').ipc);
    await expect(bad.renderQuality()).resolves.toBe('balanced');
  });

  it('asks main for the frame rate and saves a new one; a bad one reads as 60 (238)', async () => {
    const { ipc, invoked } = fakeIpc(30);
    const api = createApi(ipc);
    await expect(api.frameRate()).resolves.toBe(30);
    await api.saveFrameRate(60);
    expect(invoked).toEqual([
      ['frame-rate:get', undefined],
      ['frame-rate:set', 60],
    ]);
    const bad = createApi(fakeIpc(144).ipc);
    await expect(bad.frameRate()).resolves.toBe(60);
  });

  it('asks main for Video decoding and saves a new one; a bad one reads as CPU (237)', async () => {
    const { ipc, invoked } = fakeIpc('gpu');
    const api = createApi(ipc);
    await expect(api.videoDecoding()).resolves.toBe('gpu');
    await api.saveVideoDecoding('cpu');
    expect(invoked).toEqual([
      ['video-decoding:get', undefined],
      ['video-decoding:set', 'cpu'],
    ]);
    const bad = createApi(fakeIpc('both').ipc);
    await expect(bad.videoDecoding()).resolves.toBe('cpu');
  });

  it('asks main whether driven settings come first and saves a new choice; a bad one reads as off', async () => {
    const { ipc, invoked } = fakeIpc(true);
    const api = createApi(ipc);
    await expect(api.drivenFirst()).resolves.toBe(true);
    await api.saveDrivenFirst(false);
    expect(invoked).toEqual([
      ['row-order:get', undefined],
      ['row-order:set', false],
    ]);
    const bad = createApi(fakeIpc('yes').ipc);
    await expect(bad.drivenFirst()).resolves.toBe(false);
  });

  it('asks main whether the performance graph shows and saves a new choice; a bad one reads as off', async () => {
    const { ipc, invoked } = fakeIpc(true);
    const api = createApi(ipc);
    await expect(api.perfGraph()).resolves.toBe(true);
    await api.savePerfGraph(false);
    expect(invoked).toEqual([
      ['perf-graph:get', undefined],
      ['perf-graph:set', false],
    ]);
    const bad = createApi(fakeIpc('yes').ipc);
    await expect(bad.perfGraph()).resolves.toBe(false);
  });

  it('asks main whether output windows close On Air and saves a new choice; a bad one reads as on', async () => {
    const { ipc, invoked } = fakeIpc(false);
    const api = createApi(ipc);
    await expect(api.outputsClosable()).resolves.toBe(false);
    await api.saveOutputsClosable(true);
    expect(invoked).toEqual([
      ['outputs-closable:get', undefined],
      ['outputs-closable:set', true],
    ]);
    const bad = createApi(fakeIpc('no').ipc);
    await expect(bad.outputsClosable()).resolves.toBe(true);
  });

  it('reads, saves, renames and deletes the user’s presets through main', async () => {
    const file = {
      effect: 'distort.blur',
      version: 1,
      name: 'Wide',
      values: {},
    };
    const { ipc, invoked } = fakeIpc([file]);
    const api = createApi(ipc);
    await expect(api.myPresets()).resolves.toEqual([file]);
    await api.savePreset(file);
    await api.renamePreset(file, 'Old');
    await api.deletePreset('distort.blur', 'Wide');
    expect(invoked).toEqual([
      ['presets:read', undefined],
      ['presets:save', file],
      ['presets:rename', { preset: file, from: 'Old' }],
      ['presets:delete', { target: 'distort.blur', name: 'Wide' }],
    ]);
    await expect(createApi(fakeIpc('lost').ipc).myPresets()).resolves.toEqual(
      [],
    );
  });

  it('asks main whether Add effect lists the presets and saves a new choice; a bad one reads as on', async () => {
    const { ipc, invoked } = fakeIpc(false);
    const api = createApi(ipc);
    await expect(api.showPresets()).resolves.toBe(false);
    await api.saveShowPresets(true);
    expect(invoked).toEqual([
      ['show-presets:get', undefined],
      ['show-presets:set', true],
    ]);
    await expect(createApi(fakeIpc('yes').ipc).showPresets()).resolves.toBe(
      true,
    );
  });

  it("asks main for the machine's load and checks it", async () => {
    const load = {
      cpuPercent: 12,
      ramBytes: 1e9,
      ramFree: 0.5,
      gpuPercent: 40,
      vramBytes: 2e8,
    };
    const { ipc, invoked } = fakeIpc(load);
    await expect(createApi(ipc).machineLoad()).resolves.toEqual(load);
    expect(invoked).toEqual([['machine-load:read', undefined]]);
    await expect(
      createApi(
        fakeIpc({ cpuPercent: -1, ramBytes: 0, ramFree: 0 }).ipc,
      ).machineLoad(),
    ).rejects.toThrow();
  });

  it('asks main for the Link session and checks it', async () => {
    const reading = { peers: 3, tempo: 124, phase: 2.5 };
    const { ipc, invoked } = fakeIpc(reading);
    await expect(createApi(ipc).readLink()).resolves.toEqual(reading);
    expect(invoked).toEqual([['link:read', undefined]]);
    await expect(createApi(fakeIpc(null).ipc).readLink()).resolves.toBeNull();
    await expect(
      createApi(fakeIpc({ peers: 1, tempo: 0, phase: 0 }).ipc).readLink(),
    ).rejects.toThrow();
  });

  it('asks main for display assignments and to assign one', async () => {
    const assignment = {
      displayId: '202',
      label: 'EPSON PJ',
      width: 1920,
      height: 1080,
    };
    const { ipc, invoked } = fakeIpc({ o1: assignment });
    const api = createApi(ipc);
    await expect(api.displayAssignments(['o1'])).resolves.toEqual({
      o1: assignment,
    });
    await api.assignDisplay('o2', null);
    expect(invoked).toEqual([
      ['displays:assignments', { destinationIds: ['o1'] }],
      ['displays:assign', { destinationId: 'o2', assignment: null }],
    ]);
  });

  it('asks main for audio pairings and to pair an input, and checks the answer', async () => {
    const { ipc, invoked } = fakeIpc({ a: { kind: 'system' } });
    const api = createApi(ipc);
    await expect(api.audioPairings(['a'])).resolves.toEqual({
      a: { kind: 'system' },
    });
    await api.pairAudio('b', { kind: 'device', deviceId: 'd', label: 'Mic' });
    expect(invoked).toEqual([
      ['audio:pairings', { inputIds: ['a'] }],
      [
        'audio:pair',
        {
          inputId: 'b',
          pairing: { kind: 'device', deviceId: 'd', label: 'Mic' },
        },
      ],
    ]);
    const bad = createApi(fakeIpc({ a: { kind: 'tape' } }).ipc);
    await expect(bad.audioPairings(['a'])).rejects.toThrow();
  });

  it('asks main to choose media and checks the answer', async () => {
    const { ipc, invoked } = fakeIpc({ kind: 'canceled' });
    await expect(createApi(ipc).chooseMedia('folder')).resolves.toEqual({
      kind: 'canceled',
    });
    expect(invoked).toEqual([['media:choose', { family: 'folder' }]]);
  });

  it('asks main for the project’s fonts and to add one', async () => {
    const listing = fakeIpc([{ file: 'a.ttf', url: 'u' }]);
    await expect(createApi(listing.ipc).projectFonts()).resolves.toEqual([
      { file: 'a.ttf', url: 'u' },
    ]);
    const adding = fakeIpc({ kind: 'added', file: 'a.ttf' });
    await expect(createApi(adding.ipc).addFont()).resolves.toEqual({
      kind: 'added',
      file: 'a.ttf',
    });
    expect([...listing.invoked, ...adding.invoked]).toEqual([
      ['fonts:list', undefined],
      ['fonts:add', undefined],
    ]);
    const bad = createApi(fakeIpc({ kind: 'added', file: '../a.ttf' }).ipc);
    await expect(bad.addFont()).rejects.toThrow();
  });

  it('refuses a media answer that is not one', async () => {
    const { ipc } = fakeIpc({ ok: true, media: [{ id: 'x' }] });
    await expect(createApi(ipc).addMedia(['c'], 'link')).rejects.toThrow();
  });

  it('asks main for the application information', async () => {
    const { ipc, invoked } = fakeIpc({ name: 'Projoloop', version: '0.1.0' });
    await expect(createApi(ipc).getAppInfo()).resolves.toEqual({
      name: 'Projoloop',
      version: '0.1.0',
    });
    expect(invoked).toEqual([[APP_INFO_CHANNEL, undefined]]);
  });

  it('rejects an answer that is not application information', async () => {
    const { ipc } = fakeIpc({ name: 'Projoloop' });
    await expect(createApi(ipc).getAppInfo()).rejects.toThrow();
  });

  it('sends what Undo and Redo would act on to main', () => {
    const { ipc, sent } = fakeIpc();
    createApi(ipc).showHistory({ undo: 'gradient.angle', redo: null });
    expect(sent).toEqual([
      [HISTORY_STATE_CHANNEL, { undo: 'gradient.angle', redo: null }],
    ]);
  });

  it('passes Undo and Redo commands from main to the listener', () => {
    const { ipc, fromMain } = fakeIpc();
    const heard: HistoryCommand[] = [];
    createApi(ipc).onHistoryCommand((command) => heard.push(command));
    fromMain(HISTORY_COMMAND_CHANNEL, 'undo');
    fromMain(HISTORY_COMMAND_CHANNEL, 'redo');
    fromMain('another:channel', 'undo');
    expect(heard).toEqual(['undo', 'redo']);
  });

  it('ignores a command it does not know', () => {
    const { ipc, fromMain } = fakeIpc();
    const heard: HistoryCommand[] = [];
    createApi(ipc).onHistoryCommand((command) => heard.push(command));
    fromMain(HISTORY_COMMAND_CHANNEL, 'delete-everything');
    fromMain(HISTORY_COMMAND_CHANNEL, undefined);
    expect(heard).toEqual([]);
  });

  it('stops listening when asked', () => {
    const { ipc, fromMain } = fakeIpc();
    const heard: HistoryCommand[] = [];
    const stop = createApi(ipc).onHistoryCommand((command) =>
      heard.push(command),
    );
    stop();
    fromMain(HISTORY_COMMAND_CHANNEL, 'undo');
    expect(heard).toEqual([]);
  });

  const project = createNewProject(sequentialIds());

  it('creates and opens projects through main and checks the answer', async () => {
    const opened = { kind: 'opened', name: 'My Show', project };
    const { ipc, invoked } = fakeIpc(opened);
    const api = createApi(ipc);
    const place = { name: 'My Show', location: 'D:\\Shows' };
    await expect(api.newProject(place)).resolves.toEqual(opened);
    await expect(api.openProject()).resolves.toEqual(opened);
    expect(invoked).toEqual([
      [PROJECT_NEW_CHANNEL, place],
      [PROJECT_OPEN_CHANNEL, undefined],
    ]);
  });

  it('asks main for the New project form’s place and checks each answer', async () => {
    const place = { name: 'My project', location: 'D:\\Shows' };
    await expect(createApi(fakeIpc(place).ipc).placeStart()).resolves.toEqual(
      place,
    );
    const check = { ok: true, folder: 'D:\\Shows\\Tour', makesLocation: false };
    const asked = fakeIpc(check);
    await expect(createApi(asked.ipc).checkPlace(place)).resolves.toEqual(
      check,
    );
    expect(asked.invoked).toEqual([[PROJECT_PLACE_CHECK_CHANNEL, place]]);
    const chosen = fakeIpc(null);
    await expect(
      createApi(chosen.ipc).chooseLocation('D:\\Shows'),
    ).resolves.toBeNull();
    expect(chosen.invoked).toEqual([
      [PROJECT_PLACE_CHOOSE_CHANNEL, 'D:\\Shows'],
    ]);
    await expect(
      createApi(fakeIpc({ ok: true }).ipc).checkPlace(place),
    ).rejects.toThrow();
  });

  it('passes a canceled or failed open through', async () => {
    const failed = { kind: 'failed', name: 'Old', reasons: ['Damaged.'] };
    await expect(createApi(fakeIpc(failed).ipc).openProject()).resolves.toEqual(
      failed,
    );
    await expect(
      createApi(fakeIpc({ kind: 'canceled' }).ipc).openProject(),
    ).resolves.toEqual({ kind: 'canceled' });
  });

  it('rejects an opened project that is not a valid project', async () => {
    const { ipc } = fakeIpc({
      kind: 'opened',
      name: 'My Show',
      project: { ...project, schemaVersion: 99 },
    });
    await expect(createApi(ipc).openProject()).rejects.toThrow(
      /schema version 99/,
    );
  });

  it('sends the project to save and checks the result', async () => {
    const { ipc, invoked } = fakeIpc({
      ok: false,
      reason: 'The disk is full.',
    });
    await expect(createApi(ipc).saveProject(project)).resolves.toEqual({
      ok: false,
      reason: 'The disk is full.',
    });
    expect(invoked).toEqual([[PROJECT_SAVE_CHANNEL, project]]);
    await expect(
      createApi(fakeIpc({ ok: 'yes' }).ipc).saveProject(project),
    ).rejects.toThrow();
  });

  it('tells main the project closed', async () => {
    const { ipc, invoked } = fakeIpc();
    await createApi(ipc).closeProject();
    expect(invoked).toEqual([[PROJECT_CLOSE_CHANNEL, undefined]]);
  });

  it('asks main to confirm closing and checks the choice', async () => {
    const { ipc, invoked } = fakeIpc('discard');
    await expect(createApi(ipc).confirmClose('Denied.')).resolves.toBe(
      'discard',
    );
    expect(invoked).toEqual([
      [PROJECT_CONFIRM_CLOSE_CHANNEL, { reason: 'Denied.' }],
    ]);
    await expect(
      createApi(fakeIpc('maybe').ipc).confirmClose('Denied.'),
    ).rejects.toThrow();
  });

  it('passes known File commands from main to the listener', () => {
    const { ipc, fromMain } = fakeIpc();
    const heard: FileCommand[] = [];
    createApi(ipc).onFileCommand((command) => heard.push(command));
    for (const command of ['new', 'open', 'close', 'save', 'quit', 'format']) {
      fromMain(FILE_COMMAND_CHANNEL, command);
    }
    expect(heard).toEqual(['new', 'open', 'close', 'save', 'quit']);
  });
});

describe('recording through main', () => {
  it('asks main for the file, checking the answer', async () => {
    const { ipc, invoked } = fakeIpc({ kind: 'chosen', id: 'rec-1' });
    await expect(
      createApi(ipc).chooseRecordFile('Wall', 'take.mp4'),
    ).resolves.toEqual({ kind: 'chosen', id: 'rec-1' });
    expect(invoked).toEqual([
      ['record:choose', { output: 'Wall', file: 'take.mp4' }],
    ]);
    await expect(
      createApi(fakeIpc({ kind: 'opened' }).ipc).chooseRecordFile('W', 'f'),
    ).rejects.toThrow();
  });

  it('writes and finishes the file through main, checking each answer', async () => {
    const data = new Uint8Array([1, 2]);
    const { ipc, invoked } = fakeIpc({ ok: false, problem: 'disk-full' });
    const api = createApi(ipc);
    await expect(api.writeRecord('rec-1', 8, data)).resolves.toEqual({
      ok: false,
      problem: 'disk-full',
    });
    await expect(api.finishRecord('rec-1')).resolves.toMatchObject({
      ok: false,
    });
    expect(invoked).toEqual([
      ['record:write', { id: 'rec-1', position: 8, data }],
      ['record:finish', { id: 'rec-1' }],
    ]);
  });
});
