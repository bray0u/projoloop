import { act, renderHook } from '@testing-library/react';
import { NO_DISPLAY } from '../../../domain/scene-extents';
import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../../domain/new-project';
import { SOLID_COLOR_DEFINITION_ID } from '../../../domain/definitions/solid-color';
import { addLayer, setGradientParameter } from '../../../domain/edits';
import { addEffect, setEffectBypassed } from '../../../domain/effect-edits';
import { addMask, setMaskInvert } from '../../../domain/mask-edits';
import type {
  EffectId,
  Layer,
  LayerId,
  MaskId,
  SourceId,
} from '../../../domain/project';
import {
  applyShaderCode,
  setShaderVariables,
} from '../../../domain/shader-edits';
import {
  shaderCandidates,
  tickedVariable,
} from '../../../domain/shader-variables';
import { newGeneratedSource } from '../../../domain/sources';
import type { PointId } from '../../../domain/timeline';
import { addPoint } from '../../../domain/timeline-edits';
import { createProjectStore } from '../../../domain/project-store';
import { toRenderSnapshot } from '../../../domain/render-snapshot';
import { sequentialIds } from '../../../domain/test-ids';
import { NO_LIVE, type Live } from '../../../runtime/apply-offsets';
import type { LiveReading } from '../../ui/live-reading';
import {
  isDrivenScene,
  NO_DRIVERS,
  readingsAt,
  sourcesOf,
  useLiveValues,
  type Frames,
} from './live-values';

function project(value?: number) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const scene = () => store.getState().project.scenes[0]!;
  const layer = scene().layers[0]!;
  if (value !== undefined) {
    store.commit(
      addPoint(
        scene().id,
        { owner: layer.id, key: 'opacity' },
        {
          id: '00000000-0000-4000-8000-0000000000f1' as PointId,
          beat: 0,
          value,
        },
      ),
    );
  }
  const snapshot = () =>
    toRenderSnapshot(store.getState().project, scene().id, NO_DISPLAY)!;
  return { store, scene, layer, snapshot };
}

describe('a setting’s reading', () => {
  it('is the saved value with nothing driving it', () => {
    const { scene, layer, snapshot } = project();
    const read = readingsAt(scene(), snapshot(), NO_DRIVERS, 0);
    expect(read(layer.id, 'opacity')).toEqual({ value: 1, sources: [] });
    expect(read(layer.id, 'blend')).toEqual({ value: 'normal', sources: [] });
    expect(read(layer.id, 'visible')).toEqual({ value: true, sources: [] });
  });

  it('is the Timeline’s value at the beat', () => {
    const { scene, layer, snapshot } = project(0.3);
    const read = readingsAt(scene(), snapshot(), NO_DRIVERS, 2);
    expect(read(layer.id, 'opacity')).toEqual({
      value: 0.3,
      sources: ['timeline'],
    });
  });

  it('is a controller’s value, and an audio reaction’s offset on top', () => {
    const { scene, layer, snapshot } = project();
    const key = `${layer.id}/opacity`;
    const controlled = readingsAt(
      scene(),
      snapshot(),
      { offsets: {}, live: { ...NO_LIVE, values: { [key]: 0.4 } } },
      0,
    );
    expect(controlled(layer.id, 'opacity')).toEqual({
      value: 0.4,
      sources: ['controller'],
    });
    const reacting = readingsAt(
      scene(),
      snapshot(),
      { offsets: { [key]: -0.25 }, live: NO_LIVE },
      0,
    );
    expect(reacting(layer.id, 'opacity')?.sources).toEqual(['audio']);
    expect(reacting(layer.id, 'opacity')?.value).toBeCloseTo(0.75, 6);
  });

  it('reads a layer hidden by a controller as not visible, and its settings as none', () => {
    const { scene, layer, snapshot } = project();
    const read = readingsAt(
      scene(),
      snapshot(),
      {
        offsets: {},
        live: { ...NO_LIVE, visible: { [layer.id]: false } },
      },
      0,
    );
    expect(read(layer.id, 'visible')).toEqual({
      value: false,
      sources: ['controller'],
    });
    expect(read(layer.id, 'opacity')).toBeUndefined();
  });

  it('reads a source’s settings by their Inspector keys', () => {
    const { store, scene, layer, snapshot } = project();
    const read = readingsAt(scene(), snapshot(), NO_DRIVERS, 0);
    expect(read(layer.source.id, 'angle')?.value).toBe(0);
    expect(read(layer.source.id, 'center-x')?.value).toBe(0.5);
    expect(read(layer.source.id, 'center-y')?.value).toBe(0.5);
    store.commit(setGradientParameter(layer.source.id, 'center', [0.2, 0.7]));
    const moved = readingsAt(scene(), snapshot(), NO_DRIVERS, 0);
    expect(moved(layer.source.id, 'center-x')?.value).toBe(0.2);
    expect(moved(layer.source.id, 'center-y')?.value).toBe(0.7);
    expect(read('nobody', 'angle')).toBeUndefined();
  });

  it('reads a Custom shader’s Speed and its variables', () => {
    const { store, scene, snapshot } = project();
    const id = '00000000-0000-4000-8000-0000000000c1' as SourceId;
    store.commit(
      addLayer(
        scene().id,
        '00000000-0000-4000-8000-0000000000c2' as LayerId,
        newGeneratedSource('generated.shader', id),
      ),
    );
    const code = [
      'const float rings = 28.0;',
      'const vec3 light = vec3(0.5, 0.25, 1.0);',
      'void mainImage(out vec4 c, in vec2 p) { c = vec4(light, rings); }',
    ].join('\n');
    store.commit(applyShaderCode(id, code));
    store.commit(
      setShaderVariables(id, shaderCandidates(code).map(tickedVariable)),
    );
    const read = readingsAt(scene(), snapshot(), NO_DRIVERS, 0);
    expect(read(id, 'speed')?.value).toBe(1);
    expect(read(id, 'var:rings')?.value).toBe(28);
    expect(read(id, 'var:light')?.value).toEqual([0.5, 0.25, 1]);
    expect(read(id, 'var:other')).toBeUndefined();
  });

  it('reads an effect’s settings and its masks’, a layer’s masks too', () => {
    const { store, layer, scene, snapshot } = project();
    const fx = '00000000-0000-4000-8000-0000000ff101' as EffectId;
    const onFx = '00000000-0000-4000-8000-0000000ff102' as MaskId;
    const onLayer = '00000000-0000-4000-8000-0000000ff103' as MaskId;
    store.commit(addEffect(layer.id, 'color.adjustment', fx));
    store.commit(setEffectBypassed(fx, true));
    store.commit(addMask(fx, 'color-range', onFx));
    store.commit(addMask(layer.id, 'color-range', onLayer));
    store.commit(setMaskInvert(onLayer, true));
    const drawn = snapshot().layers[0]!;
    const effect = drawn.effects[0]!;
    const [param, value] = Object.entries(effect.parameters)[0]!;
    const mask = effect.masks[0]!;
    const [maskParam, maskValue] = Object.entries(mask.parameters)[0]!;
    const read = readingsAt(scene(), snapshot(), NO_DRIVERS, 0);
    expect(read(fx, param)?.value).toEqual(value);
    expect(read(fx, 'bypassed')?.value).toBe(true);
    expect(read(onFx, maskParam)?.value).toEqual(maskValue);
    expect(read(onFx, 'invert')?.value).toBe(false);
    expect(read(onLayer, 'invert')?.value).toBe(true);
    expect(read(onFx, 'feather')?.value).toBe(mask.feather);
    expect(read(onLayer, 'strength')?.value).toBe(drawn.masks[0]!.strength);
    expect(read(onLayer, 'nothing')).toBeUndefined();
  });

  it('reads a solid color’s color and alpha apart', () => {
    const { store, scene, snapshot } = project();
    const id = '00000000-0000-4000-8000-0000000ff201' as LayerId;
    const source = '00000000-0000-4000-8000-0000000ff202' as SourceId;
    store.commit(
      addLayer(
        scene().id,
        id,
        newGeneratedSource(SOLID_COLOR_DEFINITION_ID, source),
      ),
    );
    const drawn = snapshot().layers.find((entry) => entry.id === id)!;
    const color = (drawn.source.parameters as { color: number[] }).color;
    const read = readingsAt(scene(), snapshot(), NO_DRIVERS, 0);
    expect(read(source, 'color')?.value).toEqual(color.slice(0, 3));
    expect(read(source, 'alpha')?.value).toBe(color[3]);
  });

  it('names every driver of a setting', () => {
    const live = {
      ...NO_LIVE,
      switches: { 'fx/on': true },
      colors: { 's/color': [1, 0, 0, 1] as [number, number, number, number] },
    };
    const drivers = { offsets: { 'fx/size': 0.1 }, live };
    expect(sourcesOf('fx', 'size', drivers, { 'fx/size': 0.5 })).toEqual([
      'timeline',
      'audio',
    ]);
    expect(sourcesOf('fx', 'on', drivers, {})).toEqual(['controller']);
    expect(sourcesOf('s', 'color', drivers, {})).toEqual(['controller']);
    expect(sourcesOf('fx', 'other', drivers, {})).toEqual([]);
  });

  it('names only the drivers that reach the value: a Timeline lane overrides a controller’s value', () => {
    const live = {
      ...NO_LIVE,
      values: { 'fx/size': 0.2 },
      switches: { 'fx/on': true },
      visible: { fx: false },
    };
    const drivers = { offsets: {}, live };
    const lanes = { 'fx/size': 0.5, 'fx/on': false, 'fx/visible': true };
    expect(sourcesOf('fx', 'size', drivers, lanes)).toEqual(['timeline']);
    expect(sourcesOf('fx', 'on', drivers, lanes)).toEqual(['timeline']);
    const offset = {
      offsets: {},
      live: { ...live, offsets: { 'fx/size': 0.1 } },
    };
    expect(sourcesOf('fx', 'size', offset, lanes)).toEqual([
      'timeline',
      'controller',
    ]);
    expect(sourcesOf('fx', 'visible', drivers, lanes)).toEqual([
      'timeline',
      'controller',
    ]);
  });
});

function handFrames() {
  const ticks = new Set<() => void>();
  const frames: Frames = (tick) => {
    ticks.add(tick);
    return () => {
      ticks.delete(tick);
    };
  };
  return {
    frames,
    running: () => ticks.size,
    tick: () => {
      for (const tick of ticks) tick();
    },
  };
}

describe('the live values of the shown scene', () => {
  it('playing: each frame, each listening row hears its reading at the beat now', () => {
    const { scene, layer, snapshot } = project(0.3);
    const clock = handFrames();
    const { result } = renderHook(() =>
      useLiveValues({
        scene: scene(),
        snapshot: snapshot(),
        drivers: undefined,
        beatNow: () => 1,
        paused: undefined,
        driven: true,
        frames: clock.frames,
      }),
    );
    expect(result.current.held).toBeUndefined();
    const heard: (LiveReading | undefined)[] = [];
    const stop = result.current.watch(layer.id, 'opacity', (reading) => {
      heard.push(reading);
    });
    clock.tick();
    clock.tick();
    expect(heard).toEqual([
      { value: 0.3, sources: ['timeline'] },
      { value: 0.3, sources: ['timeline'] },
    ]);
    stop();
    clock.tick();
    expect(heard).toHaveLength(2);
  });

  it('counts the scene driven by one reaction, on a layer or on the scene', () => {
    const { store, scene, layer } = project();
    const { bindings } = store.getState().project;
    const one = [{}] as never[];
    expect(isDrivenScene({ bindings }, scene())).toBe(false);
    expect(isDrivenScene({ bindings }, { ...scene(), reactions: one })).toBe(
      true,
    );
    const reacting = { ...layer, reactions: one };
    expect(
      isDrivenScene({ bindings }, { ...scene(), layers: [reacting] }),
    ).toBe(true);
    expect(isDrivenScene({ bindings: one }, scene())).toBe(true);
  });

  it('counts a scene whose Custom shader uses the mouse as driven', () => {
    const { store, scene, layer } = project();
    const { bindings } = store.getState().project;
    const source = newGeneratedSource('generated.shader', layer.source.id);
    if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
    const reading = (code: string) => ({
      ...scene(),
      layers: [
        {
          ...layer,
          source: { ...source, parameters: { ...source.parameters, code } },
        } as Layer,
      ],
    });
    expect(
      isDrivenScene(
        { bindings },
        reading('void mainImage(out vec4 c, in vec2 p) { c = iMouse; }'),
      ),
    ).toBe(true);
    expect(
      isDrivenScene(
        { bindings },
        reading('void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }'),
      ),
    ).toBe(false);
  });

  it('reads no frame for a scene nothing drives', () => {
    const { scene, snapshot } = project();
    const clock = handFrames();
    renderHook(() =>
      useLiveValues({
        scene: scene(),
        snapshot: snapshot(),
        drivers: undefined,
        beatNow: () => 0,
        paused: undefined,
        driven: false,
        frames: clock.frames,
      }),
    );
    expect(clock.running()).toBe(0);
  });

  it('paused: every reading is read once at the pause and held, no frame read', () => {
    const { scene, layer, snapshot } = project(0.3);
    const clock = handFrames();
    let offsets = { [`${layer.id}/opacity`]: -0.1 };
    const drivers = () => ({ offsets, live: NO_LIVE });
    const { result, rerender } = renderHook(
      ({ paused }: { paused: number | undefined }) =>
        useLiveValues({
          scene: scene(),
          snapshot: snapshot(),
          drivers,
          beatNow: () => 0,
          paused,
          driven: true,
          frames: clock.frames,
        }),
      { initialProps: { paused: undefined as number | undefined } },
    );
    rerender({ paused: 0 });
    expect(clock.running()).toBe(0);
    const held = result.current.held!;
    expect(held(layer.id, 'opacity')?.value).toBeCloseTo(0.2, 6);
    offsets = { [`${layer.id}/opacity`]: -0.3 };
    act(() => {
      clock.tick();
    });
    expect(result.current.held!(layer.id, 'opacity')?.value).toBeCloseTo(
      0.2,
      6,
    );
    rerender({ paused: undefined });
    expect(result.current.held).toBeUndefined();
    expect(clock.running()).toBe(1);
  });

  it('paused: reads with the drivers the paused picture holds, its controllers too', () => {
    const { scene, layer, snapshot } = project(0.3);
    const opacity = `${layer.id}/opacity`;
    const now = { offsets: { [opacity]: -0.3 }, live: NO_LIVE };
    const live: Live = { ...NO_LIVE, colors: { 'a/color': [1, 0, 0, 1] } };
    const frozen = { offsets: { [opacity]: -0.1 }, live };
    const { result } = renderHook(() =>
      useLiveValues({
        scene: scene(),
        snapshot: snapshot(),
        drivers: () => now,
        frozen,
        beatNow: () => 0,
        paused: 0,
        driven: true,
        frames: handFrames().frames,
      }),
    );
    expect(result.current.held!(layer.id, 'opacity')?.value).toBeCloseTo(
      0.2,
      6,
    );
    expect(result.current.heldLive).toBe(live);
  });
});
