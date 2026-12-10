import { describe, expect, it } from 'vitest';
import { parseOpenResult } from '../domain/bridge';
import { defaultShaderParameters } from '../domain/definitions/shader';
import { shaderPresetBody, shaderPresetFile } from '../domain/shader-presets';
import { reopenTarget } from '../domain/start';
import { createApi, type IpcPort } from '../preload/api';
import { SAMPLE_NAME, sampleProject } from './sample-project';
import { createStandIn, SAMPLE_FOLDER } from './stand-in';

const standIn = () =>
  createStandIn({ name: SAMPLE_NAME, project: sampleProject() }, '1.2.3');

const quietIpc: IpcPort = {
  invoke: () => Promise.resolve(undefined),
  send: () => undefined,
  on: () => () => undefined,
};

describe('the desktop side’s stand-in', () => {
  it('has every call of the bridge, and no other', () => {
    expect(Object.keys(standIn()).sort()).toEqual(
      Object.keys(createApi(quietIpc)).sort(),
    );
  });

  it('opens the sample as the page starts', async () => {
    const api = standIn();
    const folder = reopenTarget(await api.startState());
    expect(folder).toBe(SAMPLE_FOLDER);
    const result = parseOpenResult(await api.openRecent(folder ?? ''));
    expect(result).toEqual({
      kind: 'opened',
      name: 'Sample project',
      project: sampleProject(),
    });
  });

  it('records nothing: no file is chosen, and no write lands', async () => {
    const api = standIn();
    expect(await api.chooseRecordFile('Wall', 'take.mp4')).toEqual({
      kind: 'canceled',
    });
    expect(await api.writeRecord('r', 0, new Uint8Array([1]))).toEqual({
      ok: false,
      problem: 'write-failed',
    });
    expect(await api.finishRecord('r')).toEqual({ ok: true });
  });

  it('says "saved" and keeps nothing', async () => {
    const api = standIn();
    expect(await api.saveProject(sampleProject())).toEqual({ ok: true });
    expect(await api.getAppInfo()).toEqual({
      name: 'Projoloop',
      version: '1.2.3',
    });
  });

  it('opens and adds nothing: no project, no media, no color table', async () => {
    const api = standIn();
    expect(await api.openProject()).toEqual({ kind: 'canceled' });
    expect(await api.newProject({ name: 'A', location: 'B' })).toEqual({
      kind: 'canceled',
    });
    expect(await api.chooseMedia('files')).toEqual({ kind: 'canceled' });
    expect(await api.addMedia(['a'], 'copy')).toEqual({
      ok: false,
      reason: 'Not on this page.',
    });
    expect(await api.chooseLut()).toEqual({ kind: 'canceled' });
    expect(await api.displays()).toEqual([]);
    expect(await api.readLink()).toBeNull();
    expect(await api.confirmClose('why')).toBe('cancel');
  });

  it('tells the window a chosen theme, until it stops listening', async () => {
    const api = standIn();
    const seen: unknown[] = [];
    const stop = api.onThemeChanged((state) => seen.push(state));
    await api.chooseTheme('contrast');
    expect(seen).toEqual([{ choice: 'contrast', system: 'standard' }]);
    expect(await api.theme()).toEqual({
      choice: 'contrast',
      system: 'standard',
    });
    stop();
    await api.chooseTheme('standard');
    expect(seen).toHaveLength(1);
  });

  it('keeps the window’s settings until the reload', async () => {
    const api = standIn();
    expect(await api.columns()).toEqual({});
    await api.saveColumns({ layers: 300 });
    expect(await api.columns()).toEqual({ layers: 300 });
    await api.saveTooltipDelay(400);
    expect(await api.tooltipDelay()).toBe(400);
    await api.saveRenderQuality('high');
    expect(await api.renderQuality()).toBe('high');
    await api.saveFrameRate(30);
    expect(await api.frameRate()).toBe(30);
    expect(await api.videoDecoding()).toBe('cpu');
    await api.saveVideoDecoding('gpu');
    expect(await api.videoDecoding()).toBe('gpu');
    await api.saveDrivenFirst(true);
    expect(await api.drivenFirst()).toBe(true);
    await api.savePerfGraph(true);
    expect(await api.perfGraph()).toBe(true);
    await api.saveOutputsClosable(false);
    expect(await api.outputsClosable()).toBe(false);
    await api.saveShowPresets(false);
    expect(await api.showPresets()).toBe(false);
    await api.savePadRate(60);
    expect(await api.padRate()).toBe(60);
    await api.saveShadersPerScene(4);
    expect(await api.shadersPerScene()).toBe(4);
  });

  it('keeps pairings and assignments by ID; null forgets one', async () => {
    const api = standIn();
    const display = { displayId: 'd', label: 'D', width: 10, height: 10 };
    await api.assignDisplay('out', display);
    expect(await api.displayAssignments(['out', 'other'])).toEqual({
      out: display,
    });
    await api.assignDisplay('out', null);
    expect(await api.displayAssignments(['out'])).toEqual({});
  });

  it('keeps a scene’s picture', async () => {
    const api = standIn();
    const picture = new Uint8Array([1, 2]);
    await api.saveScenePicture('p', 'scene', picture);
    expect(await api.scenePictures('p', ['scene', 'none'])).toEqual({
      scene: picture,
    });
  });

  it('saves, renames and deletes the viewer’s presets', async () => {
    const api = standIn();
    const preset = { effect: 'blur', version: 1, name: 'Soft', values: {} };
    await api.savePreset(preset);
    await api.savePreset({ ...preset, values: { amount: 1 } });
    expect(await api.myPresets()).toEqual([
      { ...preset, values: { amount: 1 } },
    ]);
    await api.renamePreset({ ...preset, name: 'Softer' }, 'Soft');
    expect(await api.myPresets()).toEqual([{ ...preset, name: 'Softer' }]);
    await api.deletePreset('blur', 'Softer');
    expect(await api.myPresets()).toEqual([]);
  });

  it('starts with the app’s own defaults', async () => {
    const api = standIn();
    expect(await api.drivenFirst()).toBe(false);
    expect(await api.perfGraph()).toBe(false);
    expect(await api.outputsClosable()).toBe(true);
    expect(await api.showPresets()).toBe(true);
    expect(await api.renderQuality()).toBe('balanced');
    expect(await api.tooltipDelay()).toBe(0);
    expect(await api.padRate()).toBe(30);
    expect(await api.shadersPerScene()).toBe(2);
    expect(await api.checkPlace({ name: 'A', location: 'B' })).toEqual({
      ok: false,
      problem: { kind: 'location' },
    });
  });

  it('tells presets apart by effect and by name', async () => {
    const api = standIn();
    const soft = { effect: 'blur', version: 1, name: 'Soft', values: {} };
    const hard = { ...soft, name: 'Hard' };
    const other = { ...soft, effect: 'glow' };
    await api.savePreset(soft);
    await api.savePreset(hard);
    await api.savePreset(other);
    expect(await api.myPresets()).toEqual([soft, hard, other]);
    await api.renamePreset({ ...soft, name: 'Hard' }, 'Soft');
    expect(await api.myPresets()).toEqual([other, hard]);
    await api.deletePreset('blur', 'Hard');
    expect(await api.myPresets()).toEqual([other]);
  });

  it('keeps a mask kind’s presets apart from an effect’s', async () => {
    const api = standIn();
    const shared = { invert: false, feather: 0, strength: 1 };
    const oval = {
      mask: 'shape',
      version: 1,
      name: 'Soft',
      values: {},
      shared,
    };
    const soft = { effect: 'blur', version: 1, name: 'Soft', values: {} };
    await api.savePreset(oval);
    await api.savePreset(soft);
    expect(await api.myPresets()).toEqual([oval, soft]);
    await api.deletePreset('shape', 'Soft');
    expect(await api.myPresets()).toEqual([soft]);
  });

  it('answers the media questions with nothing found', async () => {
    const api = standIn();
    expect(await api.resolveMedia([{ id: 'm' } as never])).toEqual([
      { id: 'm', url: null },
    ]);
    expect(await api.readLut('x.cube')).toEqual({ kind: 'missing' });
    expect(await api.locateRecent('sample')).toBe('canceled');
    expect(await api.machineLoad()).toEqual({
      cpuPercent: 0,
      ramBytes: 0,
      ramFree: 1,
    });
  });
});

describe('the stand-in’s Custom shader presets', () => {
  const file = (name: string) =>
    shaderPresetFile({
      name,
      shader: shaderPresetBody(defaultShaderParameters()),
    });
  const names = async (api: ReturnType<typeof standIn>) =>
    (await api.myShaderPresets()).map(
      (entry) => (entry as { name: string }).name,
    );

  it('keeps them while the page is open, each still with its preset', async () => {
    const api = standIn();
    await api.saveShaderPreset(file('Grid'), new Uint8Array([1]));
    await api.saveShaderPreset(file('Rings'), undefined);
    await api.saveShaderPreset(file('Grid'), new Uint8Array([2]));
    expect(await names(api)).toEqual(['Rings', 'Grid']);
    expect(await api.shaderStills()).toEqual([
      { name: 'Grid', picture: new Uint8Array([2]) },
    ]);
    await api.saveShaderPreset(file('Neon'), undefined);
    await api.renameShaderPreset(file('Neon'), 'Grid');
    expect(await names(api)).toEqual(['Rings', 'Neon']);
    expect(await api.shaderStills()).toEqual([
      { name: 'Neon', picture: new Uint8Array([2]) },
    ]);
    await api.deleteShaderPreset('Rings');
    expect(await names(api)).toEqual(['Neon']);
  });
});
