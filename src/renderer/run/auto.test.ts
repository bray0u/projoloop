import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { addArrangement, dropClips } from '../../domain/arrangement-edits';
import { addSurface } from '../../domain/map-edits';
import { addScene, setLaunchTiming } from '../../domain/scene-edits';
import {
  setAuto,
  setAutoIncluded,
  setAutoKind,
} from '../../domain/preset-edits';
import type { Project } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import {
  autoItems,
  autoLeft,
  createAuto,
  eachPicks,
  currentItem,
  nextItem,
  turnPicks,
  type AutoItem,
} from './auto';
import { createRunRuntime } from './run-runtime';

const item = (id: string): AutoItem => ({ kind: 'scene', id, name: id });
const three = [item('a'), item('b'), item('c')];

function alternatingRolls(): () => number {
  let roll = 0;
  return () => (roll++ % 2) * 0.99;
}

describe('the next turn', () => {
  it('goes in order and round to the first', () => {
    expect(nextItem(three, 'a', 'in-order', Math.random)?.id).toBe('b');
    expect(nextItem(three, 'c', 'in-order', Math.random)?.id).toBe('a');
    expect(nextItem(three, 'x', 'in-order', Math.random)?.id).toBe('a');
  });

  it('never picks the same twice in a row at random', () => {
    expect(nextItem(three, 'a', 'random', () => 0)?.id).toBe('b');
    expect(nextItem(three, 'a', 'random', () => 0.99)?.id).toBe('c');
  });

  it('has none with fewer than two', () => {
    expect(nextItem([item('a')], 'a', 'in-order', Math.random)).toBeUndefined();
  });
});

describe('the count', () => {
  const start = { beat: 10, timeMs: 1000 };
  const bars = { unit: 'bars', count: 8 } as const;
  it('counts bars on the beat clock: it waits while the clock waits', () => {
    expect(
      autoLeft(bars, 'immediate', start, { beat: 10, timeMs: 99_999 }),
    ).toBe(8);
    expect(autoLeft(bars, 'immediate', start, { beat: 22, timeMs: 0 })).toBe(5);
  });

  it('counts to the boundary the turn lands on', () => {
    expect(autoLeft(bars, 'bar', start, { beat: 40, timeMs: 0 })).toBe(1);
    expect(
      autoLeft(
        bars,
        'beat',
        { beat: 10.5, timeMs: 0 },
        { beat: 42, timeMs: 0 },
      ),
    ).toBe(0.25);
  });

  it('counts to a change still waiting for its boundary', () => {
    expect(
      autoLeft(bars, 'bar', { beat: 32, timeMs: 0 }, { beat: 30, timeMs: 0 }),
    ).toBe(0.5);
  });

  it('counts seconds and minutes of time', () => {
    expect(
      autoLeft({ unit: 'seconds', count: 10 }, 'bar', start, {
        beat: 0,
        timeMs: 4000,
      }),
    ).toBe(7);
    expect(
      autoLeft({ unit: 'minutes', count: 2 }, 'bar', start, {
        beat: 0,
        timeMs: 61_000,
      }),
    ).toBe(1);
  });
});

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const ARR = id(0xe1);

function threeScenes() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  for (const n of [0xa0, 0xb0]) {
    store.commit(
      addScene({ scene: id(n), layer: id(n + 1), source: id(n + 2) }),
    );
  }
  return store;
}

describe('what Auto goes through', () => {
  it('cycles the scenes by default, every 8 bars, in order', () => {
    const project = threeScenes().getState().project;
    expect(project.auto).toEqual({
      kinds: ['scenes'],
      surfaces: 'together',
      order: 'in-order',
      unit: 'bars',
      count: 8,
      leftOut: [],
    });
    expect(autoItems(project).map((entry) => entry.name)).toEqual([
      'Scene 1',
      'Scene 2',
      'Scene 3',
    ]);
  });

  it('passes over a scene left out, and every surface shows a scene turn', () => {
    const store = threeScenes();
    const second = store.getState().project.scenes[1]!.id;
    store.commit(setAutoIncluded(second, false));
    const project: Project = store.getState().project;
    expect(autoItems(project).map((entry) => entry.name)).toEqual([
      'Scene 1',
      'Scene 3',
    ]);
    const surfaces = project.projectionArrangement.mappingSurfaces;
    expect(turnPicks(project, autoItems(project)[1]!)).toEqual(
      surfaces.map((surface) => ({
        surface: surface.id,
        scene: project.scenes[2]!.id,
      })),
    );
    store.commit(setAutoIncluded(second, true));
    expect(store.getState().project.auto.leftOut).toEqual([]);
  });

  it('passes over a show preset that can’t be recalled', () => {
    const store = threeScenes();
    const project = () => store.getState().project;
    const output = project().projectionArrangement.outputDestinations[0]!.id;
    const surface = project().projectionArrangement.mappingSurfaces[0]!.id;
    store.commit({
      label: 'preset.update',
      change(draft) {
        for (const [n, destination] of [
          [1, output],
          [2, id(0xf0)],
        ] as const) {
          draft.showPresets.push({
            id: id(0xe0 + n),
            name: `Preset ${String(n)}`,
            destinations: [destination],
            surfaces: [{ id: surface, scene: draft.scenes[1]!.id }],
            values: [],
          });
        }
      },
    });
    store.commit(setAutoKind('presets', true));
    store.commit(setAutoKind('scenes', false));
    expect(autoItems(project()).map((entry) => entry.name)).toEqual([
      'Preset 1',
    ]);
  });

  it('reads what shows now: the first surface’s scene', () => {
    const project = threeScenes().getState().project;
    const surface = project.projectionArrangement.mappingSurfaces[0]!.id;
    const scene = project.scenes[2]!.id;
    expect(
      currentItem(project, {
        picks: new Map([[surface, scene]]),
        lastPreset: undefined,
      }),
    ).toBe(scene);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Auto on a running show', () => {
  function running() {
    const store = threeScenes();
    let beat = 0;
    let ticks: (() => void)[] = [];
    const frame = (tick: () => void) => {
      ticks.push(tick);
      return () => {
        ticks = ticks.filter((entry) => entry !== tick);
      };
    };
    const run = createRunRuntime({ store, position: () => beat, frame });
    store.commit(setAuto('unit', 'bars'));
    store.commit(setAuto('count', 1));
    const surface =
      store.getState().project.projectionArrangement.mappingSurfaces[0]!.id;
    const shown = () => {
      const scene = run.getState().picks.get(surface);
      return store.getState().project.scenes.find((s) => s.id === scene)?.name;
    };
    const at = (next: number) => {
      beat = next;
      for (const tick of [...ticks]) tick();
    };
    const timing = (to: 'immediate' | 'bar') => {
      store.commit({
        label: 'preset.update',
        change(draft) {
          draft.launchTiming = to;
        },
      });
    };
    return { store, run, shown, at, timing };
  }

  function clock() {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    return (ms: number) => {
      time = ms;
    };
  }

  it('changes scene every bar, in order, on the bar', () => {
    const { run, shown, at } = running();
    expect(shown()).toBe('Scene 1');
    run.auto.toggle();
    expect(run.auto.state.getState()).toMatchObject({
      on: true,
      next: { name: 'Scene 2' },
    });
    at(3);
    expect(shown()).toBe('Scene 1');
    at(4);
    at(4.01);
    expect(shown()).toBe('Scene 2');
    expect(run.auto.state.getState().next?.name).toBe('Scene 3');
    at(8.01);
    at(8.02);
    expect(shown()).toBe('Scene 3');
  });

  it('counts from the bar line of the bar it turns on in', () => {
    const { store, run, shown, at } = running();
    store.commit(setAuto('count', 2));
    at(5.5);
    run.auto.toggle();
    expect(
      autoLeft(
        store.getState().project.auto,
        'bar',
        run.auto.state.getState().start,
        { beat: 5.5, timeMs: 0 },
      ),
    ).toBe(1.625);
    expect(run.auto.state.getState().start.beat).toBe(4);
    at(11);
    at(12.01);
    expect(shown()).toBe('Scene 2');
  });

  it('changes at once on the beat it is due, with Immediate', () => {
    const { run, shown, at, timing } = running();
    timing('immediate');
    run.auto.toggle();
    at(3.99);
    expect(shown()).toBe('Scene 1');
    at(4);
    expect(shown()).toBe('Scene 2');
  });

  it('counts seconds while the beat clock stands still', () => {
    const { store, run, at } = running();
    const time = clock();
    store.commit(setAuto('unit', 'seconds'));
    run.auto.toggle();
    time(999);
    at(0);
    expect(run.getState().asked.count).toBe(0);
    time(1000);
    at(0);
    expect(run.getState().asked.count).toBe(1);
  });

  it('counts seconds from the change asked, not from where it lands', () => {
    const { store, run, at } = running();
    const time = clock();
    store.commit(setAuto('unit', 'seconds'));
    run.auto.toggle();
    time(1000);
    at(0);
    time(1500);
    at(4);
    expect(run.getState().pending).toEqual([]);
    time(2000);
    at(4);
    expect(run.getState().asked.count).toBe(2);
  });

  it('starts its count again at a manual pick, and goes on from it', () => {
    const { store, run, shown, at } = running();
    run.auto.toggle();
    at(3);
    const surface =
      store.getState().project.projectionArrangement.mappingSurfaces[0]!.id;
    run.show(
      [{ surface, scene: store.getState().project.scenes[2]!.id }],
      'immediate',
    );
    expect(shown()).toBe('Scene 3');
    at(4.5);
    expect(shown()).toBe('Scene 3');
    at(7.01);
    at(8.01);
    expect(shown()).toBe('Scene 1');
  });

  it('lands at random on the scene it names', () => {
    vi.spyOn(Math, 'random').mockImplementation(alternatingRolls());
    const { store, run, shown, at } = running();
    store.commit(setAuto('order', 'random'));
    run.auto.toggle();
    for (const beat of [3, 4.01, 7, 8.01, 11, 12.01, 15, 16.01]) {
      const named = run.auto.state.getState().next?.name;
      at(beat);
      if (beat % 4 !== 3) expect(shown()).toBe(named);
    }
  });

  it('cancels its waiting turn when turned off', () => {
    const { run, shown, at } = running();
    run.auto.toggle();
    at(0.5);
    expect(run.getState().pending).toHaveLength(1);
    run.auto.toggle();
    expect(run.getState().pending).toEqual([]);
    at(4.01);
    expect(shown()).toBe('Scene 1');
  });

  it('keeps a pick of your own waiting when turned off', () => {
    const { store, run, at } = running();
    run.auto.toggle();
    const surface =
      store.getState().project.projectionArrangement.mappingSurfaces[0]!.id;
    at(0.5);
    run.show([{ surface, scene: store.getState().project.scenes[2]!.id }]);
    run.auto.toggle();
    expect(run.getState().pending).toHaveLength(1);
  });

  it('counts again when the clock goes back', () => {
    const { run, shown, at } = running();
    run.auto.toggle();
    at(3);
    at(4.01);
    expect(shown()).toBe('Scene 2');
    at(0);
    at(3);
    at(4.01);
    expect(shown()).toBe('Scene 3');
  });

  it('goes through show presets: their scenes, as a pick, not a recall', () => {
    const { store, run, shown, at } = running();
    const project = () => store.getState().project;
    const output = project().projectionArrangement.outputDestinations[0]!.id;
    const surface = project().projectionArrangement.mappingSurfaces[0]!.id;
    const [, second, third] = project().scenes;
    store.commit({
      label: 'preset.update',
      change(draft) {
        for (const [n, scene] of [
          [1, second!.id],
          [2, third!.id],
        ] as const) {
          draft.showPresets.push({
            id: id(0xe0 + n),
            name: `Preset ${String(n)}`,
            destinations: [output],
            surfaces: [{ id: surface, scene }],
            values: [],
          });
        }
      },
    });
    store.commit(setAutoKind('presets', true));
    store.commit(setAutoKind('scenes', false));
    expect(autoItems(project()).map((item) => item.name)).toEqual([
      'Preset 1',
      'Preset 2',
    ]);
    expect(turnPicks(project(), autoItems(project())[1]!)).toEqual([
      { surface, scene: third!.id },
    ]);
    run.auto.toggle();
    at(3);
    at(4.01);
    expect(shown()).toBe('Scene 2');
    expect(run.getState().lastPreset).toBeUndefined();
  });

  it('turns off, and can’t turn on with fewer than two scenes', () => {
    const { store, run } = running();
    run.auto.toggle();
    run.auto.toggle();
    expect(run.auto.state.getState().on).toBe(false);
    const [, second, third] = store.getState().project.scenes;
    store.commit(setAutoIncluded(second!.id, false));
    store.commit(setAutoIncluded(third!.id, false));
    run.auto.toggle();
    expect(run.auto.state.getState().on).toBe(false);
  });

  it('goes off once an edit leaves fewer than two', () => {
    const { store, run } = running();
    run.auto.toggle();
    const [, second, third] = store.getState().project.scenes;
    store.commit(setAutoIncluded(second!.id, false));
    expect(run.auto.state.getState().on).toBe(true);
    store.commit(setAutoIncluded(third!.id, false));
    expect(run.auto.state.getState().on).toBe(false);
  });
});

describe('createAuto on its own', () => {
  it('asks nothing while off', () => {
    const store = threeScenes();
    const asked: unknown[] = [];
    const auto = createAuto({
      store,
      run: {
        getState: () => ({
          asked: { count: 0, lands: 0, by: 'you' },
          pending: [],
          picks: new Map(),
          lastPreset: undefined,
        }),
        subscribe: () => () => undefined,
        show: (picks) => {
          asked.push(picks);
          return { ok: true, request: undefined };
        },
        cancel: () => undefined,
        arrangements: {
          play: () => undefined,
          playing: () => undefined,
          stop: () => undefined,
        },
      },
      position: () => 1000,
      frame: () => () => undefined,
    });
    expect(auto.state.getState().on).toBe(false);
    auto.dispose();
    expect(asked).toEqual([]);
  });
});

describe('kinds Auto goes through', () => {
  it('keeps the last checked kind, in the pads’ order', () => {
    const store = threeScenes();
    store.commit(setAutoKind('arrangements', true));
    store.commit(setAutoKind('presets', true));
    expect(store.getState().project.auto.kinds).toEqual([
      'scenes',
      'presets',
      'arrangements',
    ]);
    store.commit(setAutoKind('scenes', false));
    store.commit(setAutoKind('presets', false));
    store.commit(setAutoKind('arrangements', false));
    expect(store.getState().project.auto.kinds).toEqual(['arrangements']);
  });

  it('joins scenes and arrangements, passing over one with no playable clip', () => {
    const store = threeScenes();
    store.commit(addArrangement(ARR));
    store.commit(setAutoKind('arrangements', true));
    expect(autoItems(store.getState().project).map((e) => e.kind)).toEqual([
      'scene',
      'scene',
      'scene',
    ]);
    const project = () => store.getState().project;
    store.commit(
      dropClips(
        ARR,
        {
          surfaces: [project().projectionArrangement.mappingSurfaces[0]!.id],
          scene: project().scenes[0]!.id,
          start: 0,
        },
        () => id(0xc01),
      ),
    );
    expect(autoItems(project()).map((e) => e.kind)).toEqual([
      'scene',
      'scene',
      'scene',
      'arrangement',
    ]);
  });
});

describe('a scene for each surface', () => {
  const scenes = ['a', 'b', 'c'];
  const surfaces = ['s1', 's2'];
  const pick = (picks: readonly { scene: string | null }[]) =>
    picks.map((entry) => entry.scene);

  it('gives each surface the scene after its own, none shared', () => {
    const last = new Map<string, string | null>([
      ['s1', 'a'],
      ['s2', 'a'],
    ]);
    const picks = eachPicks({
      scenes,
      surfaces,
      last,
      order: 'in-order',
      random: Math.random,
    });
    expect(pick(picks)).toEqual(['b', 'c']);
  });

  it('never repeats a surface’s own scene at random, nor shares one', () => {
    const last = new Map<string, string | null>([
      ['s1', 'a'],
      ['s2', 'b'],
    ]);
    for (const roll of [0, 0.5, 0.99]) {
      const [one, two] = pick(
        eachPicks({
          scenes,
          surfaces,
          last,
          order: 'random',
          random: () => roll,
        }),
      );
      expect(one).not.toBe('a');
      expect(two).not.toBe('b');
      expect(one).not.toBe(two);
    }
  });

  it('starts at the first scene with none shown, and wraps round', () => {
    const none = eachPicks({
      scenes,
      surfaces,
      last: new Map(),
      order: 'in-order',
      random: Math.random,
    });
    expect(pick(none)).toEqual(['a', 'b']);
    const wrap = eachPicks({
      scenes,
      surfaces: ['s1'],
      last: new Map([['s1', 'c']]),
      order: 'in-order',
      random: Math.random,
    });
    expect(pick(wrap)).toEqual(['a']);
  });

  it('picks at random by the roll, among the scenes not its own', () => {
    const last = new Map<string, string | null>([['s1', 'a']]);
    const roll = (value: number) =>
      pick(
        eachPicks({
          scenes,
          surfaces: ['s1'],
          last,
          order: 'random',
          random: () => value,
        }),
      );
    expect(roll(0)).toEqual(['b']);
    expect(roll(0.99)).toEqual(['c']);
  });

  it('keeps a surface off its own scene even when two surfaces share', () => {
    const picks = eachPicks({
      scenes: ['a', 'b'],
      surfaces: ['s1', 's2', 's3'],
      last: new Map([
        ['s1', 'a'],
        ['s2', 'b'],
        ['s3', 'a'],
      ]),
      order: 'in-order',
      random: Math.random,
    });
    expect(pick(picks)).toEqual(['b', 'a', 'b']);
  });

  it('allows a shared scene with fewer scenes than surfaces', () => {
    const picks = eachPicks({
      scenes: ['a'],
      surfaces,
      last: new Map(),
      order: 'in-order',
      random: Math.random,
    });
    expect(pick(picks)).toEqual(['a', 'a']);
  });

  it('turns every surface at once to its own scene', () => {
    const store = threeScenes();
    const output =
      store.getState().project.projectionArrangement.outputDestinations[0]!.id;
    store.commit(addSurface(output, id(0x92)));
    store.commit(setAuto('surfaces', 'each'));
    store.commit(setAuto('unit', 'bars'));
    store.commit(setAuto('count', 1));
    let beat = 0;
    let ticks: (() => void)[] = [];
    const run = createRunRuntime({
      store,
      position: () => beat,
      frame: (tick) => {
        ticks.push(tick);
        return () => {
          ticks = ticks.filter((entry) => entry !== tick);
        };
      },
    });
    run.auto.toggle();
    expect(run.auto.state.getState().nextPicks).toHaveLength(2);
    beat = 4.01;
    for (const tick of [...ticks]) tick();
    const shown = [...run.getState().picks.values()];
    expect(new Set(shown).size).toBe(2);
  });
});

describe('an arrangement turn', () => {
  it('passes over an arrangement whose clips lost their scene or surface', () => {
    const store = threeScenes();
    const project = () => store.getState().project;
    store.commit(addArrangement(ARR));
    store.commit(setAutoKind('arrangements', true));
    store.commit({
      label: 'clip.add',
      change(draft) {
        draft.arrangements[0]!.clips.push({
          id: id(0xc02),
          surface: id(0x77),
          scene: draft.scenes[0]!.id,
          start: 0,
          length: 4,
          transitions: {},
        });
      },
    });
    expect(
      autoItems(project()).filter((e) => e.kind === 'arrangement'),
    ).toEqual([]);
  });

  it('plays it with Auto on, counts again once it ends, and goes on', () => {
    const store = threeScenes();
    const project = () => store.getState().project;
    store.commit(setLaunchTiming('immediate'));
    store.commit(addArrangement(ARR));
    store.commit(
      dropClips(
        ARR,
        {
          surfaces: [project().projectionArrangement.mappingSurfaces[0]!.id],
          scene: project().scenes[2]!.id,
          start: 0,
        },
        () => id(0xc01),
      ),
    );
    store.commit(setAutoKind('arrangements', true));
    store.commit(setAuto('order', 'in-order'));
    store.commit(setAuto('unit', 'bars'));
    store.commit(setAuto('count', 1));
    let beat = 0;
    let ticks: (() => void)[] = [];
    const run = createRunRuntime({
      store,
      position: () => beat,
      frame: (tick) => {
        ticks.push(tick);
        return () => {
          ticks = ticks.filter((entry) => entry !== tick);
        };
      },
    });
    const at = (next: number) => {
      beat = next;
      for (const tick of [...ticks]) tick();
    };
    run.show(
      [
        {
          surface: project().projectionArrangement.mappingSurfaces[0]!.id,
          scene: project().scenes[2]!.id,
        },
      ],
      'immediate',
    );
    run.auto.toggle();
    expect(run.auto.state.getState().next?.kind).toBe('arrangement');
    at(4);
    expect(run.auto.state.getState().on).toBe(true);
    expect(run.arrangements.state.getState().playing?.id).toBe(ARR);
    expect(run.auto.state.getState().playing?.id).toBe(ARR);
    at(60);
    expect(run.arrangements.state.getState().playing?.id).toBe(ARR);
    at(70);
    at(71);
    expect(run.arrangements.state.getState().playing).toBeUndefined();
    expect(run.auto.state.getState().on).toBe(true);
    expect(run.auto.state.getState().playing).toBeUndefined();
  });
});
