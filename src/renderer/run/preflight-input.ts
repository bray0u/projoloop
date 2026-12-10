import { shownScenes, showingDestinations } from '../../domain/launch';
import { CAMERA_DEFINITION_ID } from '../../domain/definitions/camera';
import { SCREEN_DEFINITION_ID } from '../../domain/definitions/screen';
import {
  IMAGE_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
} from '../../domain/definitions/media';
import type {
  CaptureKind,
  ContentCondition,
  DestinationCondition,
  PreflightInput,
} from '../../domain/preflight';
import { playedSource, type Project, type Source } from '../../domain/project';
import type { ClockHealth } from '../audio/clock-runtime';
import type { ControllerAvailability } from '../controls/controls-runtime';
import type { MediaStatuses } from '../media/media-runtime';
import type { PlayerStatus } from '../media/players';
import type { ProjectionState } from '../output/projection-runtime';
import { connectionOf } from '../output/projection-state';
import type { RunState } from './run-runtime';

const PICTURES = new Set<string>([
  IMAGE_DEFINITION_ID,
  VIDEO_DEFINITION_ID,
  PLAYLIST_DEFINITION_ID,
  SEQUENCE_DEFINITION_ID,
  CAMERA_DEFINITION_ID,
  SCREEN_DEFINITION_ID,
]);

const CAPTURES = new Map<string, CaptureKind>([
  [CAMERA_DEFINITION_ID, 'camera'],
  [SCREEN_DEFINITION_ID, 'screen'],
]);

function captureOf(
  source: Source,
  status: PlayerStatus | undefined,
): Pick<ContentCondition, 'capture'> {
  const kind = CAPTURES.get(source.definitionId);
  if (!kind) return {};
  return {
    capture: {
      kind,
      sourceId: source.id,
      picked: status?.detail !== 'not-paired',
    },
  };
}

function displayOf(
  projection: Pick<ProjectionState, 'assignments' | 'displays'>,
  id: string,
): DestinationCondition['display'] {
  const connection = connectionOf(
    projection.assignments[id],
    projection.displays,
  );
  if (connection.state === 'unassigned') return 'none';
  return 'display' in connection && connection.display.editor ? 'app' : 'other';
}

function missingClockDevice(
  project: Project,
  device: { name: string; connected: boolean } | undefined,
): string | undefined {
  if (project.beatClock.source !== 'midi' || !device || device.connected) {
    return undefined;
  }
  return device.name;
}

function shownContent(
  project: Project,
  shown: ReadonlySet<string>,
  media: MediaStatuses,
): ContentCondition[] {
  return project.scenes
    .filter((scene) => shown.has(scene.id))
    .flatMap((scene) =>
      scene.layers.flatMap((layer) => {
        const source = playedSource(scene.layers, layer);
        if (!layer.visible || !source) return [];
        if (!PICTURES.has(source.definitionId)) return [];
        const status = media[source.id];
        return [
          {
            name: layer.name,
            scene: scene.name,
            readiness: status?.readiness ?? 'loading',
            offStage: false,
            ...captureOf(source, status),
          },
        ];
      }),
    );
}

function keptCameraContent(
  project: Project,
  shown: ReadonlySet<string>,
  media: MediaStatuses,
): ContentCondition[] {
  return project.scenes
    .filter((scene) => !shown.has(scene.id))
    .flatMap((scene) =>
      scene.layers.flatMap((layer) => {
        if (!CAPTURES.has(layer.source.definitionId)) return [];
        const status = media[layer.source.id];
        if (status?.readiness === 'ready') return [];
        if (status?.detail === 'not-paired') return [];
        return [
          {
            name: layer.name,
            scene: scene.name,
            readiness: status?.readiness ?? 'loading',
            offStage: true,
            ...captureOf(layer.source, status),
          },
        ];
      }),
    );
}

export function preflightInput(options: {
  project: Project;
  run: Pick<RunState, 'picks' | 'pending' | 'diagnostics'>;
  projection: Pick<
    ProjectionState,
    'activity' | 'patterns' | 'assignments' | 'displays'
  >;
  clock: ClockHealth;
  media: MediaStatuses;
  saveFailed: boolean;
  controllers: (id: string) => ControllerAvailability;
  clockDevice?: { name: string; connected: boolean } | undefined;
  keptCameras?: boolean;
  recording?: string | undefined;
}): PreflightInput {
  const { project, run, projection } = options;
  const required = new Set(showingDestinations(project, run.picks));
  const scenes = shownScenes(run.picks);
  const used = new Set(
    project.bindings.map((binding) => binding.controller as string),
  );
  return {
    destinations: project.projectionArrangement.outputDestinations.map(
      (destination) => ({
        id: destination.id,
        name: destination.name,
        required: required.has(destination.id),
        projection: projection.activity[destination.id] ?? 'inactive',
        display: displayOf(projection, destination.id),
        pattern: projection.patterns.get(destination.id),
        recording: options.recording === destination.id,
      }),
    ),
    content: [
      ...shownContent(project, scenes, options.media),
      ...(options.keptCameras
        ? keptCameraContent(project, scenes, options.media)
        : []),
    ],
    clock: options.clock,
    missingClockDevice: missingClockDevice(project, options.clockDevice),
    compensation: project.beatClock.compensation,
    beatTimed: project.launchTiming !== 'immediate' || run.pending.length > 0,
    pending: run.pending.length,
    diagnostics: run.diagnostics,
    saveFailed: options.saveFailed,
    missingControllers: project.controllers
      .filter(
        (controller) =>
          used.has(controller.id) &&
          options.controllers(controller.id).state !== 'connected',
      )
      .map((controller) => controller.name),
  };
}
