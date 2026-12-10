import { describe, expect, it } from 'vitest';
import {
  addArrangement,
  deleteArrangement,
  dropClips,
  setArrangementEnd,
  setArrangementLength,
  setArrangementUnit,
  setClipTransition,
} from '../../domain/arrangement-edits';
import { addSurface } from '../../domain/map-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import {
  addScene,
  setLaunchTiming,
  setTransition,
} from '../../domain/scene-edits';
import { sequentialIds } from '../../domain/test-ids';
import { createRunRuntime } from './run-runtime';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const MAIN = id(0xe1);

function setup(bpm?: number) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  const output =
    store.getState().project.projectionArrangement.outputDestinations[0]!.id;
  store.commit(addSurface(output, id(0x92)));
  const project = () => store.getState().project;
  const one = project().scenes[0]!.id as string;
  const two = id(0xa0) as string;
  const surface1 = project().projectionArrangement.mappingSurfaces[0]!.id;
  let next = 0xc00;
  const drop = (scene: string, start: number) =>
    store.commit(
      dropClips(MAIN, { surfaces: [surface1], scene, start }, () =>
        id((next += 1)),
      ),
    );
  store.commit(setLaunchTiming('immediate'));
  store.commit(addArrangement(MAIN));
  drop(two, 0);
  drop(one, 8);
  const clock = { beat: 0, ms: 0 };
  const ticks: (() => void)[] = [];
  const run = createRunRuntime({
    store,
    position: () => clock.beat,
    frame: (tick) => {
      ticks.push(tick);
      return () => {
        ticks.splice(ticks.indexOf(tick), 1);
      };
    },
    now: () => clock.ms,
    bpm: bpm === undefined ? undefined : () => bpm,
  });
  const at = (beat: number, ms = clock.ms + 16) => {
    clock.beat = beat;
    clock.ms = ms;
    for (const tick of [...ticks]) tick();
  };
  const shown = () => run.getState().picks.get(surface1);
  const fade = () => run.getState().fades.get(surface1);
  const clips = () => project().arrangements[0]!.clips;
  return {
    store,
    run,
    at,
    one,
    two,
    surface1,
    shown,
    project,
    fade,
    clips,
    drop,
  };
}

describe('playing an arrangement', () => {
  it('starts at the next bar, then each clip shows its scene, a gap shows nothing', () => {
    const { store, run, at, one, two, shown } = setup();
    store.commit(setLaunchTiming('bar'));
    at(1);
    run.arrangements.toggle(MAIN);
    expect(run.arrangements.state.getState().playing).toMatchObject({
      id: MAIN,
      boundary: 4,
    });
    expect(run.arrangements.played()).toBeUndefined();
    expect(shown()).toBe(one);
    at(4);
    expect(shown()).toBe(two);
    expect(run.arrangements.played()).toBe(0);
    at(12);
    expect(shown()).toBe(one);
    at(28);
    expect(shown()).toBeNull();
    expect(run.getState().picks.get(id(0x92))).toBeNull();
  });

  it('says how far it has played only for the one that plays', () => {
    const { run, at } = setup();
    expect(run.arrangements.played(MAIN)).toBeUndefined();
    run.arrangements.toggle(MAIN);
    at(0);
    at(6);
    expect(run.arrangements.played(MAIN)).toBe(6);
    expect(run.arrangements.played()).toBe(6);
    expect(run.arrangements.played(id(0xe9))).toBeUndefined();
  });

  it('loops: back at the first clip after its length', () => {
    const { run, at, two, shown } = setup();
    run.arrangements.toggle(MAIN);
    at(0);
    at(64 + 1);
    expect(shown()).toBe(two);
    expect(run.arrangements.state.getState().playing).toBeDefined();
    expect(run.arrangements.played()).toBe(65);
  });

  it('holds its last scenes at its end, and stops', () => {
    const { store, run, at, one, shown } = setup();
    store.commit(setArrangementEnd(MAIN, 'hold'));
    run.arrangements.toggle(MAIN);
    at(0);
    at(70);
    expect(shown()).toBe(one);
    expect(run.arrangements.state.getState().playing).toBeUndefined();
  });

  it('fades into a clip with the show’s transition, not the clip’s own', () => {
    const { store, run, at } = setup();
    store.commit(setTransition('start', { kind: 'crossfade', beats: 1 }));
    run.arrangements.toggle(MAIN);
    at(0);
    at(8);
    expect([...run.getState().fades.values()][0]).toMatchObject({
      kind: 'blend',
      clock: 'beats',
      length: 1,
    });
  });

  it('gives a surface you pick back at its next clip', () => {
    const { run, at, one, two, surface1, shown } = setup();
    run.arrangements.toggle(MAIN);
    at(0);
    at(2);
    run.show([{ surface: surface1, scene: null }], 'immediate');
    expect(run.arrangements.state.getState().taken.get(surface1)).toBe(8);
    at(4);
    expect(shown()).toBeNull();
    at(8);
    expect(shown()).toBe(one);
    expect(run.arrangements.state.getState().taken.size).toBe(0);
    expect(one).not.toBe(two);
  });

  it('starts from a place, counting seconds', () => {
    const { store, run, at, one, shown } = setup();
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    run.arrangements.toggle(MAIN, 4);
    at(0, 0);
    expect(shown()).toBe(one);
    at(0, 9000);
    expect(shown()).toBeNull();
  });

  it('switched between bars and seconds while it plays, goes on from the same place', () => {
    const { store, run, at, one, two, shown } = setup(120);
    run.arrangements.toggle(MAIN, 4);
    at(0, 0);
    at(2, 1000);
    expect(run.arrangements.played()).toBe(6);
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    at(2, 1016);
    expect(run.arrangements.played()).toBeCloseTo(3, 1);
    expect(shown()).toBe(two);
    at(2, 2100);
    expect(run.arrangements.played()).toBeCloseTo(4.1, 1);
    expect(shown()).toBe(one);
    store.undo();
    at(2.1, 2116);
    expect(run.arrangements.played()).toBeCloseTo(8.2, 1);
    at(4, 2200);
    expect(run.arrangements.played()).toBeCloseTo(10.1, 1);
  });

  it('switched while it waits for its bar, starts from the same place', () => {
    const { store, run, at, one, shown } = setup(120);
    store.commit(setLaunchTiming('bar'));
    at(1);
    run.arrangements.toggle(MAIN, 10);
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    at(2);
    expect(run.arrangements.state.getState().playing?.from).toBe(5);
    at(4, 5000);
    expect(run.arrangements.played()).toBe(5);
    expect(shown()).toBe(one);
  });

  it('switched while it plays, a surface you picked comes back at the same clip', () => {
    const { store, run, at, one, two, surface1, shown } = setup(120);
    run.arrangements.toggle(MAIN);
    at(0, 0);
    at(2, 1000);
    run.show([{ surface: surface1, scene: null }], 'immediate');
    expect(run.arrangements.state.getState().taken.get(surface1)).toBe(8);
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    at(2, 1016);
    expect(run.arrangements.state.getState().taken.get(surface1)).toBe(4);
    expect(shown()).toBeNull();
    at(2, 4100);
    expect(shown()).toBe(one);
    expect(two).not.toBe(one);
  });

  it('a press while it plays stops it, and the surfaces keep their scenes', () => {
    const { run, at, two, shown } = setup();
    run.arrangements.toggle(MAIN);
    at(0);
    run.arrangements.toggle(MAIN);
    expect(run.arrangements.state.getState().playing).toBeUndefined();
    at(12);
    expect(shown()).toBe(two);
  });

  it('never plays with Auto: one turns the other off', () => {
    const { run, at } = setup();
    run.auto.toggle();
    expect(run.auto.state.getState().on).toBe(true);
    run.arrangements.toggle(MAIN);
    expect(run.auto.state.getState().on).toBe(false);
    at(0);
    run.auto.toggle();
    expect(run.arrangements.state.getState().playing).toBeUndefined();
  });

  it('lets a pick of yours through while it waits or plays nothing', () => {
    const { store, run, at, surface1, shown } = setup();
    run.show([{ surface: surface1, scene: null }], 'immediate');
    expect(run.arrangements.state.getState().taken.size).toBe(0);
    store.commit(setLaunchTiming('bar'));
    at(1);
    run.arrangements.toggle(MAIN);
    run.show([{ surface: surface1, scene: null }], 'immediate');
    expect(shown()).toBeNull();
    expect(run.arrangements.state.getState().taken.size).toBe(0);
  });

  it('stops when the playing arrangement is deleted', () => {
    const { store, run, at } = setup();
    run.arrangements.toggle(MAIN);
    at(0);
    store.commit(deleteArrangement(MAIN));
    at(4);
    expect(run.arrangements.state.getState().playing).toBeUndefined();
  });
});

describe('a clip’s start and end while an arrangement plays', () => {
  const fadeOut = (beats: number) =>
    setTransition('end', { kind: 'fade', beats });
  const fadeOutSeconds = (seconds: number) =>
    setTransition('end', { kind: 'fade', seconds });

  it('the end Fade starts ahead, so it finishes at the clip’s end; the scene is still the clip’s', () => {
    const { store, run, at, two, one, shown, fade } = setup();
    store.commit(fadeOut(2));
    run.arrangements.toggle(MAIN);
    at(0);
    at(5.9);
    expect(fade()).toBeUndefined();
    at(6.5);
    expect(shown()).toBe(two);
    expect(fade()).toMatchObject({
      kind: 'leave',
      clock: 'beats',
      start: 6,
      length: 2,
    });
    const { id: leaving } = fade()!;
    at(7);
    expect(fade()!.id).toBe(leaving);
    at(8);
    expect(shown()).toBe(one);
    expect(fade()).toBeUndefined();
  });

  it('then the next clip’s start rises from nothing: the end is not played again', () => {
    const { store, run, at, fade } = setup();
    store.commit(fadeOut(2));
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    run.arrangements.toggle(MAIN);
    at(0);
    at(7);
    at(8);
    expect(fade()).toMatchObject({
      kind: 'dip',
      from: null,
      start: 8,
      length: 1,
      split: 0,
    });
  });

  it('a clip’s own end wins over the show’s', () => {
    const { store, run, at, fade, clips } = setup();
    const first = clips().find((clip) => clip.start === 0)!;
    store.commit(
      setClipTransition(MAIN, new Set([first.id]), 'end', {
        kind: 'fade',
        length: 4,
      }),
    );
    run.arrangements.toggle(MAIN);
    at(0);
    at(5);
    expect(fade()).toMatchObject({ kind: 'leave', start: 4, length: 4 });
  });

  it('into a start Crossfade the end is not played: the two scenes blend from the clip’s start', () => {
    const { store, run, at, two, fade, clips } = setup();
    store.commit(fadeOut(2));
    const second = clips().find((clip) => clip.start === 8)!;
    store.commit(
      setClipTransition(MAIN, new Set([second.id]), 'start', {
        kind: 'crossfade',
        length: 2,
      }),
    );
    run.arrangements.toggle(MAIN);
    at(0);
    at(7.5);
    expect(fade()).toBeUndefined();
    at(8);
    expect(fade()).toMatchObject({ kind: 'blend', from: two, length: 2 });
  });

  it('into a gap: the scene has left when the gap starts', () => {
    const { store, run, at, shown, fade } = setup();
    store.commit(fadeOut(2));
    run.arrangements.toggle(MAIN);
    at(0);
    at(23);
    expect(fade()).toMatchObject({ kind: 'leave', start: 22 });
    at(24);
    expect(shown()).toBeNull();
    expect(fade()).toBeUndefined();
    expect(run.getState().fades.size).toBe(0);
  });

  it('the same scene on the next clip rises again after its end', () => {
    const { store, run, at, one, shown, fade, drop } = setup();
    drop(one, 24);
    store.commit(fadeOut(2));
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    run.arrangements.toggle(MAIN);
    at(0);
    at(23);
    expect(fade()).toMatchObject({ kind: 'leave' });
    at(24);
    expect(shown()).toBe(one);
    expect(fade()).toMatchObject({
      kind: 'dip',
      from: null,
      start: 24,
      length: 1,
    });
    at(25);
    expect(fade()).toBeUndefined();
  });

  it('the same scene on the next clip, with no end played: it just goes on', () => {
    const { store, run, at, one, shown, fade, drop } = setup();
    drop(one, 24);
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    run.arrangements.toggle(MAIN);
    at(0);
    at(8);
    at(23.5);
    expect(fade()).toBeUndefined();
    at(24);
    expect(shown()).toBe(one);
    expect(fade()).toBeUndefined();
  });

  it('a loop of one clip: at each wrap the scene leaves, then rises again', () => {
    const { store, run, at, two, shown, fade } = setup();
    store.commit(setArrangementLength(MAIN, 8));
    store.commit(fadeOut(2));
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    run.arrangements.toggle(MAIN);
    at(0);
    at(7);
    expect(fade()).toMatchObject({ kind: 'leave', start: 6 });
    at(8);
    expect(shown()).toBe(two);
    expect(fade()).toMatchObject({ kind: 'dip', from: null, start: 8 });
    at(15);
    expect(fade()).toMatchObject({ kind: 'leave', start: 14 });
    at(16);
    expect(fade()).toMatchObject({ kind: 'dip', from: null, start: 16 });
  });

  it('holding at its end, the last scene stays: nothing plays again', () => {
    const { store, run, at, one, shown, fade, project } = setup();
    store.commit(setArrangementEnd(MAIN, 'hold'));
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    const { length } = project().arrangements[0]!;
    run.arrangements.toggle(MAIN);
    at(0);
    at(8);
    at(length);
    at(length + 2);
    expect(shown()).toBe(one);
    expect(fade()).toBeUndefined();
    at(length * 2 + 2);
    at(length * 3 + 2);
    expect(shown()).toBe(one);
    expect(fade()).toBeUndefined();
  });

  it('counting seconds with no tempo and the beat clock stopped, the end leaves on the clock on the wall', () => {
    const { store, run, at, one, two, shown, fade } = setup();
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    store.commit(fadeOutSeconds(2));
    run.arrangements.toggle(MAIN);
    at(0, 0);
    at(0, 1900);
    expect(fade()).toBeUndefined();
    at(0, 2500);
    expect(shown()).toBe(two);
    expect(fade()).toMatchObject({
      kind: 'leave',
      clock: 'seconds',
      length: 2,
    });
    expect(fade()!.start).toBeCloseTo(2);
    at(0, 3200);
    expect(fade()!.start).toBeCloseTo(2);
    at(0, 4000);
    expect(shown()).toBe(one);
    expect(fade()).toBeUndefined();
  });

  it('Stop during an end: the scene stays, whole again', () => {
    const { store, run, at, two, shown, fade } = setup();
    store.commit(fadeOut(2));
    run.arrangements.toggle(MAIN);
    at(0);
    at(7);
    expect(fade()).toMatchObject({ kind: 'leave' });
    run.arrangements.stop();
    expect(shown()).toBe(two);
    expect(fade()).toBeUndefined();
  });

  it('a pick of your own during an end takes the surface: no end comes back on it', () => {
    const { store, run, at, one, surface1, shown, fade } = setup();
    store.commit(fadeOut(2));
    run.arrangements.toggle(MAIN);
    at(0);
    at(6.5);
    run.show([{ surface: surface1, scene: one }], 'immediate');
    expect(shown()).toBe(one);
    expect(fade()).toBeUndefined();
    at(7);
    expect(fade()).toBeUndefined();
  });

  it('while the clock stands still, a scene that left stays out', () => {
    const { store, run, at, fade } = setup();
    store.commit(fadeOut(2));
    run.arrangements.toggle(MAIN);
    at(0);
    at(7, 100);
    at(7, 700);
    expect(fade()).toMatchObject({ kind: 'leave' });
  });

  it('counting seconds, the end lasts its seconds whatever the tempo', () => {
    const { store, run, at, fade } = setup(120);
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    store.commit(fadeOut(8));
    store.commit(fadeOutSeconds(2));
    run.arrangements.toggle(MAIN);
    at(0, 0);
    at(3.8, 1900);
    expect(fade()).toBeUndefined();
    at(7, 3500);
    expect(fade()).toMatchObject({
      kind: 'leave',
      clock: 'seconds',
      length: 2,
    });
    expect(fade()!.start).toBeCloseTo(2);
  });

  it('counting seconds, a clip’s own end is in seconds too', () => {
    const { store, run, at, fade, clips } = setup(90);
    store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    const first = clips().find((clip) => clip.start === 0)!;
    store.commit(
      setClipTransition(MAIN, new Set([first.id]), 'end', {
        kind: 'fade',
        length: 1.5,
      }),
    );
    run.arrangements.toggle(MAIN);
    at(0, 0);
    at(4.5, 3000);
    expect(fade()).toMatchObject({
      kind: 'leave',
      clock: 'seconds',
      length: 1.5,
    });
    expect(fade()!.start).toBeCloseTo(2.5);
  });

  it('a clip’s start is the show’s, or its own; the old scene cuts out', () => {
    const { store, run, at, fade, clips } = setup();
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    const second = clips().find((clip) => clip.start === 8)!;
    store.commit(
      setClipTransition(MAIN, new Set([second.id]), 'start', {
        kind: 'fade',
        length: 3,
      }),
    );
    run.arrangements.toggle(MAIN);
    at(0);
    expect(fade()).toMatchObject({ kind: 'dip', length: 1, split: 0 });
    at(8);
    expect(fade()).toMatchObject({ kind: 'dip', length: 3, split: 0 });
  });

  it('a scene that already shows when its clip starts just goes on, and takes the clip’s end mark', () => {
    const { store, run, at, two, surface1, fade } = setup();
    store.commit(setTransition('end', { kind: 'fade', beats: 1 }));
    run.show([{ surface: surface1, scene: two }], 'immediate');
    at(1);
    run.arrangements.toggle(MAIN);
    at(1);
    expect(fade()).toBeUndefined();
    expect(run.getState().shown.get(surface1)!.at(-1)).toEqual({
      scene: two,
      from: 0,
      marks: {
        start: { kind: 'cut', own: false },
        end: { kind: 'fade', own: false, beats: 1 },
      },
    });
  });

  it('each clip’s scene comes with the clip’s marks, for the lanes', () => {
    const { store, run, at, one, two, surface1, clips } = setup();
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    const second = clips().find((clip) => clip.start === 8)!;
    store.commit(
      setClipTransition(MAIN, new Set([second.id]), 'end', {
        kind: 'fade',
        length: 1,
      }),
    );
    run.arrangements.toggle(MAIN);
    at(0);
    const start = { kind: 'fade', own: false, beats: 1 };
    expect(run.getState().came.get(surface1)).toEqual({
      start,
      end: { kind: 'cut', own: false },
    });
    at(8);
    expect(run.getState().shown.get(surface1)!.slice(-2)).toEqual([
      {
        scene: two,
        from: 0,
        marks: { start, end: { kind: 'cut', own: false } },
      },
      {
        scene: one,
        from: 8,
        marks: { start, end: { kind: 'fade', own: true, beats: 1 } },
      },
    ]);
  });
});
