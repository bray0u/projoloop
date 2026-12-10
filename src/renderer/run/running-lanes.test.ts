import { describe, expect, it } from 'vitest';
import type { Arrangement } from '../../domain/arrangements';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { addScene, setLaunchTiming } from '../../domain/scene-edits';
import { sequentialIds } from '../../domain/test-ids';
import {
  CUTS,
  DEFAULT_TRANSITIONS,
  type FadeClock,
  type Marks,
  type Sides,
  type Transitions,
} from '../../domain/transitions';
import type { Request } from '../../domain/launch';
import {
  arrangementChanges,
  autoChanges,
  barTicks,
  drawnSpan,
  lanesNow,
  laneSpans,
  playedArrangement,
  recorded,
  waitingChanges,
  playingSpan,
  type Change,
  type PlayedArrangement,
  type Span,
} from './running-lanes';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const SHOWS: Marks = { start: { kind: 'cut', own: false } };

const CLIP: Marks = { ...SHOWS, end: { kind: 'cut', own: false } };

const showing = (picks: ReadonlyMap<string, string | null>) => ({
  picks,
  came: new Map<string, Marks>(),
});

const S1 = 'surface-1';
const S2 = 'surface-2';

describe('the record of what each surface showed', () => {
  it('starts with what shows now and adds each change at its beat', () => {
    const first = recorded(new Map(), showing(new Map([[S1, 'intro']])), 2, 0);
    expect(first.get(S1)).toEqual([{ scene: 'intro', from: 2 }]);
    const same = recorded(first, showing(new Map([[S1, 'intro']])), 5, 0);
    expect(same).toBe(first);
    const next = recorded(same, showing(new Map([[S1, null]])), 8, 0);
    expect(next.get(S1)).toEqual([
      { scene: 'intro', from: 2 },
      { scene: null, from: 8 },
    ]);
  });

  it('forgets what ended before the lanes’ left edge, never what shows', () => {
    let record = recorded(new Map(), showing(new Map([[S1, 'a']])), 0, 0);
    record = recorded(record, showing(new Map([[S1, 'b']])), 4, 0);
    record = recorded(record, showing(new Map([[S1, 'c']])), 8, 0);
    expect(
      recorded(record, showing(new Map([[S1, 'c']])), 30, 6).get(S1),
    ).toEqual([
      { scene: 'b', from: 4 },
      { scene: 'c', from: 8 },
    ]);
    expect(
      recorded(record, showing(new Map([[S1, 'c']])), 99, 90).get(S1),
    ).toEqual([{ scene: 'c', from: 8 }]);
  });

  it('forgets a scene that ended on the edge itself', () => {
    let record = recorded(new Map(), showing(new Map([[S1, 'a']])), 0, 0);
    record = recorded(record, showing(new Map([[S1, 'b']])), 4, 0);
    expect(
      recorded(record, showing(new Map([[S1, 'b']])), 9, 4).get(S1),
    ).toEqual([{ scene: 'b', from: 4 }]);
  });

  it('keeps the marks each scene came with; nothing has none', () => {
    const fade: Marks = { start: { kind: 'fade', own: true } };
    const came = new Map([[S1, fade]]);
    const first = recorded(
      new Map(),
      { picks: new Map([[S1, 'a']]), came },
      2,
      0,
    );
    expect(first.get(S1)).toEqual([{ scene: 'a', from: 2, marks: fade }]);
    const off = recorded(first, { picks: new Map([[S1, null]]), came }, 4, 0);
    expect(off.get(S1)!.at(-1)).toEqual({ scene: null, from: 4 });
  });

  it('the same scene asked again keeps its start and its beat, and takes the new end', () => {
    const start = { kind: 'fade', own: true } as const;
    const end = { kind: 'fade', own: false } as const;
    const picks = new Map([[S1, 'a']]);
    const first = recorded(
      new Map(),
      { picks, came: new Map([[S1, { start, end }]]) },
      2,
      0,
    );
    const again: Marks = {
      start: { kind: 'cut', own: false },
      end: { kind: 'cut', own: true },
    };
    const next = recorded(first, { picks, came: new Map([[S1, again]]) }, 6, 0);
    expect(next.get(S1)).toEqual([
      { scene: 'a', from: 2, marks: { start, end: again.end } },
    ]);
    expect(recorded(next, { picks, came: new Map([[S1, again]]) }, 7, 0)).toBe(
      next,
    );
    const settled = recorded(next, { picks, came: new Map() }, 8, 0);
    expect(settled).toBe(next);
  });

  it('the same scene asked again keeps what the surface showed before it', () => {
    const came = (marks: Marks) => new Map([[S1, marks]]);
    let record = recorded(new Map(), showing(new Map([[S1, 'a']])), 0, 0);
    record = recorded(record, showing(new Map([[S1, null]])), 2, 0);
    record = recorded(
      record,
      { picks: new Map([[S1, 'b']]), came: came(SHOWS) },
      4,
      0,
    );
    record = recorded(
      record,
      { picks: new Map([[S1, 'b']]), came: came(CLIP) },
      6,
      0,
    );
    expect(record.get(S1)).toEqual([
      { scene: 'a', from: 0 },
      { scene: null, from: 2 },
      { scene: 'b', from: 4, marks: CLIP },
    ]);
  });

  it('a scene that showed before anything was asked takes the marks of the first change on it', () => {
    const picks = new Map([[S1, 'a']]);
    const first = recorded(new Map(), showing(picks), 0, 0);
    const next = recorded(first, { picks, came: new Map([[S1, CLIP]]) }, 3, 0);
    expect(next.get(S1)).toEqual([{ scene: 'a', from: 0, marks: CLIP }]);
    expect(recorded(next, { picks, came: new Map([[S1, CLIP]]) }, 4, 0)).toBe(
      next,
    );
  });

  it('drops a surface that is gone', () => {
    const record = recorded(new Map(), showing(new Map([[S1, 'a']])), 0, 0);
    expect(recorded(record, showing(new Map([[S2, 'a']])), 1, 0).has(S1)).toBe(
      false,
    );
  });
});

describe('a waiting change', () => {
  const request = (body: Partial<Request>): Request =>
    ({
      id: 'r1',
      surfaces: [S1],
      boundary: 8,
      timing: 'bar',
      kind: 'show',
      picks: [{ surface: S1, scene: 'break' }],
      ...body,
    }) as Request;

  const show = (
    transitions: Transitions = DEFAULT_TRANSITIONS,
    transitionClock: FadeClock = 'beats',
  ) => ({ showPresets: [], transitions, transitionClock });

  const mark = (changes: Change[]) => changes[0]!.marks;

  it('lands on its beat, on each of its surfaces', () => {
    expect(waitingChanges(show(), [request({})], 120)).toEqual([
      { surface: S1, at: 8, scene: 'break', kind: 'waiting', marks: SHOWS },
    ]);
  });

  it('shows the start it will use: the show’s, the one it was asked with, or its marks', () => {
    const project = show({
      ...DEFAULT_TRANSITIONS,
      start: { kind: 'fade', beats: 1, seconds: 5 },
    });
    expect(mark(waitingChanges(project, [request({})], 120))).toEqual({
      start: { kind: 'fade', own: false, beats: 1 },
    });
    const asked: Sides = {
      ...CUTS,
      start: { kind: 'crossfade', length: 2 },
    };
    expect(
      mark(waitingChanges(project, [request({ transitions: asked })], 120)),
    ).toEqual({ start: { kind: 'crossfade', own: false, beats: 2 } });
    expect(
      mark(
        waitingChanges(
          project,
          [request({ transitions: asked, marks: CLIP })],
          120,
        ),
      ),
    ).toBe(CLIP);
  });

  it('places a start in seconds through the tempo: seconds × BPM / 60 beats', () => {
    const project = show(
      {
        ...DEFAULT_TRANSITIONS,
        start: { kind: 'fade', beats: 1, seconds: 2 },
      },
      'seconds',
    );
    expect(mark(waitingChanges(project, [request({})], 90))).toEqual({
      start: { kind: 'fade', own: false, beats: 3 },
    });
    const asked: Sides = {
      clock: 'seconds',
      start: { kind: 'crossfade', length: 0.5 },
      end: CUTS.end,
    };
    expect(
      mark(waitingChanges(project, [request({ transitions: asked })], 120)),
    ).toEqual({ start: { kind: 'crossfade', own: false, beats: 1 } });
  });

  it('with no tempo known, a start in seconds has no beats to draw', () => {
    const project = show(
      {
        ...DEFAULT_TRANSITIONS,
        start: { kind: 'fade', beats: 1, seconds: 2 },
      },
      'seconds',
    );
    expect(mark(waitingChanges(project, [request({})], 0))).toEqual({
      start: { kind: 'fade', own: false },
    });
  });

  it('of a preset shows the preset’s scenes; a preset gone shows nothing', () => {
    const preset = {
      id: 'p1',
      surfaces: [
        { id: S1, scene: 'a' },
        { id: S2, scene: null },
      ],
    };
    const recall = request({ kind: 'recall', presetId: 'p1' } as never);
    expect(
      waitingChanges(
        { ...show(), showPresets: [preset] as never },
        [recall],
        120,
      ),
    ).toEqual([
      { surface: S1, at: 8, scene: 'a', kind: 'waiting', marks: SHOWS },
      { surface: S2, at: 8, scene: null, kind: 'waiting' },
    ]);
    expect(waitingChanges(show(), [recall], 120)).toEqual([]);
  });
});

const arrangement = (atEnd: 'loop' | 'hold'): Arrangement =>
  ({
    id: 'arr',
    name: 'Main',
    unit: 'bars',
    length: 16,
    atEnd,
    clips: [
      {
        id: 'c1',
        surface: S1,
        scene: 'a',
        start: 0,
        length: 8,
        transitions: {},
      },
      {
        id: 'c2',
        surface: S1,
        scene: 'b',
        start: 8,
        length: 4,
        transitions: {},
      },
    ],
  }) as never;

const played = (
  atEnd: 'loop' | 'hold',
  more: Partial<PlayedArrangement> = {},
): PlayedArrangement => ({
  arrangement: arrangement(atEnd),
  show: DEFAULT_TRANSITIONS,
  played: 2,
  rate: 1,
  bpm: 120,
  beatOf: (total) => 100 + total,
  totalOf: (beat) => beat - 100,
  taken: new Map(),
  ...more,
});

const places = (changes: readonly Change[]) =>
  changes.map((change) => `${String(change.at)}:${String(change.scene)}`);

describe('what a playing arrangement brings', () => {
  it('each clip’s start, a gap’s start, and the next loop', () => {
    expect(places(arrangementChanges(played('loop'), [], 120))).toEqual([
      '108:b',
      '112:null',
      '116:a',
    ]);
  });

  it('holding, the last clip’s scene comes back at the end, then nothing', () => {
    expect(places(arrangementChanges(played('hold'), [], 200))).toEqual([
      '108:b',
      '112:null',
      '116:b',
    ]);
  });

  const withClips = (atEnd: 'loop' | 'hold', clips: [string, number][]) =>
    played(atEnd, {
      arrangement: {
        ...arrangement(atEnd),
        clips: clips.map(([scene, start]) => ({
          id: scene,
          surface: S1,
          scene,
          start,
          length: 8,
          transitions: {},
        })),
      } as never,
    });

  it('holding to its end with nothing at its start: no gap', () => {
    const playing = withClips('hold', [['a', 8]]);
    expect(places(arrangementChanges(playing, [], 130))).toEqual(['108:a']);
  });

  it('holding, its only clip comes back at the end after a gap', () => {
    const playing = withClips('hold', [['a', 0]]);
    expect(places(arrangementChanges(playing, [], 130))).toEqual([
      '108:null',
      '116:a',
    ]);
  });

  it('each clip comes with its marks: its own sides, or the show’s', () => {
    const show = {
      start: { kind: 'fade', beats: 1, seconds: 5 },
      end: { kind: 'fade', beats: 2, seconds: 5 },
    } as const;
    const base = withClips('loop', [
      ['a', 0],
      ['b', 8],
    ]);
    const [first, second] = base.arrangement.clips;
    const playing: PlayedArrangement = {
      ...base,
      show,
      arrangement: {
        ...base.arrangement,
        clips: [
          first!,
          { ...second!, transitions: { end: { kind: 'cut', length: 1 } } },
        ],
      },
    };
    expect(
      arrangementChanges(playing, [], 120).map((change) => change.marks),
    ).toEqual([
      {
        start: { kind: 'fade', own: false, beats: 1 },
        end: { kind: 'cut', own: true },
      },
      {
        start: { kind: 'fade', own: false, beats: 1 },
        end: { kind: 'fade', own: false, beats: 2 },
      },
    ]);
  });

  it('counting seconds, a side’s mark is its seconds × BPM / 60 beats; none with no tempo', () => {
    const base = withClips('loop', [
      ['a', 0],
      ['b', 8],
    ]);
    const [first, second] = base.arrangement.clips;
    const seconds = (bpm: number): PlayedArrangement => ({
      ...base,
      bpm,
      rate: bpm / 60,
      show: {
        start: { kind: 'fade', beats: 4, seconds: 2 },
        end: { kind: 'cut', beats: 1, seconds: 1 },
      },
      arrangement: {
        ...base.arrangement,
        unit: 'seconds',
        clips: [
          first!,
          {
            ...second!,
            transitions: { end: { kind: 'fade', length: 0.5 } },
          },
        ],
      },
    });
    const marks = (bpm: number) =>
      arrangementChanges(seconds(bpm), [], 120)[0]!.marks;
    expect(marks(90)).toEqual({
      start: { kind: 'fade', own: false, beats: 3 },
      end: { kind: 'fade', own: true, beats: 0.75 },
    });
    expect(marks(0)).toEqual({
      start: { kind: 'fade', own: false },
      end: { kind: 'fade', own: true },
    });
  });

  it('the same scene on touching clips is one change: the first clip’s start, the last one’s end', () => {
    const base = withClips('hold', [
      ['b', 0],
      ['a', 8],
    ]);
    const [first, second] = base.arrangement.clips;
    const own = { kind: 'fade', length: 1 } as const;
    const playing: PlayedArrangement = {
      ...base,
      arrangement: {
        ...base.arrangement,
        length: 24,
        clips: [
          first!,
          { ...second!, transitions: { start: own } },
          {
            ...second!,
            id: 'c3' as never,
            start: 16,
            transitions: { end: own },
          },
        ],
      },
    };
    const changes = arrangementChanges(playing, [], 130);
    expect(places(changes)).toEqual(['108:a']);
    expect(changes[0]!.marks).toEqual({
      start: { kind: 'fade', own: true, beats: 1 },
      end: { kind: 'fade', own: true },
    });
  });

  it('the playing scene on the next clip too: no change, nothing to mark', () => {
    const playing = withClips('hold', [
      ['a', 0],
      ['a', 8],
    ]);
    expect(arrangementChanges(playing, [], 130)).toEqual([]);
  });

  it('a scene that goes on gives its end to its own change, not to the one before', () => {
    const base = withClips('hold', [
      ['b', 0],
      ['c', 8],
      ['a', 16],
    ]);
    const [first, second, third] = base.arrangement.clips;
    const own = { kind: 'fade', length: 1 } as const;
    const playing: PlayedArrangement = {
      ...base,
      arrangement: {
        ...base.arrangement,
        length: 32,
        clips: [
          first!,
          second!,
          third!,
          {
            ...third!,
            id: 'c4' as never,
            start: 24,
            transitions: { end: own },
          },
        ],
      },
    };
    const changes = arrangementChanges(playing, [], 140);
    expect(places(changes)).toEqual(['108:c', '116:a']);
    expect(changes.map((change) => change.marks?.end)).toEqual([
      { kind: 'cut', own: false },
      { kind: 'fade', own: true },
    ]);
  });

  it('one that waits to start opens with its first clip’s marks', () => {
    const playing = {
      ...withClips('loop', [['a', 0]]),
      played: 0,
      starts: true,
    };
    expect(arrangementChanges(playing, [], 104)[0]).toMatchObject({
      at: 100,
      scene: 'a',
      marks: CLIP,
    });
  });

  it('looping from its last clip straight into its first: no gap', () => {
    const playing = withClips('loop', [
      ['a', 0],
      ['b', 8],
    ]);
    expect(places(arrangementChanges(playing, [], 120))).toEqual([
      '108:b',
      '116:a',
    ]);
  });

  it('reads a change that lands on the last beat asked', () => {
    expect(places(arrangementChanges(played('loop'), [], 116))).toEqual([
      '108:b',
      '112:null',
      '116:a',
    ]);
  });

  it('leaves alone a surface with no clip', () => {
    const changes = arrangementChanges(played('loop'), [], 120);
    expect(changes.every((change) => change.surface === S1)).toBe(true);
    expect(changes.every((change) => change.kind === 'coming')).toBe(true);
  });

  it('takes back a surface you picked at its next clip only', () => {
    const taken = new Map([[S1, 8]]);
    expect(
      places(arrangementChanges(played('loop', { taken }), [], 114)),
    ).toEqual(['108:b', '112:null']);
    const never = new Map([[S1, Infinity]]);
    expect(
      arrangementChanges(played('hold', { taken: never }), [], 200),
    ).toEqual([]);
  });

  it('after a waiting change, comes back at the surface’s next clip', () => {
    const waiting: Change[] = [
      { surface: S1, at: 104, scene: 'break', kind: 'waiting', marks: SHOWS },
    ];
    expect(places(arrangementChanges(played('loop'), waiting, 120))).toEqual([
      '108:b',
      '112:null',
      '116:a',
    ]);
    const late: Change[] = [
      { surface: S1, at: 109, scene: 'break', kind: 'waiting', marks: SHOWS },
    ];
    expect(places(arrangementChanges(played('loop'), late, 120))).toEqual([
      '116:a',
    ]);
  });

  it('a loop played many times brings the changes of the pass in play', () => {
    const far = 16 * 1000;
    const playing = played('loop', {
      played: far + 2,
      beatOf: (total) => total - far,
      totalOf: (beat) => beat + far,
    });
    expect(places(arrangementChanges(playing, [], 20))).toEqual([
      '8:b',
      '12:null',
      '16:a',
    ]);
  });

  it('a very short loop brings the changes of 256 passes at most', () => {
    const playing = played('loop', {
      played: 0.25,
      arrangement: {
        ...arrangement('loop'),
        length: 1,
        clips: [
          {
            id: 'c1',
            surface: S1,
            scene: 'a',
            start: 0,
            length: 0.5,
            transitions: {},
          },
        ],
      } as never,
    });
    const changes = arrangementChanges(playing, [], 100 + 1000);
    expect(changes).toHaveLength(1 + 255 * 2);
    expect(changes.at(-1)!.at).toBe(100 + 255.5);
  });
});

describe('an arrangement as the lanes read it', () => {
  it('counting bars: one beat of it is one beat of the clock', () => {
    const lanes = playedArrangement({
      show: DEFAULT_TRANSITIONS,
      arrangement: arrangement('loop'),
      anchor: { beat: 102, played: 2 },
      bpm: 120,
      taken: new Map(),
      starts: false,
    });
    expect(lanes.beatOf(10)).toBe(110);
    expect(lanes.totalOf(110)).toBe(10);
    expect(lanes.bars).toEqual({ origin: 100, length: 16, loops: true });
  });

  it('counting seconds: placed at the tempo of now, with no bars of its own', () => {
    const timed = { ...arrangement('hold'), unit: 'seconds' as const };
    const lanes = playedArrangement({
      show: DEFAULT_TRANSITIONS,
      arrangement: timed,
      anchor: { beat: 40, played: 3 },
      bpm: 120,
      taken: new Map(),
      starts: false,
    });
    expect(lanes.beatOf(5)).toBe(44);
    expect(lanes.totalOf(44)).toBe(5);
    expect(lanes.bars).toBeUndefined();
  });

  it('on a clock that stands still, brings nothing', () => {
    const timed = { ...arrangement('loop'), unit: 'seconds' as const };
    const lanes = playedArrangement({
      show: DEFAULT_TRANSITIONS,
      arrangement: timed,
      anchor: { beat: 40, played: 3 },
      bpm: 0,
      taken: new Map(),
      starts: false,
    });
    expect(arrangementChanges(lanes, [], 100)).toEqual([]);
  });

  it('waiting for its bar line: what it starts with comes too', () => {
    const lanes = playedArrangement({
      show: DEFAULT_TRANSITIONS,
      arrangement: arrangement('loop'),
      anchor: { beat: 104, played: 4 },
      bpm: 120,
      taken: new Map(),
      starts: true,
    });
    expect(places(arrangementChanges(lanes, [], 112))).toEqual([
      '104:a',
      '108:b',
      '112:null',
    ]);
  });
});

describe('what Auto brings', () => {
  function project(order: 'in-order' | 'random') {
    const store = createProjectStore(createNewProject(sequentialIds()));
    store.commit(
      addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
    );
    store.commit(
      addScene({ scene: id(0xb0), layer: id(0xb1), source: id(0xb2) }),
    );
    store.commit(setLaunchTiming('bar'));
    const made = store.getState().project;
    return { ...made, auto: { ...made.auto, order, unit: 'bars', count: 2 } };
  }

  it('in order: the next turns, each a count later, round the scenes', () => {
    const made = project('in-order');
    const [one, two, three] = made.scenes.map((scene) => scene.id as string);
    const surface = made.projectionArrangement.mappingSurfaces[0]!.id;
    const changes = autoChanges({
      project: made as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: two!, name: 'Scene 2' },
      },
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      waiting: false,
      until: 26,
    });
    expect(changes).toEqual([
      { surface, at: 8, scene: two, kind: 'guess', marks: SHOWS },
      { surface, at: 16, scene: three, kind: 'guess', marks: SHOWS },
      { surface, at: 24, scene: one, kind: 'guess', marks: SHOWS },
      { surface, at: 32, scene: two, kind: 'guess', marks: SHOWS },
    ]);
  });

  it('each surface its own: the picks it names, then the next in order', () => {
    const made = project('in-order');
    const [, two, three] = made.scenes.map((scene) => scene.id as string);
    const first = made.projectionArrangement.mappingSurfaces[0]!.id;
    const changes = autoChanges({
      project: made as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: two!, name: 'Scene 2' },
        nextPicks: [{ surface: first, scene: two! }],
      },
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      waiting: false,
      until: 10,
    });
    expect(changes.map((change) => [change.at, change.scene])).toEqual([
      [8, two],
      [16, three],
    ]);
  });

  it('in Random: the next turn only', () => {
    const made = project('random');
    const two = made.scenes[1]!.id as string;
    const changes = autoChanges({
      project: made as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: two, name: 'Scene 2' },
      },
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      waiting: false,
      until: 100,
    });
    expect(places(changes)).toEqual([`8:${two}`]);
  });

  it('counting seconds, places each turn at the tempo of now', () => {
    const made = project('in-order');
    const timed = {
      ...made,
      auto: { ...made.auto, unit: 'seconds', count: 4 },
    };
    const two = made.scenes[1]!.id as string;
    const changes = autoChanges({
      project: timed as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: two, name: 'Scene 2' },
      },
      now: { beat: 1, timeMs: 1000 },
      bpm: 120,
      waiting: false,
      until: 12,
    });
    const three = made.scenes[2]!.id as string;
    expect(places(changes)).toEqual([`8:${two}`, `20:${three}`]);
  });

  it('counting seconds, counts from when the turn started', () => {
    const made = project('in-order');
    const timed = {
      ...made,
      auto: { ...made.auto, unit: 'seconds', count: 4 },
    };
    const two = made.scenes[1]!.id as string;
    const changes = autoChanges({
      project: timed as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 2000 },
        next: { kind: 'scene', id: two, name: 'Scene 2' },
      },
      now: { beat: 1, timeMs: 3000 },
      bpm: 120,
      waiting: false,
      until: 2,
    });
    expect(places(changes)[0]).toBe(`8:${two}`);
  });

  it('on a clock that stands still, counting seconds: the next turn only', () => {
    const made = project('in-order');
    const timed = {
      ...made,
      launchTiming: 'immediate',
      auto: { ...made.auto, unit: 'seconds', count: 4 },
    };
    const two = made.scenes[1]!.id as string;
    const changes = autoChanges({
      project: timed as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: two, name: 'Scene 2' },
      },
      now: { beat: 1, timeMs: 1000 },
      bpm: 0,
      waiting: false,
      until: 100,
    });
    expect(places(changes)).toEqual([`1:${two}`]);
  });

  it('reads one turn past the one that lands on the last beat asked', () => {
    const made = project('in-order');
    const two = made.scenes[1]!.id as string;
    const changes = autoChanges({
      project: made as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: two, name: 'Scene 2' },
      },
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      waiting: false,
      until: 16,
    });
    expect(changes.map((change) => change.at)).toEqual([8, 16, 24]);
  });

  it('in order: no turn after an arrangement’s own, as its length is not known here', () => {
    const made = project('in-order');
    const [one, , three] = made.scenes.map((scene) => scene.id as string);
    const surface = made.projectionArrangement.mappingSurfaces[0]!.id;
    const withArrangement = {
      ...made,
      auto: { ...made.auto, kinds: ['scenes', 'arrangements'] },
      arrangements: [
        {
          id: 'arrangement',
          name: 'Arrangement 1',
          unit: 'bars',
          length: 16,
          atEnd: 'loop',
          clips: [
            {
              id: 'clip',
              surface,
              scene: one,
              start: 0,
              length: 8,
              transitions: {},
            },
          ],
        },
      ],
    };
    const changes = autoChanges({
      project: withArrangement as never,
      auto: {
        on: true,
        start: { beat: 0, timeMs: 0 },
        next: { kind: 'scene', id: three!, name: 'Scene 3' },
      },
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      waiting: false,
      until: 100,
    });
    expect(places(changes)).toEqual([`8:${three!}`]);
  });

  it('off with a turn known, on with none, or one waiting: nothing', () => {
    const made = project('in-order');
    const two = made.scenes[1]!.id as string;
    const base = {
      project: made as never,
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      until: 100,
    };
    const next = { kind: 'scene' as const, id: two, name: 'Scene 2' };
    const start = { beat: 0, timeMs: 0 };
    const none = (
      waiting: boolean,
      on: boolean,
      turn: typeof next | undefined,
    ) => autoChanges({ ...base, waiting, auto: { on, start, next: turn } });
    expect(none(false, true, next)).not.toEqual([]);
    expect(none(false, false, next)).toEqual([]);
    expect(none(false, true, undefined)).toEqual([]);
    expect(none(true, true, next)).toEqual([]);
  });

  it('off, or while a change waits: nothing', () => {
    const made = project('in-order');
    const base = {
      project: made as never,
      now: { beat: 1, timeMs: 500 },
      bpm: 120,
      until: 100,
    };
    const next = { kind: 'scene' as const, id: 'x', name: 'x' };
    const start = { beat: 0, timeMs: 0 };
    expect(
      autoChanges({
        ...base,
        waiting: false,
        auto: { on: false, start, next: undefined },
      }),
    ).toEqual([]);
    expect(
      autoChanges({ ...base, waiting: true, auto: { on: true, start, next } }),
    ).toEqual([]);
  });
});

describe('the span a surface plays', () => {
  const span = (from: number, to: number | undefined, kind: Span['kind']) => ({
    scene: 'a',
    from,
    to,
    kind,
  });

  it('is its last played one, while it still goes', () => {
    const lane = [
      span(0, 8, 'played'),
      span(8, 16, 'played'),
      span(16, undefined, 'coming'),
    ];
    expect(playingSpan(lane, 10)).toBe(lane[1]);
    expect(playingSpan(lane.slice(0, 1), 3)).toBe(lane[0]);
    expect(playingSpan([span(0, undefined, 'played')], 99)).toMatchObject({
      from: 0,
    });
  });

  it('is none when the surface shows nothing, or only has scenes to come', () => {
    expect(playingSpan([span(0, 8, 'played')], 8)).toBeUndefined();
    expect(playingSpan([span(12, undefined, 'waiting')], 10)).toBeUndefined();
    expect(playingSpan([], 0)).toBeUndefined();
  });
});

describe('the lanes', () => {
  it('each span carries the marks its scene came or comes with', () => {
    const came: Marks = { start: { kind: 'fade', own: true } };
    const lanes = laneSpans(
      [S1],
      new Map([[S1, [{ scene: 'a', from: 90, marks: came }]]]),
      [{ surface: S1, at: 104, scene: 'b', kind: 'coming', marks: CLIP }],
    );
    expect(lanes.get(S1)!.map((each) => each.marks)).toEqual([came, CLIP]);
  });

  const record = new Map([
    [
      S1,
      [
        { scene: 'a', from: 90 },
        { scene: 'b', from: 96 },
      ],
    ],
    [S2, [{ scene: null, from: 90 }]],
  ]);

  it('what played ends where the next began; what shows has no end', () => {
    expect(laneSpans([S1, S2], record, []).get(S1)).toEqual([
      { scene: 'a', from: 90, to: 96, kind: 'played' },
      { scene: 'b', from: 96, to: undefined, kind: 'played' },
    ]);
  });

  it('a surface showing nothing has an empty lane', () => {
    expect(laneSpans([S1, S2], record, []).get(S2)).toEqual([]);
  });

  it('a change to come ends what shows, and runs to the change after it', () => {
    const changes: Change[] = [
      { surface: S1, at: 108, scene: null, kind: 'coming' },
      { surface: S1, at: 104, scene: 'break', kind: 'waiting', marks: SHOWS },
      { surface: S1, at: 112, scene: 'a', kind: 'guess' },
    ];
    expect(laneSpans([S1], record, changes).get(S1)).toEqual([
      { scene: 'a', from: 90, to: 96, kind: 'played' },
      { scene: 'b', from: 96, to: 104, kind: 'played' },
      { scene: 'break', from: 104, to: 108, kind: 'waiting', marks: SHOWS },
      { scene: 'a', from: 112, to: undefined, kind: 'guess' },
    ]);
  });
});

describe('the part of a scene the lanes draw', () => {
  it('is cut at both edges; one with no end runs to the right edge', () => {
    expect(drawnSpan({ from: 10, to: 20 }, 0, 64)).toEqual({
      from: 10,
      to: 20,
    });
    expect(drawnSpan({ from: -5, to: 70 }, 0, 64)).toEqual({ from: 0, to: 64 });
    expect(drawnSpan({ from: 10, to: undefined }, 0, 64)).toEqual({
      from: 10,
      to: 64,
    });
  });

  it('is nothing for a scene all outside', () => {
    expect(drawnSpan({ from: -9, to: 0 }, 0, 64)).toBeUndefined();
    expect(drawnSpan({ from: 64, to: undefined }, 0, 64)).toBeUndefined();
  });
});

describe('the lanes now', () => {
  function show() {
    const store = createProjectStore(createNewProject(sequentialIds()));
    store.commit(
      addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
    );
    const made = store.getState().project;
    const surface = made.projectionArrangement.mappingSurfaces[0]!.id as string;
    const [one, two] = made.scenes.map((scene) => scene.id as string);
    return { made, surface, one: one!, two: two! };
  }
  const off = { on: false, start: { beat: 0, timeMs: 0 }, next: undefined };
  const stopped = { playing: undefined, taken: new Map<string, number>() };

  it('put what showed, what shows and what waits on each surface’s lane', () => {
    const { made, surface, one, two } = show();
    const lanes = lanesNow({
      project: made,
      shown: new Map([[surface, [{ scene: one, from: 90 }]]]),
      pending: [
        {
          id: 'r1',
          surfaces: [surface],
          boundary: 104,
          timing: 'bar',
          kind: 'show',
          picks: [{ surface, scene: two }],
        },
      ],
      player: stopped,
      played: undefined,
      auto: off,
      now: { beat: 101, timeMs: 0 },
      bpm: 120,
    });
    expect(lanes.spans.get(surface)).toEqual([
      { scene: one, from: 90, to: 104, kind: 'played' },
      { scene: two, from: 104, to: undefined, kind: 'waiting', marks: SHOWS },
    ]);
    expect(lanes.ticks.map((tick) => tick.bar)).toContain(26);
  });

  it('follow a playing arrangement, and count its bars on the ruler', () => {
    const { made, surface, one, two } = show();
    const playing = {
      ...arrangement('loop'),
      clips: [
        { id: 'c1', surface, scene: one, start: 0, length: 8, transitions: {} },
        { id: 'c2', surface, scene: two, start: 8, length: 8, transitions: {} },
      ],
    };
    const lanes = lanesNow({
      project: { ...made, arrangements: [playing] } as never,
      shown: new Map([[surface, [{ scene: one, from: 100 }]]]),
      pending: [],
      player: {
        playing: {
          id: 'arr',
          boundary: 100,
          from: 0,
          started: { at: { beat: 100, timeMs: 0 }, from: 0 },
        },
        taken: new Map(),
      },
      played: 2,
      auto: off,
      now: { beat: 102, timeMs: 0 },
      bpm: 120,
    });
    const lane = lanes.spans.get(surface)!;
    expect(lane.slice(0, 3)).toEqual([
      { scene: one, from: 100, to: 108, kind: 'played' },
      { scene: two, from: 108, to: 116, kind: 'coming', marks: CLIP },
      { scene: one, from: 116, to: 124, kind: 'coming', marks: CLIP },
    ]);
    expect(lane.every((span) => span.to !== undefined)).toBe(true);
    expect(lanes.ticks.filter((tick) => tick.beat >= 100).slice(0, 5)).toEqual([
      { beat: 100, bar: 1 },
      { beat: 104, bar: 2 },
      { beat: 108, bar: 3 },
      { beat: 112, bar: 4 },
      { beat: 116, bar: 1 },
    ]);
  });

  it('show one waiting for its bar line from that line on', () => {
    const { made, surface, one } = show();
    const waits = {
      ...arrangement('hold'),
      clips: [
        {
          id: 'c1',
          surface,
          scene: one,
          start: 0,
          length: 16,
          transitions: {},
        },
      ],
    };
    const lanes = lanesNow({
      project: { ...made, arrangements: [waits] } as never,
      shown: new Map([[surface, [{ scene: null, from: 90 }]]]),
      pending: [],
      player: {
        playing: { id: 'arr', boundary: 104, from: 0, started: undefined },
        taken: new Map(),
      },
      played: undefined,
      auto: off,
      now: { beat: 102, timeMs: 0 },
      bpm: 120,
    });
    expect(lanes.spans.get(surface)).toEqual([
      { scene: one, from: 104, to: undefined, kind: 'coming', marks: CLIP },
    ]);
  });

  const waiting = (surface: string, scene: string) => ({
    ...arrangement('hold'),
    clips: [
      { id: 'c1', surface, scene, start: 0, length: 16, transitions: {} },
    ],
  });

  it('go on when the playing arrangement is gone from the project', () => {
    const { made, surface, one } = show();
    const lanes = lanesNow({
      project: made,
      shown: new Map([[surface, [{ scene: one, from: 90 }]]]),
      pending: [],
      player: {
        playing: { id: 'gone', boundary: 104, from: 0, started: undefined },
        taken: new Map(),
      },
      played: undefined,
      auto: off,
      now: { beat: 102, timeMs: 0 },
      bpm: 120,
    });
    expect(lanes.spans.get(surface)).toEqual([
      { scene: one, from: 90, to: undefined, kind: 'played' },
    ]);
  });

  it('keep one at its bar line until it has started and its time is read', () => {
    const { made, surface, one } = show();
    const base = {
      project: { ...made, arrangements: [waiting(surface, one)] } as never,
      shown: new Map([[surface, [{ scene: null, from: 90 }]]]),
      pending: [],
      auto: off,
      now: { beat: 102, timeMs: 0 },
      bpm: 120,
    };
    const started = { at: { beat: 104, timeMs: 0 }, from: 0 };
    const at = (lanes: ReturnType<typeof lanesNow>) =>
      lanes.spans.get(surface)!.map((span) => span.from);
    const playing = { id: 'arr', boundary: 104, from: 0 };
    expect(
      at(
        lanesNow({
          ...base,
          player: { playing: { ...playing, started }, taken: new Map() },
          played: undefined,
        }),
      ),
    ).toEqual([104]);
    expect(
      at(
        lanesNow({
          ...base,
          player: {
            playing: { ...playing, started: undefined },
            taken: new Map(),
          },
          played: 5,
        }),
      ),
    ).toEqual([104]);
  });

  it('start the ruler one bar before the left edge', () => {
    const { made } = show();
    const lanes = lanesNow({
      project: made,
      shown: new Map(),
      pending: [],
      player: stopped,
      played: undefined,
      auto: off,
      now: { beat: 100, timeMs: 0 },
      bpm: 120,
    });
    expect(lanes.ticks[0]).toEqual({ beat: 76, bar: 20 });
  });

  it('show Auto’s next turns, and none while a change waits', () => {
    const { made, surface, one, two } = show();
    const project = {
      ...made,
      launchTiming: 'bar',
      auto: { ...made.auto, order: 'in-order', unit: 'bars', count: 2 },
    } as never;
    const base = {
      project,
      shown: new Map([[surface, [{ scene: one, from: 90 }]]]),
      player: stopped,
      played: undefined,
      auto: {
        on: true,
        start: { beat: 96, timeMs: 0 },
        next: { kind: 'scene' as const, id: two, name: 'Scene 2' },
      },
      now: { beat: 101, timeMs: 0 },
      bpm: 120,
    };
    const kinds = (lanes: ReturnType<typeof lanesNow>) =>
      lanes.spans.get(surface)!.map((span) => span.kind);
    expect(kinds(lanesNow({ ...base, pending: [] }))).toContain('guess');
    const waits = {
      id: 'r1',
      surfaces: [surface],
      boundary: 104,
      timing: 'bar' as const,
      kind: 'show' as const,
      picks: [{ surface, scene: two }],
    };
    expect(kinds(lanesNow({ ...base, pending: [waits] }))).toEqual([
      'played',
      'waiting',
    ]);
  });

  it('forget a scene that left the lanes', () => {
    const { made, surface, one, two } = show();
    const lanes = lanesNow({
      project: made,
      shown: new Map([
        [
          surface,
          [
            { scene: one, from: 0 },
            { scene: two, from: 10 },
          ],
        ],
      ]),
      pending: [],
      player: stopped,
      played: undefined,
      auto: off,
      now: { beat: 400, timeMs: 0 },
      bpm: 120,
    });
    expect(lanes.spans.get(surface)).toEqual([
      { scene: two, from: 10, to: undefined, kind: 'played' },
    ]);
  });
});

describe('the ruler’s bars', () => {
  it('are the beat clock’s when no arrangement counts bars', () => {
    expect(barTicks(3, 13, undefined)).toEqual([
      { beat: 4, bar: 2 },
      { beat: 8, bar: 3 },
      { beat: 12, bar: 4 },
    ]);
  });

  it('are the playing arrangement’s, round its loop, from its start', () => {
    const playing = { origin: 6, length: 8, loops: true };
    expect(barTicks(1, 19, playing)).toEqual([
      { beat: 4, bar: 2 },
      { beat: 6, bar: 1 },
      { beat: 10, bar: 2 },
      { beat: 14, bar: 1 },
      { beat: 18, bar: 2 },
    ]);
  });

  it('include a bar line on the last beat asked', () => {
    expect(barTicks(5, 8, undefined)).toEqual([{ beat: 8, bar: 3 }]);
    expect(barTicks(5, 8, { origin: 0, length: 16, loops: false })).toEqual([
      { beat: 8, bar: 3 },
    ]);
  });

  it('of a loop far from its start: only the passes in view', () => {
    const playing = { origin: 0, length: 8, loops: true };
    expect(barTicks(20, 32, playing)).toEqual([
      { beat: 20, bar: 2 },
      { beat: 24, bar: 1 },
      { beat: 28, bar: 2 },
      { beat: 32, bar: 1 },
    ]);
  });

  it('start at the beat clock’s first bar', () => {
    expect(barTicks(-9, 5, undefined)).toEqual([
      { beat: 0, bar: 1 },
      { beat: 4, bar: 2 },
    ]);
  });

  it('go on counting past the end of one that holds', () => {
    const playing = { origin: 0, length: 8, loops: false };
    expect(barTicks(7, 13, playing)).toEqual([
      { beat: 8, bar: 3 },
      { beat: 12, bar: 4 },
    ]);
  });
});

describe('the ruler past bar 99999', () => {
  it('counts the beat clock’s bars again from 1, like the header', () => {
    const last = 99_998 * 4;
    expect(barTicks(last, last + 8, undefined)).toEqual([
      { beat: last, bar: 99_999 },
      { beat: last + 4, bar: 1 },
      { beat: last + 8, bar: 2 },
    ]);
  });
});
