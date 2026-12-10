import { fromLevel, toLevel, type Curve } from './curves';
import { z } from 'zod';
import { BLEND_MODES } from './blend';
import { LINKABLE_SOURCES, LINK_DEFINITION_ID } from './definitions/link';
import { FITS } from './fit';
import {
  effectSpecs,
  LAYER_PARAMETERS,
  sourceSpecs,
  sourceSwitches,
  type ParameterSpec,
} from './parameters';
import { settingsOf } from '../effects';
import { maskLabel, maskParameters, maskSwitches } from './masks';
import {
  settingKey,
  settingKeySchema,
  type SettingAddress,
} from './setting-key';
import type { Label } from './strings';

export const BEATS_PER_BAR = 4;

export const NEW_SCENE_CYCLE_BEATS = 1 * BEATS_PER_BAR;

export const MAX_CYCLE_BEATS = 256 * BEATS_PER_BAR;

export const CYCLE_BARS = [1, 2, 4, 8] as const;

export const onCycle = (beat: number, cycle: number): boolean =>
  beat >= 0 && beat <= cycle;

export const SHAPES = [
  'linear',
  'step',
  'ease-in',
  'ease-out',
  'ease-in-out',
] as const;
export type Shape = (typeof SHAPES)[number];

const pointIdSchema = z.uuid().brand<'TimelinePointId'>();
export type PointId = z.infer<typeof pointIdSchema>;

export const timelineValueSchema = z.union([
  z.number(),
  z.boolean(),
  z.string(),
]);
export type TimelineValue = z.infer<typeof timelineValueSchema>;

const pointSchema = z.strictObject({
  id: pointIdSchema,
  beat: z.number().min(0),
  value: timelineValueSchema,
  shape: z.enum(SHAPES),
});
export type ControlPoint = z.infer<typeof pointSchema>;

const laneSchema = z.strictObject({
  target: z.strictObject({ owner: z.uuid(), key: settingKeySchema }),
  points: z.tuple([pointSchema], pointSchema),
});
export type Lane = z.infer<typeof laneSchema>;
export type LaneTarget = Lane['target'];
export type Points = Lane['points'];

export function asPoints(points: readonly ControlPoint[]): Points | undefined {
  const [first, ...rest] = points;
  return first && [first, ...rest];
}

export const pointAtBeat = (
  lane: Pick<Lane, 'points'>,
  beat: number,
): ControlPoint | undefined => lane.points.find((point) => point.beat === beat);

export const timelineSchema = z.strictObject({
  cycleBeats: z.int().min(1).max(MAX_CYCLE_BEATS),
  lanes: z.array(laneSchema),
});
export type Timeline = z.infer<typeof timelineSchema>;

export const newTimeline = (): Timeline => ({
  cycleBeats: NEW_SCENE_CYCLE_BEATS,
  lanes: [],
});

export type TargetKind =
  | { type: 'number'; spec: ParameterSpec }
  | { type: 'switch' }
  | { type: 'choice'; choices: readonly string[] };

export interface TimelineTarget extends LaneTarget {
  kind: TargetKind;
  label: Label;
}

export interface TargetGroup {
  kind: 'layer' | 'source' | 'effect' | 'mask';
  owner: string;
  definitionId: string | undefined;
  mask?: string;
  targets: TimelineTarget[];
}

type MaskLike = { id: string; definitionId: string };

export interface LayerLike {
  id: string;
  name: string;
  source: { id: string; definitionId: string; parameters?: unknown };
  effects: readonly {
    id: string;
    definitionId: string;
    curves?: Partial<Record<string, Curve>> | undefined;
    masks: readonly MaskLike[];
  }[];
  masks: readonly MaskLike[];
}

export interface SceneLike {
  layers: readonly LayerLike[];
  effects: LayerLike['effects'];
  timeline: Timeline;
}

const PICTURE_SOURCES: readonly string[] = [
  ...LINKABLE_SOURCES,
  LINK_DEFINITION_ID,
];

const numbers = (
  owner: string,
  specs: readonly ParameterSpec[] | undefined,
): TimelineTarget[] =>
  (specs ?? []).map((spec) => ({
    owner,
    key: spec.key,
    kind: { type: 'number', spec },
    label: spec.label,
  }));

const onOff = (owner: string, key: string, label: Label): TimelineTarget => ({
  owner,
  key,
  kind: { type: 'switch' },
  label,
});

function layerTargets(layer: LayerLike): TimelineTarget[] {
  return [
    {
      owner: layer.id,
      key: 'visible',
      kind: { type: 'switch' },
      label: 'layer.visible',
    },
    ...numbers(layer.id, LAYER_PARAMETERS),
    {
      owner: layer.id,
      key: 'blend',
      kind: { type: 'choice', choices: BLEND_MODES },
      label: 'layer.blend',
    },
    ...(PICTURE_SOURCES.includes(layer.source.definitionId)
      ? [
          {
            owner: layer.id,
            key: 'fit',
            kind: { type: 'choice', choices: FITS },
            label: 'layer.fit',
          } satisfies TimelineTarget,
        ]
      : []),
  ];
}

function maskGroups(
  list: readonly MaskLike[],
  effect: { definitionId: string } | undefined,
): TargetGroup[] {
  return list.map((mask) => ({
    kind: 'mask',
    owner: mask.id,
    definitionId: effect?.definitionId,
    mask: maskLabel(list, mask),
    targets: [
      ...maskSwitches(mask.definitionId).map((setting) =>
        onOff(mask.id, setting.key, { text: setting.label }),
      ),
      ...numbers(mask.id, maskParameters(mask.definitionId)),
      onOff(mask.id, 'invert', 'mask.invert'),
    ],
  }));
}

export function layerGroups(layer: LayerLike): TargetGroup[] {
  const groups: TargetGroup[] = [
    {
      kind: 'layer',
      owner: layer.id,
      definitionId: undefined,
      targets: layerTargets(layer),
    },
    {
      kind: 'source',
      owner: layer.source.id,
      definitionId: layer.source.definitionId,
      targets: [
        ...numbers(layer.source.id, sourceSpecs(layer.source)),
        ...sourceSwitches(layer.source).map(({ key, label }) =>
          onOff(layer.source.id, key, label),
        ),
      ],
    },
    ...effectGroups(layer.effects),
    ...maskGroups(layer.masks, undefined),
  ];
  return groups.filter((group) => group.targets.length > 0);
}

export function effectGroups(effects: LayerLike['effects']): TargetGroup[] {
  return effects.flatMap((effect): TargetGroup[] => [
    {
      kind: 'effect',
      owner: effect.id,
      definitionId: effect.definitionId,
      targets: [
        onOff(effect.id, 'bypassed', 'effect.bypass'),
        ...settingsOf(effect.definitionId)
          .filter((setting) => setting.kind === 'switch')
          .map((setting) =>
            onOff(effect.id, setting.key, { text: setting.label }),
          ),
        ...numbers(effect.id, effectSpecs(effect)),
      ],
    },
    ...maskGroups(effect.masks, effect),
  ]);
}

export function laneTree<Layer extends LayerLike>(scene: {
  layers: readonly Layer[];
}): { layer: Layer; groups: TargetGroup[] }[] {
  return scene.layers
    .toReversed()
    .map((layer) => ({ layer, groups: layerGroups(layer) }));
}

export type LaneKey = SettingAddress;

export const targetKey = (target: LaneTarget): LaneKey =>
  settingKey(target.owner, target.key);

export function sceneTargets(scene: {
  layers: readonly LayerLike[];
  effects: LayerLike['effects'];
}): Map<string, TimelineTarget> {
  return new Map(
    [
      ...scene.layers.flatMap((layer) => layerGroups(layer)),
      ...effectGroups(scene.effects),
    ]
      .flatMap((group) => group.targets)
      .map((target) => [targetKey(target), target]),
  );
}

export function fits(value: TimelineValue, kind: TargetKind): boolean {
  switch (kind.type) {
    case 'number':
      return (
        typeof value === 'number' &&
        value >= kind.spec.range.min &&
        value <= kind.spec.range.max
      );
    case 'switch':
      return typeof value === 'boolean';
    case 'choice':
      return typeof value === 'string' && kind.choices.includes(value);
  }
}

function pointProblems(lane: Lane, cycle: number, kind: TargetKind): string[] {
  const name = `The ${lane.target.key} lane`;
  return lane.points.flatMap((point, index) => {
    const previous = lane.points[index - 1];
    return [
      ...(previous && previous.beat >= point.beat
        ? [`${name} has control points out of order or on one beat.`]
        : []),
      ...(!onCycle(point.beat, cycle)
        ? [
            `${name} has a control point past the end of its ${String(cycle)}-beat cycle.`,
          ]
        : []),
      ...(fits(point.value, kind)
        ? []
        : [`${name} has a value its setting cannot take.`]),
    ];
  });
}

export function timelineProblems(scene: SceneLike): string[] {
  const targets = sceneTargets(scene);
  const seen = new Set<string>();
  return scene.timeline.lanes.flatMap((lane) => {
    const key = targetKey(lane.target);
    const target = targets.get(key);
    if (!target) {
      return [
        `A lane targets ${lane.target.key} of ${lane.target.owner}, which the scene does not have.`,
      ];
    }
    if (seen.has(key)) {
      return [`The ${lane.target.key} setting has more than one lane.`];
    }
    seen.add(key);
    return pointProblems(lane, scene.timeline.cycleBeats, target.kind);
  });
}

export function wrapBeat(beat: number, cycle: number): number {
  return ((beat % cycle) + cycle) % cycle;
}

export function eased(shape: Shape, t: number): number {
  switch (shape) {
    case 'linear':
      return t;
    case 'step':
      return 0;
    case 'ease-in':
      return t * t;
    case 'ease-out':
      return 1 - (1 - t) * (1 - t);
    case 'ease-in-out':
      return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  }
}

function segmentAt(
  points: Points,
  beat: number,
  cycle: number,
): { from: ControlPoint; fromBeat: number; to: ControlPoint; toBeat: number } {
  const [first] = points;
  const last = points.reduce((_, point) => point);
  let from = last;
  let fromBeat = last.beat - cycle;
  for (const point of points) {
    if (point.beat > beat)
      return { from, fromBeat, to: point, toBeat: point.beat };
    from = point;
    fromBeat = point.beat;
  }
  return { from, fromBeat, to: first, toBeat: first.beat + cycle };
}

export function laneValue(
  lane: Pick<Lane, 'points'>,
  beat: number,
  cycle: number,
  kind: {
    type: TargetKind['type'];
    spec?: Pick<ParameterSpec, 'range' | 'curve'>;
  },
): TimelineValue {
  const at = wrapBeat(beat, cycle);
  const { from, fromBeat, to, toBeat } = segmentAt(lane.points, at, cycle);
  if (
    kind.type !== 'number' ||
    typeof from.value !== 'number' ||
    typeof to.value !== 'number' ||
    toBeat === fromBeat
  ) {
    return from.value;
  }
  const t = (at - fromBeat) / (toBeat - fromBeat);
  const along = eased(from.shape, t);
  const { spec } = kind;
  if (spec?.curve !== 'log')
    return from.value + (to.value - from.value) * along;
  const start = toLevel(from.value, spec.range, 'log');
  const end = toLevel(to.value, spec.range, 'log');
  return fromLevel(start + (end - start) * along, spec.range, 'log');
}

export type TimelineValues = Readonly<Record<string, TimelineValue>>;

export function timelineValues(scene: SceneLike, beat: number): TimelineValues {
  const { cycleBeats: cycle, lanes } = scene.timeline;
  if (lanes.length === 0) return {};
  const targets = sceneTargets(scene);
  return Object.fromEntries(
    lanes.flatMap((lane) => {
      const key = targetKey(lane.target);
      const target = targets.get(key);
      return target
        ? [[key, laneValue(lane, beat, cycle, target.kind)] as const]
        : [];
    }),
  );
}

export function isAutomated(
  scenes: readonly Pick<SceneLike, 'timeline'>[],
  owner: string,
  key: string,
): boolean {
  return scenes.some((scene) =>
    scene.timeline.lanes.some(
      (lane) => lane.target.owner === owner && lane.target.key === key,
    ),
  );
}
