import { useEffect, useMemo, useRef } from 'react';
import { colorKey } from '../../../domain/colors';
import type { ShaderParameters } from '../../../domain/definitions/shader';
import { mouseLayers } from '../../../domain/mouse-layers';
import { settingKey } from '../../../domain/setting-key';
import { followedVariables, MOUSE_KEYS } from '../../../domain/shader-mouse';
import { variableKey } from '../../../domain/shader-variables';
import type {
  Effect,
  Mask,
  PlayedSource,
  Project,
  Scene,
} from '../../../domain/project';
import type {
  RenderLayer,
  RenderSnapshot,
} from '../../../domain/render-snapshot';
import { timelineValues, type TimelineValues } from '../../../domain/timeline';
import {
  applyOffsets,
  NO_LIVE,
  type Live,
  type Offsets,
} from '../../../runtime/apply-offsets';
import type {
  LiveReading,
  LiveScene,
  LiveSource,
  ReadingOf,
} from '../../ui/live-reading';

export interface SentDrivers {
  offsets: Offsets;
  live: Live;
}

export const NO_DRIVERS: SentDrivers = { offsets: {}, live: NO_LIVE };

export function isDrivenScene(
  project: Pick<Project, 'bindings'>,
  scene: Pick<Scene, 'timeline' | 'reactions' | 'layers'>,
): boolean {
  return (
    scene.timeline.lanes.length > 0 ||
    [...scene.layers, scene].some((holder) => holder.reactions.length > 0) ||
    project.bindings.length > 0 ||
    mouseLayers(scene).length > 0
  );
}

export function sourcesOf(
  owner: string,
  key: string,
  drivers: SentDrivers,
  timeline: TimelineValues,
): LiveSource[] {
  const at = settingKey(owner, key);
  const laned = at in timeline;
  return [
    ...(laned ? (['timeline'] as const) : []),
    ...(controllerReaches(owner, key, drivers.live, laned)
      ? (['controller'] as const)
      : []),
    ...(at in drivers.offsets ? (['audio'] as const) : []),
  ];
}

function controllerReaches(
  owner: string,
  key: string,
  live: Live,
  laned: boolean,
): boolean {
  const at = settingKey(owner, key);
  const replaced = at in live.values || at in live.switches;
  return (
    (replaced && !laned) ||
    at in live.offsets ||
    colorKey({ owner, key }) in live.colors ||
    (key === 'visible' && owner in live.visible)
  );
}

function shaderSetting(parameters: ShaderParameters, key: string): unknown {
  if (key === 'speed') return parameters.speed;
  if ((MOUSE_KEYS as readonly string[]).includes(key)) {
    return parameters[key as (typeof MOUSE_KEYS)[number]];
  }
  const value = followedVariables(parameters).find(
    (variable) => variableKey(variable.name) === key,
  )?.value;
  return Array.isArray(value) ? value.slice(0, 3) : value;
}

function sourceValue(source: PlayedSource, key: string): unknown {
  switch (source.definitionId) {
    case 'generated.gradient': {
      const { center } = source.parameters;
      if (key === 'center-x') return center[0];
      if (key === 'center-y') return center[1];
      return (source.parameters as Record<string, unknown>)[key];
    }
    case 'generated.solid-color': {
      const { color } = source.parameters;
      return key === 'alpha' ? color[3] : color.slice(0, 3);
    }
    case 'generated.shader':
      return shaderSetting(source.parameters, key);
    case 'media.video':
    case 'media.playlist':
      return (source.parameters as Record<string, unknown>)[key];
    default:
      return undefined;
  }
}

function maskValue(mask: Mask, key: string): unknown {
  if (key === 'invert' || key === 'feather' || key === 'strength') {
    return mask[key];
  }
  return mask.parameters[key];
}

function inLayer(layer: RenderLayer, owner: string, key: string): unknown {
  if (layer.id === owner) {
    return (layer as unknown as Record<string, unknown>)[key];
  }
  if (layer.source.id === owner) return sourceValue(layer.source, key);
  return inChain(layer.effects, owner, key) ?? inMasks(layer.masks, owner, key);
}

function inChain(
  effects: readonly Effect[],
  owner: string,
  key: string,
): unknown {
  const effect = effects.find((entry) => entry.id === owner);
  if (effect) {
    return key === 'bypassed' ? effect.bypassed : effect.parameters[key];
  }
  return inMasks(
    effects.flatMap((entry) => entry.masks),
    owner,
    key,
  );
}

function inMasks(masks: readonly Mask[], owner: string, key: string): unknown {
  const mask = masks.find((entry) => entry.id === owner);
  return mask && maskValue(mask, key);
}

export function valueIn(
  saved: RenderSnapshot,
  moved: RenderSnapshot,
  owner: string,
  key: string,
): unknown {
  if (key === 'visible' && saved.layers.some((layer) => layer.id === owner)) {
    return moved.layers.some((layer) => layer.id === owner);
  }
  for (const layer of moved.layers) {
    const value = inLayer(layer, owner, key);
    if (value !== undefined) return value;
  }
  return inChain(moved.effects, owner, key);
}

export function readingsAt(
  scene: Pick<Scene, 'timeline' | 'layers' | 'effects'>,
  snapshot: RenderSnapshot,
  drivers: SentDrivers,
  beat: number,
): ReadingOf {
  const timeline = timelineValues(scene, beat);
  const moved = applyOffsets(snapshot, drivers.offsets, drivers.live, timeline);
  return (owner, key): LiveReading | undefined => {
    const value = valueIn(snapshot, moved, owner, key);
    if (value === undefined) return undefined;
    return { value, sources: sourcesOf(owner, key, drivers, timeline) };
  };
}

export type Frames = (tick: () => void) => () => void;

const animationFrames: Frames = (tick) => {
  let frame = requestAnimationFrame(function each() {
    tick();
    frame = requestAnimationFrame(each);
  });
  return () => {
    cancelAnimationFrame(frame);
  };
};

function sentBy(drivers: (() => SentDrivers) | undefined): SentDrivers {
  return drivers?.() ?? NO_DRIVERS;
}

type Listener = (reading: LiveReading | undefined) => void;

function useFrameLoop(
  running: boolean,
  frames: Frames,
  tick: () => void,
  stopped: () => void,
) {
  const each = useRef({ tick, stopped });
  each.current = { tick, stopped };
  useEffect(() => {
    if (!running) return undefined;
    const stop = frames(() => {
      each.current.tick();
    });
    return () => {
      stop();
      each.current.stopped();
    };
  }, [running, frames]);
}

function useHeld({
  scene,
  snapshot,
  drivers,
  frozen,
  paused,
}: {
  scene: Pick<Scene, 'timeline' | 'layers' | 'effects'>;
  snapshot: RenderSnapshot;
  drivers: (() => SentDrivers) | undefined;
  frozen: SentDrivers | undefined;
  paused: number | undefined;
}) {
  const at = useMemo(
    () =>
      paused === undefined
        ? undefined
        : { beat: paused, drivers: frozen ?? sentBy(drivers) },
    [paused, frozen, drivers],
  );
  const held = useMemo(
    () => at && readingsAt(scene, snapshot, at.drivers, at.beat),
    [scene, snapshot, at],
  );
  return { held, heldDrivers: at?.drivers };
}

export function useLiveValues({
  scene,
  snapshot,
  drivers,
  frozen,
  beatNow,
  paused,
  driven,
  frames = animationFrames,
}: {
  scene: Pick<Scene, 'timeline' | 'layers' | 'effects'>;
  snapshot: RenderSnapshot;
  drivers: (() => SentDrivers) | undefined;
  frozen?: SentDrivers | undefined;
  beatNow: () => number;
  paused: number | undefined;
  driven: boolean;
  frames?: Frames;
}): LiveScene {
  const listeners = useRef(new Map<Listener, [string, string]>());
  const readNow = () => readingsAt(scene, snapshot, sentBy(drivers), beatNow());
  const read = useRef(readNow);
  read.current = readNow;
  const { held, heldDrivers } = useHeld({
    scene,
    snapshot,
    drivers,
    frozen,
    paused,
  });
  useFrameLoop(
    paused === undefined && driven,
    frames,
    () => {
      if (listeners.current.size === 0) return;
      const readingOf = read.current();
      for (const [listener, [owner, key]] of listeners.current) {
        listener(readingOf(owner, key));
      }
    },
    () => {
      for (const listener of listeners.current.keys()) listener(undefined);
    },
  );
  const watch = useMemo<LiveScene['watch']>(
    () => (owner, key, listener) => {
      listeners.current.set(listener, [owner, key]);
      return () => {
        listeners.current.delete(listener);
      };
    },
    [],
  );
  return useMemo(
    () => ({ watch, held, heldLive: heldDrivers?.live }),
    [watch, held, heldDrivers],
  );
}
