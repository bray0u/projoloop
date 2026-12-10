import { signedMs } from './definitions/audio';
import type { SourceId } from './project';
import type { StringId } from './strings';

export const LEVELS = ['healthy', 'advisory', 'warning', 'critical'] as const;
export type Level = (typeof LEVELS)[number];

export type Scope =
  | { kind: 'destination'; id: string; name: string }
  | { kind: 'timing' }
  | { kind: 'inputs' }
  | { kind: 'controls' }
  | { kind: 'project' };

export type Repair = 'map' | 'prepare' | 'controllers' | 'save';

export type CaptureKind = 'camera' | 'screen';

export interface CapturePick {
  kind: CaptureKind;
  sourceId: SourceId;
  layer: string;
}

export interface PreflightResult {
  level: Level;
  scope: Scope;
  condition: StringId;
  values: Record<string, string>;
  repair?: Repair;
  pick?: CapturePick;
}

export interface DestinationCondition {
  id: string;
  name: string;
  required: boolean;
  projection:
    | 'inactive'
    | 'starting'
    | 'active'
    | 'disconnected'
    | 'review'
    | 'failed'
    | 'closed';
  display: 'none' | 'app' | 'other';
  pattern: string | undefined;
  recording?: boolean;
}

export interface ContentCondition {
  name: string;
  scene: string;
  readiness: 'inactive' | 'loading' | 'ready' | 'failed' | 'unavailable';
  offStage: boolean;
  capture?: { kind: CaptureKind; sourceId: SourceId; picked: boolean };
}

function pickOf({
  capture,
  readiness,
  name,
}: ContentCondition): CapturePick | undefined {
  if (!capture || (capture.picked && readiness !== 'failed')) return undefined;
  return { kind: capture.kind, sourceId: capture.sourceId, layer: name };
}

export interface PreflightInput {
  destinations: DestinationCondition[];
  content: ContentCondition[];
  clock:
    | 'manual'
    | 'listening'
    | 'locked'
    | 'holding'
    | 'clock'
    | 'no-clock'
    | 'link'
    | 'no-link'
    | 'link-off';
  missingClockDevice: string | undefined;
  compensation: number;
  beatTimed: boolean;
  pending: number;
  diagnostics: 'basic' | 'full';
  saveFailed: boolean;
  missingControllers: string[];
}

const projecting = (projection: DestinationCondition['projection']) =>
  projection === 'active' || projection === 'starting';

function notProjecting({
  display,
  projection,
}: DestinationCondition): Pick<
  PreflightResult,
  'level' | 'condition' | 'repair'
> {
  if (display === 'none') {
    return {
      level: 'critical',
      condition: 'preflight.display.none',
      repair: 'map',
    };
  }
  if (display === 'app' && projection === 'inactive') {
    return {
      level: 'warning',
      condition: 'preflight.display.app',
      repair: 'map',
    };
  }
  return {
    level: 'critical',
    condition: `preflight.projection.${projection}`,
    repair: 'map',
  };
}

function destinationResults(
  destination: DestinationCondition,
): PreflightResult[] {
  const scope: Scope = {
    kind: 'destination',
    id: destination.id,
    name: destination.name,
  };
  const on = projecting(destination.projection);
  if (!on && !destination.required) {
    return [
      {
        level: 'advisory',
        scope,
        condition: 'preflight.unused',
        values: {},
      },
    ];
  }
  const results: PreflightResult[] = [];
  if (!on) {
    results.push({ ...notProjecting(destination), scope, values: {} });
  }
  if (destination.pattern !== undefined) {
    results.push({
      level: 'warning',
      scope,
      condition: 'preflight.pattern',
      values: { pattern: destination.pattern },
      repair: 'map',
    });
  }
  if (destination.recording === true) {
    results.push({
      level: 'warning',
      scope,
      condition: 'preflight.recording',
      values: {},
    });
  }
  if (results.length === 0) {
    results.push({
      level: 'healthy',
      scope,
      condition: 'preflight.projecting',
      values: {},
    });
  }
  return results;
}

function contentResults(content: ContentCondition[]): PreflightResult[] {
  return content.flatMap((entry): PreflightResult[] => {
    const values = { name: entry.name, scene: entry.scene };
    if (entry.readiness === 'ready') return [];
    const pick = pickOf(entry);
    return [
      {
        level: entry.offStage ? 'warning' : 'critical',
        scope: { kind: 'inputs' },
        condition: `preflight.content.${entry.readiness}`,
        values,
        repair: 'prepare',
        ...(pick ? { pick } : {}),
      },
    ];
  });
}

const UNSURE_CLOCKS = [
  'listening',
  'holding',
  'no-clock',
  'no-link',
  'link-off',
] as const;
type UnsureClock = (typeof UNSURE_CLOCKS)[number];
const isUnsure = (clock: PreflightInput['clock']): clock is UnsureClock =>
  (UNSURE_CLOCKS as readonly string[]).includes(clock);

function timingResults(input: PreflightInput): PreflightResult[] {
  const { clock, compensation } = input;
  const scope: Scope = { kind: 'timing' };
  return [
    ...(isUnsure(clock)
      ? [
          {
            level: input.beatTimed
              ? ('warning' as const)
              : ('advisory' as const),
            scope,
            condition: `preflight.clock.${clock}` as const,
            values: {},
          },
        ]
      : []),
    ...(input.missingClockDevice === undefined
      ? []
      : [
          {
            level: 'warning' as const,
            scope,
            condition: 'preflight.clock.device' as const,
            values: { name: input.missingClockDevice },
          },
        ]),
    ...(compensation !== 0
      ? [
          {
            level: 'advisory' as const,
            scope,
            condition: 'preflight.compensation' as const,
            values: { ms: signedMs(compensation) },
          },
        ]
      : []),
  ];
}

function controlResults(input: PreflightInput): PreflightResult[] {
  const controls: Scope = { kind: 'controls' };
  return [
    ...input.missingControllers.map((name): PreflightResult => ({
      level: 'warning',
      scope: controls,
      condition: 'preflight.controller',
      values: { name },
      repair: 'controllers',
    })),
    ...(input.diagnostics === 'full'
      ? [
          {
            level: 'advisory' as const,
            scope: controls,
            condition: 'preflight.diagnostics' as const,
            values: {},
          },
        ]
      : []),
    ...(input.pending > 0
      ? [
          {
            level: 'advisory' as const,
            scope: controls,
            condition: 'preflight.pending' as const,
            values: { count: String(input.pending) },
          },
        ]
      : []),
  ];
}

export function preflight(input: PreflightInput): PreflightResult[] {
  return [
    ...input.destinations.flatMap(destinationResults),
    ...timingResults(input),
    ...contentResults(input.content),
    ...controlResults(input),
    ...(input.saveFailed
      ? [
          {
            level: 'warning' as const,
            scope: { kind: 'project' as const },
            condition: 'preflight.save' as const,
            values: {},
            repair: 'save' as const,
          },
        ]
      : []),
  ];
}

export function outputReview(
  results: readonly PreflightResult[],
): PreflightResult[] {
  return results.filter(
    (result) =>
      result.scope.kind === 'destination' && result.level !== 'advisory',
  );
}

export function verdict(results: readonly PreflightResult[]): Level {
  return results.reduce<Level>(
    (highest, result) =>
      LEVELS.indexOf(result.level) > LEVELS.indexOf(highest)
        ? result.level
        : highest,
    'healthy',
  );
}

export function reviewKey(results: readonly PreflightResult[]): string {
  return JSON.stringify(
    results
      .filter((result) => result.level === 'warning')
      .map((result) => [result.scope, result.condition, result.values]),
  );
}
