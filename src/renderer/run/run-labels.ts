import type { ActionTarget } from '../../domain/definitions/controls';
import type { PresetProblem, Request, SurfacePick } from '../../domain/launch';
import { layerOfSource, type Project } from '../../domain/project';
import type { LaunchTiming } from '../../domain/show';
import { text } from '../../domain/strings';
import type { Said } from './run-runtime';

export function sceneName(project: Project, id: string): string {
  return project.scenes.find((scene) => scene.id === id)?.name ?? '?';
}

export function surfaceName(project: Project, id: string): string {
  return (
    project.projectionArrangement.mappingSurfaces.find(
      (surface) => surface.id === id,
    )?.name ?? '?'
  );
}

export function pickedName(project: Project, scene: string | null): string {
  return scene === null ? text('run.surface.none') : sceneName(project, scene);
}

export function picksLabel(
  project: Project,
  picks: readonly SurfacePick[],
): string {
  return picks
    .map((pick) =>
      text('binding.action.show.on', {
        scene: pickedName(project, pick.scene),
        surface: surfaceName(project, pick.surface),
      }),
    )
    .join(', ');
}

export function presetName(project: Project, id: string): string {
  return project.showPresets.find((preset) => preset.id === id)?.name ?? '?';
}

type WordsByKind<T extends { kind: string }> = {
  [Kind in T['kind']]: (
    project: Project,
    value: Extract<T, { kind: Kind }>,
  ) => string;
};

function inWords<T extends { kind: string }>(
  table: WordsByKind<T>,
  project: Project,
  value: T,
): string {
  const words = table[value.kind as T['kind']] as (
    project: Project,
    value: T,
  ) => string;
  return words(project, value);
}

const ACTION_WORDS: WordsByKind<ActionTarget> = {
  recall: (project, target) =>
    text('run.preset.recall', { name: presetName(project, target.preset) }),
  blackout: () => text('run.blackout'),
  auto: () => text('run.auto'),
  arrangement: (project, target) =>
    text('run.arrangement.play', {
      name:
        project.arrangements.find((entry) => entry.id === target.arrangement)
          ?.name ?? '?',
    }),
  playback: (project, target) =>
    text('run.playback', {
      action: text(`binding.action.playback.${target.action}`),
      layer: layerOfSource(project, target.source)?.name ?? '?',
    }),
};

export function actionLabel(project: Project, target: ActionTarget): string {
  return inWords(ACTION_WORDS, project, target);
}

export function outputNames(project: Project, ids: readonly string[]): string {
  return project.projectionArrangement.outputDestinations
    .filter((destination) => ids.includes(destination.id))
    .map((destination) => destination.name)
    .join(', ');
}

export function timingLabel(timing: LaunchTiming): string {
  return text(`timing.${timing}`);
}

export function waitingNote(timing: LaunchTiming, beats: number): string {
  return text(beats === 1 ? 'run.tile.waiting.one' : 'run.tile.waiting', {
    timing: timingLabel(timing),
    beats: String(beats),
  });
}

function requestWhat(project: Project, request: Request): string {
  return request.kind === 'show'
    ? picksLabel(project, request.picks)
    : text('run.pending.recall.what', {
        preset: presetName(project, request.presetId),
      });
}

export function requestLabel(project: Project, request: Request): string {
  const beat = String(request.boundary);
  switch (request.kind) {
    case 'show':
      return text('run.pending.show', {
        picks: picksLabel(project, request.picks),
        beat,
      });
    case 'recall':
      return text('run.pending.recall', {
        preset: presetName(project, request.presetId),
        beat,
      });
  }
}

export function presetProblemsLabel(
  problems: readonly PresetProblem[],
): string {
  const kinds = [...new Set(problems.map((problem) => problem.kind))];
  return kinds.map((kind) => text(`run.preset.problem.${kind}`)).join('; ');
}

function withReplaced(words: string, count: number | undefined): string {
  return count
    ? `${words} ${text('announce.superseded', { count: String(count) })}`
    : words;
}

const SAID: WordsByKind<Said> = {
  shown: (project, said) =>
    withReplaced(
      text('announce.shown', { picks: picksLabel(project, said.picks) }),
      said.superseded,
    ),
  recalled: (project, said) =>
    withReplaced(
      text('announce.recalled', {
        preset: presetName(project, said.presetId),
      }),
      said.superseded,
    ),
  scheduled: (project, said) =>
    text('announce.scheduled', {
      beat: String(said.request.boundary),
      request: requestWhat(project, said.request),
    }),
  superseded: (_, said) =>
    text('announce.superseded', { count: String(said.count) }),
  canceled: (project, said) =>
    text('announce.canceled', { request: requestLabel(project, said.request) }),
  blackout: (_, said) =>
    text(said.on ? 'announce.blackout.on' : 'announce.blackout.off'),
  'on-air': (_, said) =>
    text(said.on ? 'announce.on-air.on' : 'announce.on-air.off'),
};

export function saidLabel(project: Project, said: Said): string {
  return inWords(SAID, project, said);
}
