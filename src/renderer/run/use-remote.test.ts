import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { addArrangement } from '../../domain/arrangement-edits';
import { createNewProject } from '../../domain/new-project';
import { createPreset, deletePreset } from '../../domain/preset-edits';
import { createProjectStore } from '../../domain/project-store';
import {
  PAD_RATE_DEFAULT,
  REMOTE_OFF,
  remoteSnapshotSchema,
  type RemotePress,
  type RemoteSnapshot,
  type RemoteStatus,
} from '../../domain/remote';
import { addScene, setLaunchTiming } from '../../domain/scene-edits';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import { addPoint } from '../../domain/timeline-edits';
import { createEngine } from '../controls/engine';
import type { RemoteStore } from '../app/remote-store';
import { createKeptStore } from '../app/kept-store';
import { createRunRuntime } from './run-runtime';
import { createRemoteRelay } from './use-remote';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const PRESET = id(0xb0) as string;
const OTHER = id(0xb1) as string;
const ARRANGEMENT = id(0xe1) as string;

const READS = 'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';

interface SetupOptions {
  on?: boolean;
  link?: boolean;
  held?: boolean;
  shader?: boolean;
  controls?: boolean;
}

function setup(options: SetupOptions = {}) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  if (options.shader) {
    store.commit({
      label: 'layer.add',
      change(draft) {
        const layer = draft.scenes[0]!.layers[0]!;
        const source = newGeneratedSource('generated.shader', layer.source.id);
        if (source.definitionId !== 'generated.shader')
          throw new Error('Kind.');
        source.parameters.code = READS;
        layer.source = source;
      },
    });
  }
  const engine = createEngine();
  const refresh = vi.fn();
  const waits: { run: () => void; ms: number; stopped: boolean }[] = [];
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  const { projectionArrangement, scenes } = store.getState().project;
  const output = projectionArrangement.outputDestinations[0]!.id;
  const surface = projectionArrangement.mappingSurfaces[0]!.id;
  const preset = (presetId: string, name: string, scene: string) =>
    createPreset({
      id: presetId as never,
      name,
      destinations: [output],
      surfaces: [{ id: surface, scene: scene }],
      values: [],
    });
  store.commit(preset(PRESET, 'Warm up', id(0xa0)));
  store.commit(preset(OTHER, 'Full on', scenes[0]!.id));
  store.commit(addArrangement(id(0xe1)));
  store.commit(setLaunchTiming('immediate'));
  const clock = { beat: 0, ms: 0 };
  const frames: (() => void)[] = [];
  const run = createRunRuntime({
    store,
    position: () => clock.beat,
    frame: (tick) => {
      frames.push(tick);
      return () => frames.splice(frames.indexOf(tick), 1);
    },
    now: () => clock.ms,
  });
  const status = createStore<RemoteStatus>(() => ({
    ...REMOTE_OFF,
    on: options.on ?? true,
  }));
  const shown: RemoteSnapshot[] = [];
  let phone: ((press: RemotePress) => void) | undefined;
  const remote: RemoteStore = {
    getState: status.getState,
    getInitialState: status.getInitialState,
    subscribe: status.subscribe,
    set: () => undefined,
    disconnectAll: () => undefined,
    padRate: createKeptStore(PAD_RATE_DEFAULT),
    link:
      options.link === false
        ? undefined
        : {
            onRemotePress: (listener) => {
              phone = listener;
              return () => (phone = undefined);
            },
            showRemote: (snapshot) => shown.push(snapshot),
          },
  };
  const ticks: (() => void)[] = [];
  const review = { held: options.held ?? false };
  const prepare: { opened: string | undefined } = { opened: undefined };
  const stop = createRemoteRelay({
    remote,
    name: 'Sample',
    store,
    run,
    held: () => review.held,
    position: () => clock.beat,
    now: () => clock.ms,
    every: (tick) => {
      ticks.push(tick);
      return () => ticks.splice(ticks.indexOf(tick), 1);
    },
    controls: options.controls === false ? undefined : { engine, refresh },
    displays: () => ({ [output]: { width: 1600, height: 900 } }),
    opened: () => prepare.opened,
    later: (run, ms) => {
      const wait = { run, ms, stopped: false };
      waits.push(wait);
      return () => {
        wait.stopped = true;
      };
    },
  });
  return {
    engine,
    refresh,
    surface,
    prepare,
    silence: () => {
      for (const wait of waits.splice(0)) if (!wait.stopped) wait.run();
    },
    store,
    run,
    shown,
    status,
    stop,
    review,
    clock,
    ticks,
    remote,
    press: (press: RemotePress) => phone?.(press),
    hears: () => phone !== undefined,
    last: () => shown.at(-1),
    tick: () => {
      for (const frame of [...frames]) frame();
      for (const tick of [...ticks]) tick();
    },
  };
}

describe('the show as the phones draw it', () => {
  it('names the project, its state and its pads, in a shape main accepts', () => {
    const { last } = setup();
    expect(last()).toEqual({
      name: 'Sample',
      onAir: false,
      blackout: false,
      held: false,
      auto: {
        id: 'auto',
        name: 'Auto',
        state: 'idle',
        note: 'Scenes in order · every 8 bars',
      },
      presets: [
        { id: PRESET, name: 'Warm up', state: 'idle', note: '' },
        { id: OTHER, name: 'Full on', state: 'idle', note: '' },
      ],
      arrangements: [
        {
          id: ARRANGEMENT,
          name: 'Arrangement 1',
          state: 'idle',
          note: '16 bars · Loop',
        },
      ],
      mice: [],
      padRate: 30,
    });
    expect(remoteSnapshotSchema.safeParse(last()).success).toBe(true);
  });

  it('sends a new pad rate to the phones at once', () => {
    const { remote, last } = setup();
    remote.padRate.save(60);
    expect(last()).toMatchObject({ padRate: 60 });
  });

  it('lights the preset in use, and On Air and Blackout', () => {
    const { run, last } = setup();
    run.recall(PRESET);
    run.setOnAir(true);
    run.setBlackout(true);
    expect(last()).toMatchObject({
      onAir: true,
      blackout: true,
      presets: [{ state: 'on' }, { state: 'idle' }],
    });
  });

  it('says when a waiting preset comes, counting down', () => {
    const { store, run, last, clock, tick, shown } = setup();
    store.commit(setLaunchTiming('bar'));
    clock.beat = 1;
    run.recall(PRESET);
    expect(last()?.presets[0]).toMatchObject({
      state: 'waiting',
      note: 'Next bar · in 3 beats',
    });
    clock.beat = 3;
    const before = shown.length;
    tick();
    expect(last()?.presets[0]?.note).toBe('Next bar · in 1 beat');
    tick();
    expect(shown).toHaveLength(before + 1);
  });

  it('grays a preset that can’t be recalled and Auto with one scene', () => {
    const { store, last, tick } = setup();
    store.commit({
      label: 'scene.delete',
      change(draft) {
        draft.scenes.splice(1, 1);
      },
    });
    tick();
    expect(last()).toMatchObject({
      auto: { state: 'off' },
      presets: [{ state: 'off' }, { state: 'idle' }],
    });
  });

  it('lights Auto while on and the arrangement while it plays, with its place', () => {
    const { run, last, clock, tick } = setup();
    run.auto.toggle();
    expect(last()?.auto.state).toBe('on');
    run.arrangements.toggle(ARRANGEMENT);
    tick();
    clock.beat = 17;
    clock.ms = 8000;
    tick();
    expect(last()?.arrangements[0]).toMatchObject({
      state: 'on',
      note: 'Bar 5 of 16',
    });
  });

  it('says when a waiting arrangement starts', () => {
    const { store, run, last, clock } = setup();
    store.commit(setLaunchTiming('bar'));
    clock.beat = 2;
    run.arrangements.toggle(ARRANGEMENT);
    expect(last()?.arrangements[0]).toMatchObject({
      state: 'waiting',
      note: 'Next bar · in 2 beats',
    });
  });

  it('follows the project within the next wording', () => {
    const { store, last, tick } = setup();
    store.commit(deletePreset(OTHER as never));
    tick();
    expect(last()?.presets).toHaveLength(1);
  });
});

describe('a phone’s press', () => {
  it('recalls a preset at the show’s timing, as a controller does', () => {
    const { store, run, press } = setup();
    press({ kind: 'recall', preset: PRESET });
    expect(run.getState().lastPreset).toBe(PRESET);
    store.commit(setLaunchTiming('bar'));
    press({ kind: 'recall', preset: OTHER });
    expect(run.getState().pending).toHaveLength(1);
    expect(run.getState().lastPreset).toBe(PRESET);
  });

  it('blacks out and releases', () => {
    const { run, press } = setup();
    press({ kind: 'blackout' });
    expect(run.getState().blackout).toBe(true);
    press({ kind: 'blackout' });
    expect(run.getState().blackout).toBe(true);
    press({ kind: 'release' });
    expect(run.getState().blackout).toBe(false);
  });

  it('releases only while the computer’s review has nothing to show', () => {
    const { run, press, last, review, tick } = setup({ held: true });
    press({ kind: 'blackout' });
    expect(last()).toMatchObject({ blackout: true, held: true });
    press({ kind: 'release' });
    expect(run.getState().blackout).toBe(true);
    review.held = false;
    tick();
    expect(last()).toMatchObject({ blackout: true, held: false });
    press({ kind: 'release' });
    expect(run.getState().blackout).toBe(false);
  });

  it('switches Auto, and plays then stops an arrangement', () => {
    const { run, press } = setup();
    press({ kind: 'auto' });
    expect(run.auto.state.getState().on).toBe(true);
    press({ kind: 'auto' });
    expect(run.auto.state.getState().on).toBe(false);
    press({ kind: 'arrangement', arrangement: ARRANGEMENT });
    expect(run.arrangements.state.getState().playing?.id).toBe(ARRANGEMENT);
    press({ kind: 'arrangement', arrangement: ARRANGEMENT });
    expect(run.arrangements.state.getState().playing).toBeUndefined();
  });

  it('does nothing for a preset or an arrangement that is gone', () => {
    const { run, press } = setup();
    press({ kind: 'recall', preset: 'gone' });
    press({ kind: 'arrangement', arrangement: 'gone' });
    expect(run.getState().lastPreset).toBeUndefined();
    expect(run.getState().asked.count).toBe(0);
    expect(run.arrangements.state.getState().playing).toBeUndefined();
  });

  it('never goes On Air and never edits the project', () => {
    const { store, run, press } = setup();
    const before = store.getState();
    press({ kind: 'recall', preset: PRESET });
    press({ kind: 'auto' });
    press({ kind: 'arrangement', arrangement: ARRANGEMENT });
    press({ kind: 'blackout' });
    press({ kind: 'release' });
    expect(run.getState().onAir).toBe(false);
    expect(store.getState().project).toBe(before.project);
    expect(store.getState().revision).toBe(before.revision);
  });

  it('works while Remote reads off: the server alone decides who is heard', () => {
    const { run, press } = setup({ on: false });
    press({ kind: 'blackout' });
    expect(run.getState().blackout).toBe(true);
  });
});

describe('the link to the phones', () => {
  it('tells main nothing while Remote is off, and words nothing', () => {
    const { shown, ticks, run } = setup({ on: false });
    run.setBlackout(true);
    expect(shown).toEqual([]);
    expect(ticks).toHaveLength(0);
  });

  it('starts when Remote goes on, and stops when it goes off', () => {
    const { shown, status, ticks, run } = setup({ on: false });
    status.setState({ on: true });
    expect(shown).toHaveLength(1);
    expect(ticks).toHaveLength(1);
    status.setState({ on: false });
    run.setBlackout(true);
    expect(shown).toHaveLength(1);
    expect(ticks).toHaveLength(0);
    status.setState({ on: true });
    expect(shown.at(-1)).toMatchObject({ blackout: true });
  });

  it('a change of phones alone starts nothing twice', () => {
    const { shown, status, ticks } = setup();
    status.setState({ phones: 2 });
    expect(shown).toHaveLength(1);
    expect(ticks).toHaveLength(1);
  });

  it('tells main only what reads differently', () => {
    const { shown, tick, run } = setup();
    tick();
    tick();
    expect(shown).toHaveLength(1);
    run.setDiagnostics('full');
    expect(shown).toHaveLength(1);
  });

  it('closed, the phones show no project and presses reach nothing', () => {
    const { shown, stop, hears, ticks, run } = setup();
    stop();
    expect(shown.at(-1)).toBeNull();
    expect(hears()).toBe(false);
    expect(ticks).toHaveLength(0);
    run.setBlackout(true);
    expect(shown.at(-1)).toBeNull();
  });

  it('without a link, does nothing', () => {
    const { stop, shown } = setup({ link: false });
    stop();
    expect(shown).toEqual([]);
  });
});

describe('a shader mouse from a phone', () => {
  const shown = (made: ReturnType<typeof setup>) => {
    const scene = made.store.getState().project.scenes[0]!;
    made.run.show([{ surface: made.surface, scene: scene.id }]);
    made.tick();
    return { scene, source: scene.layers[0]!.source.id as string };
  };
  const elsewhere = (made: ReturnType<typeof setup>) => {
    made.run.show([{ surface: made.surface, scene: id(0xa0) }]);
    made.tick();
  };
  const live = (made: ReturnType<typeof setup>) =>
    made.engine.live(made.store.getState().project);

  it('lists the shaders using the mouse in the scenes the surfaces show', () => {
    const made = setup({ shader: true });
    elsewhere(made);
    expect(made.last()!.mice).toEqual([]);
    const { scene, source } = shown(made);
    expect(made.last()!.mice).toEqual([
      {
        id: source,
        name: `${scene.name} · ${scene.layers[0]!.name}`,
        aspect: 16 / 9,
        note: '',
      },
    ]);
    expect(remoteSnapshotSchema.safeParse(made.last()).success).toBe(true);
  });

  it('lists the shader of the scene open in Prepare too, on no surface', () => {
    const made = setup({ shader: true });
    const scene = made.store.getState().project.scenes[0]!;
    elsewhere(made);
    made.prepare.opened = scene.id;
    made.tick();
    expect(made.last()!.mice.map(({ id }) => id)).toEqual([
      scene.layers[0]!.source.id,
    ]);
    made.press({
      kind: 'mouse',
      source: scene.layers[0]!.source.id,
      x: 0.5,
      y: 0.5,
      down: true,
    });
    expect(Object.keys(live(made).values)).toHaveLength(2);
    shown(made);
    expect(made.last()!.mice).toHaveLength(1);
  });

  it('lists none without a shader that uses the mouse, or without controls', () => {
    const plain = setup();
    shown(plain);
    expect(plain.last()!.mice).toEqual([]);
    const bare = setup({ shader: true, controls: false });
    const { source } = shown(bare);
    expect(bare.last()!.mice).toEqual([]);
    bare.press({ kind: 'mouse', source, x: 0.5, y: 0.5, down: true });
    expect(live(bare).values).toEqual({});
  });

  it('moves the mouse as live values, the project untouched', () => {
    const made = setup({ shader: true });
    const { source } = shown(made);
    const before = made.store.getState().project;
    made.press({ kind: 'mouse', source, x: 0.25, y: 0.75, down: true });
    expect(live(made)).toMatchObject({
      values: { [`${source}/mouseX`]: 0.25, [`${source}/mouseY`]: 0.75 },
      switches: { [`${source}/mouseDown`]: true },
    });
    expect(made.refresh).toHaveBeenCalled();
    expect(made.store.getState().project).toBe(before);
  });

  it('hears nothing for a shader the phones are not shown', () => {
    const made = setup({ shader: true });
    const source = made.store.getState().project.scenes[0]!.layers[0]!.source
      .id as string;
    elsewhere(made);
    made.press({ kind: 'mouse', source, x: 0.25, y: 0.75, down: true });
    made.press({ kind: 'mouse', source: 'gone', x: 0.25, y: 0.75, down: true });
    expect(live(made).values).toEqual({});
  });

  it('lifts a finger when its scene leaves the surfaces', () => {
    const made = setup({ shader: true });
    const { source } = shown(made);
    made.press({ kind: 'mouse', source, x: 0.25, y: 0.75, down: true });
    expect(live(made).switches[`${source}/mouseDown`]).toBe(true);
    elsewhere(made);
    expect(live(made).switches[`${source}/mouseDown`]).toBe(false);
  });

  it('lifts a finger gone silent, and all when Remote goes off or the project closes', () => {
    const made = setup({ shader: true });
    const { source } = shown(made);
    const down = () => live(made).switches[`${source}/mouseDown`];
    const hold = () => {
      made.press({ kind: 'mouse', source, x: 0.25, y: 0.75, down: true });
    };
    hold();
    made.silence();
    expect(down()).toBe(false);
    hold();
    made.status.setState({ on: false });
    expect(down()).toBe(false);
    made.status.setState({ on: true });
    hold();
    made.stop();
    expect(down()).toBe(false);
  });

  it('says which mouse settings the Timeline moves', () => {
    const made = setup({ shader: true });
    const { scene, source } = shown(made);
    made.store.commit(
      addPoint(
        scene.id,
        { owner: source, key: 'mouseX' },
        { id: id(0xf0), beat: 0, value: 0.5 },
      ),
    );
    made.tick();
    expect(made.last()!.mice[0]!.note).toBe('Timeline moves Mouse X');
  });
});
