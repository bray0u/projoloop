import {
  placeIn,
  playedMarks,
  shownAt,
  takenBackAt,
} from '../../domain/arrangement-play';
import {
  countsBeats,
  trackOf,
  type Arrangement,
} from '../../domain/arrangements';
import {
  BEATS_PER_BAR,
  boundaryOf,
  presetPicks,
  shownBar,
  type Moment,
  type Picks,
  type Request,
  type SurfacePick,
} from '../../domain/launch';
import type { Project } from '../../domain/project';
import {
  showMarks,
  showSides,
  type Marks,
  type Transitions,
} from '../../domain/transitions';
import type { PlayerState } from './arrangement-player';
import {
  autoItems,
  eachPicks,
  landsAt,
  nextItem,
  turnPicks,
  type AutoItem,
  type AutoState,
} from './auto';

export const LANES_ACROSS = 16 * BEATS_PER_BAR;
export const LANES_PAST = LANES_ACROSS / 3;

export interface Shown {
  scene: string | null;
  from: number;
  marks?: Marks | undefined;
}

export interface Showing {
  picks: Picks;
  came: ReadonlyMap<string, Marks>;
}

function goneOn(
  before: readonly Shown[],
  last: Shown,
  marks: Marks | undefined,
): readonly Shown[] {
  if (marks === undefined) return before;
  const start = (last.marks ?? marks).start;
  if (last.marks?.start === start && last.marks.end === marks.end) {
    return before;
  }
  return [
    ...before.slice(0, -1),
    { ...last, marks: { start, end: marks.end } },
  ];
}

export type ShownRecord = ReadonlyMap<string, readonly Shown[]>;

function laneAfter(
  before: readonly Shown[] | undefined,
  now: Shown,
  edge: number,
): readonly Shown[] {
  const last = before?.at(-1);
  const added =
    before && last?.scene === now.scene
      ? goneOn(before, last, now.marks)
      : [...(before ?? []), now];
  const kept = added.filter((_, index) => {
    const after = added[index + 1];
    return after === undefined || after.from > edge;
  });
  return kept.length === added.length ? added : kept;
}

export function recorded(
  record: ShownRecord,
  { picks, came }: Showing,
  beat: number,
  edge: number,
): ShownRecord {
  let same = record.size === picks.size;
  const next = new Map<string, readonly Shown[]>();
  for (const [surface, scene] of picks) {
    const before = record.get(surface);
    const marks = scene === null ? undefined : came.get(surface);
    const lane = laneAfter(before, { scene, from: beat, marks }, edge);
    if (lane !== before) same = false;
    next.set(surface, lane);
  }
  return same ? record : next;
}

export interface Change {
  surface: string;
  at: number;
  scene: string | null;
  kind: 'waiting' | 'coming' | 'guess';
  marks?: Marks | undefined;
}

type Hand = Pick<Project, 'transitions' | 'transitionClock'>;

const handMarks = (project: Hand, bpm: number): Marks =>
  showMarks(showSides(project.transitions, project.transitionClock), bpm);

export function waitingChanges(
  project: Hand & Pick<Project, 'showPresets'>,
  pending: readonly Request[],
  bpm: number,
): Change[] {
  return pending.flatMap((request) => {
    const marks =
      request.marks ??
      (request.transitions
        ? showMarks(request.transitions, bpm)
        : handMarks(project, bpm));
    const preset =
      request.kind === 'recall'
        ? project.showPresets.find((entry) => entry.id === request.presetId)
        : undefined;
    const picks =
      request.kind === 'show'
        ? request.picks
        : preset
          ? presetPicks(preset)
          : [];
    return picks.map(({ surface, scene }): Change => ({
      surface,
      at: request.boundary,
      scene,
      kind: 'waiting',
      marks: scene === null ? undefined : marks,
    }));
  });
}

export interface PlayedArrangement {
  arrangement: Arrangement;
  show: Transitions;
  played: number;
  rate: number;
  bpm: number;
  beatOf: (played: number) => number;
  totalOf: (beat: number) => number;
  taken: ReadonlyMap<string, number>;
  starts?: boolean;
  bars?: PlayingBars | undefined;
}

export function playedArrangement(options: {
  arrangement: Arrangement;
  show: Transitions;
  anchor: { beat: number; played: number };
  bpm: number;
  taken: ReadonlyMap<string, number>;
  starts: boolean;
}): PlayedArrangement {
  const { arrangement, anchor, taken, starts } = options;
  const inBeats = countsBeats(arrangement.unit);
  const rate = inBeats ? 1 : options.bpm / 60;
  return {
    arrangement,
    show: options.show,
    played: anchor.played,
    rate,
    bpm: options.bpm,
    beatOf: (played) => anchor.beat + (played - anchor.played) * rate,
    totalOf: (beat) =>
      rate > 0 ? anchor.played + (beat - anchor.beat) / rate : anchor.played,
    taken,
    starts,
    bars: inBeats
      ? {
          origin: anchor.beat - anchor.played,
          length: arrangement.length,
          loops: arrangement.atEnd === 'loop',
        }
      : undefined,
  };
}

const NEAR = 1e-9;
const MOST_LOOPS = 256;

interface Step {
  total: number;
  scene: string | null;
  marks?: Marks | undefined;
}

function passSteps(
  { arrangement, show, bpm }: PlayedArrangement,
  surface: string,
  base: number,
) {
  const track = trackOf(arrangement, surface);
  const holds = arrangement.atEnd === 'hold';
  const startsAt = (time: number) =>
    track.some((clip) => Math.abs(clip.start - time) < NEAR);
  const steps: Step[] = [];
  for (const clip of track) {
    steps.push({
      total: base + clip.start,
      scene: clip.scene,
      marks: playedMarks(arrangement, clip, show, bpm),
    });
    const end = clip.start + clip.length;
    const atEnd = end >= arrangement.length - NEAR;
    const followed = atEnd ? holds || startsAt(0) : startsAt(end);
    if (!followed) steps.push({ total: base + end, scene: null });
  }
  const last = track.at(-1);
  if (holds && last) {
    steps.push({ total: base + arrangement.length, scene: last.scene });
  }
  return steps;
}

function stepsOf(
  playing: PlayedArrangement,
  surface: string,
  horizon: number,
): Step[] {
  const { arrangement, played, starts } = playing;
  const loops = arrangement.atEnd === 'loop';
  const first = loops ? Math.floor(played / arrangement.length) : 0;
  const steps: Step[] = [];
  for (let pass = first; pass < first + MOST_LOOPS; pass++) {
    const base = pass * arrangement.length;
    if (base > horizon) break;
    steps.push(...passSteps(playing, surface, base));
    if (!loops) break;
  }
  const ahead = steps.filter(
    (step) => step.total > played && step.total <= horizon,
  );
  if (!starts) return ahead;
  const place = placeIn(arrangement, played);
  const opening = shownAt(arrangement, surface, place.time, place.ended);
  if (!opening) return ahead;
  const { clip } = opening;
  const marks =
    clip && playedMarks(arrangement, clip, playing.show, playing.bpm);
  return [{ total: played, scene: opening.scene, marks }, ...ahead];
}

function goesOn(last: Change | undefined, step: Step): void {
  if (last?.marks && step.marks) {
    last.marks = { ...last.marks, end: step.marks.end };
  }
}

export function arrangementChanges(
  playing: PlayedArrangement,
  waiting: readonly Change[],
  until: number,
): Change[] {
  const { arrangement, played, taken } = playing;
  const horizon = playing.totalOf(until);
  const surfaces = [...new Set(arrangement.clips.map((clip) => clip.surface))];
  return surfaces.flatMap((surface) => {
    const asked = waiting
      .filter((change) => change.surface === surface)
      .map((change) =>
        takenBackAt(arrangement, surface, playing.totalOf(change.at)),
      );
    const back = Math.max(taken.get(surface) ?? -Infinity, ...asked);
    const place = placeIn(arrangement, played);
    let scene: string | null | undefined =
      back > played || playing.starts
        ? undefined
        : shownAt(arrangement, surface, place.time, place.ended)?.scene;
    const changes: Change[] = [];
    for (const step of stepsOf(playing, surface, horizon)) {
      if (step.total < back) continue;
      if (step.scene === scene) {
        goesOn(changes.at(-1), step);
        continue;
      }
      scene = step.scene;
      changes.push({
        surface,
        at: playing.beatOf(step.total),
        scene: step.scene,
        kind: 'coming',
        marks: step.marks,
      });
    }
    return changes;
  });
}

type LanesAuto = Pick<AutoState, 'on' | 'start' | 'next'> &
  Partial<Pick<AutoState, 'nextPicks' | 'playing'>>;

const MOST_TURNS = 64;

const unitMs = (unit: Project['auto']['unit']) =>
  unit === 'bars' ? undefined : unit === 'seconds' ? 1000 : 60_000;

function firstTurn(options: {
  project: Project;
  auto: LanesAuto;
  now: Moment;
  bpm: number;
}): number {
  const { project, auto, now, bpm } = options;
  const { auto: setup, launchTiming: timing } = project;
  const ms = unitMs(setup.unit);
  if (ms === undefined) return landsAt(setup, timing, auto.start);
  const left = setup.count * ms - (now.timeMs - auto.start.timeMs);
  return boundaryOf(timing, now.beat + (left / 60_000) * bpm);
}

const turnChanges = (
  project: Project,
  turn: { item: AutoItem; picks?: readonly SurfacePick[] | undefined },
  at: number,
  bpm: number,
) =>
  turnPicks(project, turn.item, turn.picks).map(
    ({ surface, scene }): Change => ({
      surface,
      at,
      scene,
      kind: 'guess',
      marks: scene === null ? undefined : handMarks(project, bpm),
    }),
  );

function turnAfter(project: Project, at: number, bpm: number): number {
  const { auto: setup, launchTiming: timing } = project;
  const ms = unitMs(setup.unit);
  if (ms === undefined) return landsAt(setup, timing, { beat: at, timeMs: 0 });
  return boundaryOf(timing, at + ((setup.count * ms) / 60_000) * bpm);
}

function turnedEach(
  project: Project,
  items: readonly AutoItem[],
  picks: readonly SurfacePick[],
): SurfacePick[] {
  return eachPicks({
    scenes: items.filter((entry) => entry.kind === 'scene').map(({ id }) => id),
    surfaces: picks.map(({ surface }) => surface),
    last: new Map(picks.map(({ surface, scene }) => [surface, scene])),
    order: project.auto.order,
    random: () => 0,
  });
}

export function autoChanges(options: {
  project: Project;
  auto: LanesAuto;
  now: Moment;
  bpm: number;
  waiting: boolean;
  until: number;
}): Change[] {
  const { project, auto, until } = options;
  if (!auto.on || !auto.next || auto.playing || options.waiting) return [];
  const inOrder = project.auto.order === 'in-order';
  const items = autoItems(project);
  const changes: Change[] = [];
  let item: AutoState['next'] = auto.next;
  let picks = auto.nextPicks;
  let at = firstTurn(options);
  for (let turn = 0; turn < MOST_TURNS && item; turn++) {
    changes.push(...turnChanges(project, { item, picks }, at, options.bpm));
    const next = turnAfter(project, at, options.bpm);
    if (!inOrder || at > until || next <= at || item.kind === 'arrangement') {
      break;
    }
    item = nextItem(items, item.id, 'in-order', () => 0);
    picks =
      picks && item?.kind === 'scene'
        ? turnedEach(project, items, picks)
        : undefined;
    at = next;
  }
  return changes;
}

export interface Span {
  scene: string;
  from: number;
  to: number | undefined;
  kind: 'played' | Change['kind'];
  marks?: Marks | undefined;
}

export const playingSpan = (
  lane: readonly Span[],
  beat: number,
): Span | undefined =>
  lane.findLast(
    (span) =>
      span.kind === 'played' && (span.to === undefined || span.to > beat),
  );

export function laneSpans(
  surfaces: readonly string[],
  record: ShownRecord,
  changes: readonly Change[],
): Map<string, Span[]> {
  return new Map(
    surfaces.map((surface) => {
      const steps: {
        scene: string | null;
        at: number;
        kind: Span['kind'];
        marks?: Marks | undefined;
      }[] = [
        ...(record.get(surface) ?? []).map((shown) => ({
          scene: shown.scene,
          at: shown.from,
          kind: 'played' as const,
          marks: shown.marks,
        })),
        ...changes
          .filter((change) => change.surface === surface)
          .sort((a, b) => a.at - b.at),
      ];
      const spans = steps.flatMap((step, index): Span[] =>
        step.scene === null
          ? []
          : [
              {
                scene: step.scene,
                from: step.at,
                to: steps[index + 1]?.at,
                kind: step.kind,
                marks: step.marks,
              },
            ],
      );
      return [surface, spans];
    }),
  );
}

export function drawnSpan(
  span: Pick<Span, 'from' | 'to'>,
  left: number,
  right: number,
): { from: number; to: number } | undefined {
  const from = Math.max(span.from, left);
  const to = Math.min(span.to ?? Infinity, right);
  return to > from ? { from, to } : undefined;
}

export interface LanesInput {
  project: Project;
  shown: ShownRecord;
  pending: readonly Request[];
  player: PlayerState;
  played: number | undefined;
  auto: LanesAuto;
  now: Moment;
  bpm: number;
}

function playingNow(input: LanesInput): PlayedArrangement | undefined {
  const { playing, taken } = input.player;
  const arrangement =
    playing &&
    input.project.arrangements.find((entry) => entry.id === playing.id);
  if (!playing || !arrangement) return undefined;
  const played = playing.started === undefined ? undefined : input.played;
  return playedArrangement({
    arrangement,
    show: input.project.transitions,
    anchor:
      played === undefined
        ? { beat: playing.boundary, played: playing.from }
        : { beat: input.now.beat, played },
    bpm: input.bpm,
    taken,
    starts: played === undefined,
  });
}

export function lanesNow(input: LanesInput): {
  spans: Map<string, Span[]>;
  ticks: BarTick[];
} {
  const { project, now } = input;
  const left = now.beat - LANES_PAST - BEATS_PER_BAR;
  const until = now.beat + LANES_ACROSS;
  const waiting = waitingChanges(project, input.pending, input.bpm);
  const playing = playingNow(input);
  const further = playing
    ? playing.beatOf(playing.arrangement.length) - playing.beatOf(0)
    : 0;
  const changes = [
    ...waiting,
    ...(playing ? arrangementChanges(playing, waiting, until + further) : []),
    ...autoChanges({
      project,
      auto: input.auto,
      now,
      bpm: input.bpm,
      waiting: input.pending.length > 0,
      until,
    }),
  ];
  const surfaces = project.projectionArrangement.mappingSurfaces.map(
    (surface) => surface.id as string,
  );
  const spans = laneSpans(surfaces, input.shown, changes);
  for (const [surface, lane] of spans) {
    spans.set(
      surface,
      lane.filter((span) => drawnSpan(span, left, until) !== undefined),
    );
  }
  return { spans, ticks: barTicks(left, until, playing?.bars) };
}

export interface BarTick {
  beat: number;
  bar: number;
}

export interface PlayingBars {
  origin: number;
  length: number;
  loops: boolean;
}

function clockTicks(from: number, to: number): BarTick[] {
  const ticks: BarTick[] = [];
  const first = Math.max(0, Math.ceil(from / BEATS_PER_BAR)) * BEATS_PER_BAR;
  for (let beat = first; beat <= to; beat += BEATS_PER_BAR) {
    ticks.push({ beat, bar: shownBar(beat / BEATS_PER_BAR + 1) });
  }
  return ticks;
}

function passTicks(
  base: number,
  from: number,
  to: number,
  length: number,
): BarTick[] {
  const ticks: BarTick[] = [];
  const skipped = Math.max(0, Math.ceil((from - base) / BEATS_PER_BAR));
  for (let bar = skipped; bar * BEATS_PER_BAR < length; bar++) {
    const beat = base + bar * BEATS_PER_BAR;
    if (beat > to) break;
    ticks.push({ beat, bar: bar + 1 });
  }
  return ticks;
}

function ownTicks(from: number, to: number, playing: PlayingBars): BarTick[] {
  const { origin, length, loops } = playing;
  if (!loops) return passTicks(origin, from, to, Infinity);
  const ticks: BarTick[] = [];
  const first = Math.max(0, Math.floor((from - origin) / length));
  for (let base = origin + first * length; base <= to; base += length) {
    ticks.push(...passTicks(base, from, to, length));
  }
  return ticks;
}

export function barTicks(
  from: number,
  to: number,
  playing: PlayingBars | undefined,
): BarTick[] {
  if (!playing) return clockTicks(from, to);
  return [
    ...clockTicks(from, Math.min(to, playing.origin - NEAR)),
    ...ownTicks(from, to, playing),
  ];
}
