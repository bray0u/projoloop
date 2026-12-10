import type { Arrangement } from '../../domain/arrangements';
import type { Moment } from '../../domain/launch';
import { mouseLayers } from '../../domain/mouse-layers';
import type { Project, Scene } from '../../domain/project';
import type { Size } from '../../domain/projection';
import type { RemoteMouse, RemotePad, RemoteShow } from '../../domain/remote';
import { extentOf, sceneExtents } from '../../domain/scene-extents';
import { MOUSE_DOWN, MOUSE_X, MOUSE_Y } from '../../domain/shader-mouse';
import { isAutomated } from '../../domain/timeline';
import type { ShowPreset } from '../../domain/show';
import { text } from '../../domain/strings';
import { arrangementNote, playingNote } from './ArrangementPads';
import type { Playing } from './arrangement-player';
import { autoItems, type AutoState } from './auto';
import { autoNote } from './AutoPad';
import { waitingNote } from './run-labels';
import { padState, waitingBeats, type PadShow } from './run-pads';

export interface RemoteShowInput {
  name: string;
  project: Project;
  run: PadShow & { onAir: boolean; blackout: boolean };
  held: boolean;
  auto: AutoState;
  playing: Playing | undefined;
  played: number | undefined;
  at: Moment;
  displays: Readonly<Record<string, Size>>;
  mouse: boolean;
  opened: string | undefined;
  padRate: number;
}

function presetPad(input: RemoteShowInput, preset: ShowPreset): RemotePad {
  const state = padState(input.project, preset, input.run);
  const pad = { id: preset.id, name: preset.name, note: '' };
  switch (state.kind) {
    case 'invalid':
      return { ...pad, state: 'off' };
    case 'waiting':
      return {
        ...pad,
        state: 'waiting',
        note: waitingNote(
          state.request.timing,
          waitingBeats(state.request.boundary, input.at.beat),
        ),
      };
    case 'current':
      return { ...pad, state: 'on' };
    case 'idle':
      return { ...pad, state: 'idle' };
  }
}

function arrangementPad(
  input: RemoteShowInput,
  arrangement: Arrangement,
): RemotePad {
  const { playing, played, project, at } = input;
  const pad = { id: arrangement.id, name: arrangement.name };
  if (playing?.id !== arrangement.id) {
    return { ...pad, state: 'idle', note: arrangementNote(arrangement) };
  }
  if (!playing.started || played === undefined) {
    return {
      ...pad,
      state: 'waiting',
      note: waitingNote(
        project.launchTiming,
        waitingBeats(playing.boundary, at.beat),
      ),
    };
  }
  return { ...pad, state: 'on', note: playingNote(arrangement, played) };
}

function autoPad({ project, auto, at }: RemoteShowInput): RemotePad {
  const usable = autoItems(project).length >= 2;
  return {
    id: 'auto',
    name: text('run.auto'),
    state: auto.on ? 'on' : usable ? 'idle' : 'off',
    note: autoNote(project, auto, at),
  };
}

function laneNote(scene: Scene, source: string): string {
  const names = [
    [MOUSE_X, 'shader.mouse.x'],
    [MOUSE_Y, 'shader.mouse.y'],
    [MOUSE_DOWN, 'shader.mouse.down'],
  ] as const;
  const laned = names
    .filter(([key]) => isAutomated([scene], source, key))
    .map(([, label]) => text(label));
  return laned.length === 0
    ? ''
    : text('remote.mouse.lane', { names: laned.join(', ') });
}

export function remoteMice({
  project,
  run,
  displays,
  mouse,
  opened,
}: Pick<RemoteShowInput, 'project' | 'displays' | 'mouse' | 'opened'> & {
  run: Pick<PadShow, 'picks'>;
}): RemoteMouse[] {
  if (!mouse) return [];
  const shown = new Set([...run.picks.values(), opened]);
  const extents = sceneExtents(
    project.projectionArrangement,
    displays,
    run.picks,
  );
  return project.scenes
    .filter((scene) => shown.has(scene.id))
    .flatMap((scene) => {
      const { width, height } = extentOf(extents, scene.id);
      return mouseLayers(scene).map((layer) => ({
        id: layer.source.id,
        name: text('remote.mouse.name', {
          scene: scene.name,
          layer: layer.name,
        }),
        aspect: width / height,
        note: laneNote(scene, layer.source.id),
      }));
    });
}

export function remoteShow(input: RemoteShowInput): RemoteShow {
  const { project, run } = input;
  return {
    name: input.name,
    onAir: run.onAir,
    blackout: run.blackout,
    held: input.held,
    auto: autoPad(input),
    presets: project.showPresets.map((preset) => presetPad(input, preset)),
    arrangements: project.arrangements.map((arrangement) =>
      arrangementPad(input, arrangement),
    ),
    mice: remoteMice(input),
    padRate: input.padRate,
  };
}
