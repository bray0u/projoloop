import { describe, expect, it } from 'vitest';
import {
  addSurface,
  deleteSurface,
  setSurfaceScene,
} from '../../domain/map-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import {
  addScene,
  deleteScene,
  renameScene,
  setLaunchTiming,
  setTransition,
  setTransitionClock,
} from '../../domain/scene-edits';
import {
  addArrangement,
  dropClips,
  setArrangementUnit,
} from '../../domain/arrangement-edits';
import type { PresetValue, ShowPreset } from '../../domain/show';
import { sequentialIds } from '../../domain/test-ids';
import {
  camerasKept,
  createRunRuntime,
  type ManualValues,
} from './run-runtime';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup(
  options: {
    manual?: ManualValues;
    fading?: (progress: Record<string, number>) => void;
  } = {},
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  const output =
    store.getState().project.projectionArrangement.outputDestinations[0]!.id;
  store.commit(addSurface(output, id(0x92)));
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
    manual: options.manual,
    fading: options.fading,
    now: () => clock.ms,
  });
  const project = () => store.getState().project;
  const at = (beat: number, ms = clock.ms + 16) => {
    clock.beat = beat;
    clock.ms = ms;
    for (const tick of [...ticks]) tick();
  };
  return {
    store,
    run,
    project,
    at,
    ticks,
    one: project().scenes[0]!.id as string,
    two: id(0xa0) as string,
    surface1: project().projectionArrangement.mappingSurfaces[0]!.id as string,
    surface2: id(0x92) as string,
    output: output as string,
  };
}

const shown = (run: ReturnType<typeof setup>['run']) => [
  ...run.getState().picks.values(),
];

describe('the Run runtime', () => {
  it('opens Off Air, Editing Enabled, Basic Diagnostics, with the Starting scenes', () => {
    const { run, one } = setup();
    expect(run.getState()).toMatchObject({
      onAir: false,
      blackout: false,
      editing: 'enabled',
      diagnostics: 'basic',
      pending: [],
    });
    expect(shown(run)).toEqual([one, null]);
  });

  it('changes a surface’s scene Immediate at once, and says so', () => {
    const { run, one, two, surface2 } = setup();
    const pick = { surface: surface2, scene: two };
    expect(run.show([pick], 'immediate')).toEqual({
      ok: true,
      request: undefined,
    });
    expect(shown(run)).toEqual([one, two]);
    expect(run.getState().announcement?.words).toEqual({
      kind: 'shown',
      picks: [pick],
    });
  });

  it('shows the same scene on two surfaces', () => {
    const { run, one, surface2 } = setup();
    run.show([{ surface: surface2, scene: one }], 'immediate');
    expect(shown(run)).toEqual([one, one]);
  });

  it('waits for the next bar by default, and then changes', () => {
    const { run, one, two, surface1, at } = setup();
    at(1.5);
    const result = run.show([{ surface: surface1, scene: two }]);
    expect(result.ok && result.request?.boundary).toBe(4);
    expect(run.getState().pending).toHaveLength(1);
    at(3.9);
    expect(shown(run)).toEqual([one, null]);
    at(4);
    expect(shown(run)).toEqual([two, null]);
    expect(run.getState().pending).toEqual([]);
  });

  it('counts each change asked, and where it lands, the clock below 0 too', () => {
    const { run, two, one, surface1, at } = setup();
    expect(run.getState().asked).toEqual({
      count: 0,
      lands: 0,
      surfaces: [],
      by: 'you',
    });
    at(-1.5);
    run.show([{ surface: surface1, scene: two }]);
    expect(run.getState().asked.count).toBe(1);
    expect(run.getState().asked.lands).toBeCloseTo(0);
    run.show([{ surface: surface1, scene: one }], 'immediate');
    expect(run.getState().asked).toEqual({
      count: 2,
      lands: -1.5,
      surfaces: [surface1],
      by: 'you',
    });
  });

  it('says a change that replaces nothing is scheduled', () => {
    const { run, two, surface1 } = setup();
    run.show([{ surface: surface1, scene: two }]);
    expect(run.getState().announcement?.words.kind).toBe('scheduled');
  });

  it('changes no state on a frame where nothing is due', () => {
    const { run, two, surface1, at } = setup();
    run.show([{ surface: surface1, scene: two }]);
    let changes = 0;
    const stop = run.subscribe(() => {
      changes += 1;
    });
    at(0.5);
    stop();
    expect(changes).toBe(0);
  });

  it('cancels only the request named', () => {
    const { run, two, surface1, surface2, at } = setup();
    run.show([{ surface: surface1, scene: two }]);
    const second = run.show([{ surface: surface2, scene: two }]);
    if (!second.ok || !second.request) throw new Error('not scheduled');
    run.cancel(second.request.id);
    at(4);
    expect(shown(run)).toEqual([two, null]);
  });

  it('follows the project launch timing', () => {
    const { store, run, two, surface1, at } = setup();
    store.commit(setLaunchTiming('beat'));
    at(0.2);
    run.show([{ surface: surface1, scene: two }]);
    at(1);
    expect(shown(run)[0]).toBe(two);
  });

  it('a canceled change never happens', () => {
    const { run, one, two, surface1, at } = setup();
    const result = run.show([{ surface: surface1, scene: two }]);
    if (!result.ok || !result.request) throw new Error('not scheduled');
    run.cancel(result.request.id);
    at(8);
    expect(shown(run)).toEqual([one, null]);
    expect(run.getState().announcement?.words.kind).toBe('canceled');
  });

  it('stops ticking once nothing waits, a cancel included', () => {
    const { run, two, surface1, at, ticks } = setup();
    const result = run.show([{ surface: surface1, scene: two }]);
    if (!result.ok || !result.request) throw new Error('not scheduled');
    expect(ticks).toHaveLength(1);
    run.cancel(result.request.id);
    at(0.5);
    expect(ticks).toHaveLength(0);
  });

  it('a change shown at once says how many waiting ones it replaced', () => {
    const { run, two, surface1 } = setup();
    run.show([{ surface: surface1, scene: two }]);
    run.show([{ surface: surface1, scene: null }], 'immediate');
    expect(run.getState().pending).toHaveLength(0);
    expect(run.getState().announcement?.words).toEqual({
      kind: 'shown',
      picks: [{ surface: surface1, scene: null }],
      superseded: 1,
    });
  });

  it('a waiting request keeps the timing it was made with', () => {
    const { run, two, surface1 } = setup();
    const result = run.show([{ surface: surface1, scene: two }], 'beat');
    expect(result.ok && result.request?.timing).toBe('beat');
  });

  it('a newer change on a surface replaces the waiting one there, and only there', () => {
    const { run, one, two, surface1, surface2, at } = setup();
    run.show([{ surface: surface1, scene: two }]);
    run.show([{ surface: surface2, scene: two }]);
    expect(run.getState().pending).toHaveLength(2);
    run.show([{ surface: surface1, scene: null }]);
    expect(run.getState().pending).toHaveLength(2);
    expect(run.getState().announcement?.words).toEqual({
      kind: 'superseded',
      count: 1,
    });
    at(4);
    expect(shown(run)).toEqual([null, two]);
    expect(one).not.toBe(two);
  });

  it('a newer change on one surface of a waiting group replaces the whole group', () => {
    const { run, one, two, surface1, surface2, at } = setup();
    run.show([
      { surface: surface1, scene: two },
      { surface: surface2, scene: two },
    ]);
    run.show([{ surface: surface2, scene: one }]);
    expect(run.getState().pending).toHaveLength(1);
    at(4);
    expect(shown(run)).toEqual([one, one]);
  });

  it('refuses a change naming a surface or scene that is gone, or nothing', () => {
    const { run, two, surface1 } = setup();
    const missing = { ok: false, reason: 'missing' };
    expect(run.show([{ surface: id(0xf0), scene: two }])).toEqual(missing);
    expect(run.show([{ surface: surface1, scene: id(0xf1) }])).toEqual(missing);
    expect(run.show([])).toEqual(missing);
  });

  it('a waiting change skips what is gone by its boundary', () => {
    const { store, run, two, surface1, surface2, at } = setup();
    run.show([
      { surface: surface1, scene: two },
      { surface: surface2, scene: two },
    ]);
    store.commit(deleteSurface(surface2 as never));
    at(4);
    expect([...run.getState().picks]).toEqual([[surface1, two]]);
  });

  it('keeps the picks in step with the project', () => {
    const { store, run, one, two, surface1, surface2 } = setup();
    run.show([{ surface: surface1, scene: two }], 'immediate');
    const asked = run.getState().asked;
    store.commit(renameScene(two as never, 'Drop'));
    expect(shown(run)).toEqual([two, null]);
    expect(run.getState().asked).toBe(asked);
    store.commit(setSurfaceScene(surface2 as never, one));
    expect(shown(run)).toEqual([two, one]);
    store.commit(deleteScene(two as never));
    expect(shown(run)).toEqual([null, one]);
  });
});

describe('show presets in the Run runtime', () => {
  const preset = (
    output: string,
    surfaces: ShowPreset['surfaces'],
    values: PresetValue[] = [],
  ): ShowPreset => ({
    id: id(0xe0),
    name: 'Intro',
    destinations: [output],
    surfaces,
    values,
  });

  it('captures the outputs’ surfaces and the shown scenes’ manual values', () => {
    const values: PresetValue[] = [
      { target: { kind: 'visibility', layer: id(0x1) }, value: 0 },
    ];
    const seen: string[][] = [];
    const { run, output, one, surface1, surface2 } = setup({
      manual: {
        capture: (_project, scenes) => {
          seen.push([...scenes]);
          return values;
        },
        restore: () => undefined,
      },
    });
    run.show([{ surface: surface2, scene: one }], 'immediate');
    expect(run.capture([output])).toEqual({
      surfaces: [
        { id: surface1, scene: one },
        { id: surface2, scene: one },
      ],
      values,
    });
    expect(seen).toEqual([[one]]);
  });

  it('recalls a preset’s scenes and manual values', () => {
    const restored: [string[], PresetValue[]][] = [];
    const { store, run, output, two, surface1, surface2 } = setup({
      manual: {
        capture: () => [],
        restore: (_project, scenes, values) =>
          restored.push([[...scenes], [...values]]),
      },
    });
    const values: PresetValue[] = [
      { target: { kind: 'visibility', layer: id(0x1) }, value: 0 },
    ];
    store.commit({
      label: 'preset.add',
      change(project) {
        project.showPresets.push(
          preset(
            output,
            [
              { id: surface1, scene: null },
              { id: surface2, scene: two },
            ],
            values,
          ),
        );
      },
    });
    const result = run.recall(id(0xe0));
    expect(result.ok && result.request?.surfaces).toEqual([surface1, surface2]);
    run.recall(id(0xe0), 'immediate');
    expect(shown(run)).toEqual([null, two]);
    expect(restored).toEqual([[[two], values]]);
    expect(run.getState().lastPreset).toBe(id(0xe0));
  });

  it('refuses to recall a preset that is gone, or whose references are gone', () => {
    const { store, run } = setup();
    expect(run.recall(id(0xe0))).toEqual({ ok: false, reason: 'missing' });
    store.commit({
      label: 'preset.add',
      change(project) {
        project.showPresets.push(
          preset(id(0xf0), [{ id: id(0xf1), scene: null }]),
        );
      },
    });
    expect(run.recall(id(0xe0))).toEqual({
      ok: false,
      reason: 'invalid',
      problems: [
        { kind: 'destination', id: id(0xf0) },
        { kind: 'surface', id: id(0xf1) },
      ],
    });
  });

  it('refuses a preset with one reference gone', () => {
    const { store, run, output } = setup();
    store.commit({
      label: 'preset.add',
      change(project) {
        project.showPresets.push(
          preset(output, [{ id: id(0xf1), scene: null }]),
        );
      },
    });
    expect(run.recall(id(0xe0))).toEqual({
      ok: false,
      reason: 'invalid',
      problems: [{ kind: 'surface', id: id(0xf1) }],
    });
  });

  it('a waiting recall whose preset broke meanwhile does nothing', () => {
    const { store, run, one, output, surface1, at } = setup();
    store.commit({
      label: 'preset.add',
      change(project) {
        project.showPresets.push(
          preset(output, [{ id: surface1, scene: null }]),
        );
      },
    });
    run.recall(id(0xe0));
    store.commit(deleteSurface(surface1 as never));
    at(4);
    expect(run.getState().lastPreset).toBeUndefined();
    expect(one).toBeDefined();
  });
});

describe('cameras kept on', () => {
  it('keeps them from the preflight’s opening to the end of On Air', () => {
    const { run } = setup();
    expect(camerasKept(run.getState())).toBe(false);
    run.setArming(true);
    expect(camerasKept(run.getState())).toBe(true);
    run.setOnAir(true);
    expect(run.getState().arming).toBe(false);
    expect(camerasKept(run.getState())).toBe(true);
    run.setOnAir(false);
    expect(camerasKept(run.getState())).toBe(false);
  });

  it('lets them go when the preflight closes without arming', () => {
    const { run } = setup();
    run.setArming(true);
    run.setArming(false);
    expect(camerasKept(run.getState())).toBe(false);
  });

  it('is not arming while On Air', () => {
    const { run } = setup();
    run.setOnAir(true);
    run.setArming(true);
    expect(run.getState().arming).toBe(false);
  });
});

describe('On Air and Blackout', () => {
  it('arms, blacks out, and says each once', () => {
    const { run } = setup();
    run.setOnAir(true);
    expect(run.getState().announcement?.words).toEqual({
      kind: 'on-air',
      on: true,
    });
    run.setBlackout(true);
    run.setBlackout(true);
    expect(run.getState()).toMatchObject({ onAir: true, blackout: true });
    expect(run.getState().announcement?.count).toBe(2);
  });

  it('keeps Editing and Diagnostics as chosen', () => {
    const { run } = setup();
    run.setOnAir(true);
    run.setEditing('enabled');
    run.setDiagnostics('full');
    expect(run.getState()).toMatchObject({
      editing: 'enabled',
      diagnostics: 'full',
    });
  });

  it('opens unlocked, locks going On Air, and keeps the lock leaving', () => {
    const { run } = setup();
    expect(run.getState().editing).toBe('enabled');
    run.setOnAir(true);
    expect(run.getState().editing).toBe('locked');
    run.setOnAir(false);
    expect(run.getState().editing).toBe('locked');
    run.setEditing('enabled');
    run.setOnAir(true);
    expect(run.getState().editing).toBe('locked');
    run.setEditing('enabled');
    run.setOnAir(false);
    expect(run.getState().editing).toBe('enabled');
  });

  it('locks Off Air too: Run’s authoring and the arrangements wait', () => {
    const { run, store } = setup();
    const edit = (
      label: 'preset.add' | 'arrangement.add' | 'clip.move' | 'scene.name',
    ) => ({
      label,
      change() {
        return;
      },
    });
    run.setEditing('locked');
    expect(run.getState().editing).toBe('locked');
    expect(store.commit(edit('preset.add'))).toMatchObject({
      ok: false,
      reasons: ['Editing is locked: unlock it in Run to change this.'],
    });
    expect(store.commit(edit('arrangement.add')).ok).toBe(false);
    expect(store.commit(edit('clip.move')).ok).toBe(false);
    expect(store.commit(edit('scene.name')).ok).toBe(true);
    run.setEditing('enabled');
    expect(store.commit(edit('preset.add')).ok).toBe(true);
    expect(store.commit(edit('arrangement.add')).ok).toBe(true);
  });

  it('locking ends an arrangement’s live editing', () => {
    const { run } = setup();
    run.setOnAir(true);
    run.setEditing('enabled');
    run.setLiveArrange('a1');
    run.setEditing('locked');
    expect(run.getState().liveArrange).toBeUndefined();
    run.setLiveArrange('a1');
    expect(run.getState().liveArrange).toBeUndefined();
  });

  it('records what each surface showed, from the beat it changed', () => {
    const { run, at, two, surface1, surface2 } = setup();
    expect(run.getState().shown.get(surface2)).toEqual([
      { scene: null, from: 0 },
    ]);
    at(6);
    run.show([{ surface: surface2, scene: two }], 'immediate');
    expect(run.getState().shown.get(surface2)).toEqual([
      { scene: null, from: 0 },
      { scene: two, from: 6, marks: { start: { kind: 'cut', own: false } } },
    ]);
    expect(run.getState().shown.get(surface1)).toHaveLength(1);
    at(200);
    run.show([{ surface: surface2, scene: null }], 'immediate');
    expect(run.getState().shown.get(surface2)).toEqual([
      { scene: two, from: 6, marks: { start: { kind: 'cut', own: false } } },
      { scene: null, from: 200 },
    ]);
  });
});

describe('a Run action’s controls', () => {
  const blackout = { kind: 'blackout' } as const;

  it('open Off Air, and close again', () => {
    const { run } = setup();
    expect(run.getState().binding).toBeUndefined();
    run.showBindings(blackout);
    expect(run.getState().binding).toEqual(blackout);
    run.showBindings(undefined);
    expect(run.getState().binding).toBeUndefined();
  });

  it('close when On Air is armed, and never open On Air', () => {
    const { run } = setup();
    run.showBindings(blackout);
    run.setOnAir(true);
    expect(run.getState().binding).toBeUndefined();
    run.showBindings(blackout);
    expect(run.getState().binding).toBeUndefined();
    run.setOnAir(false);
    run.showBindings(blackout);
    expect(run.getState().binding).toEqual(blackout);
  });
});

describe('the On Air protections', () => {
  it('keeps out authoring and stops Undo at arming, until Off Air', () => {
    const { store, run, project, one } = setup();
    store.commit(renameScene(one as never, 'Intro'));
    run.setOnAir(true);
    expect(store.commit(renameScene(one as never, 'Drop')).ok).toBe(false);
    store.undo();
    expect(project().scenes[0]!.name).toBe('Intro');
    run.setOnAir(false);
    expect(store.commit(renameScene(one as never, 'Drop')).ok).toBe(true);
    store.undo();
    store.undo();
    expect(project().scenes[0]!.name).toBe('Scene 1');
  });

  it('ends the Undo stop when Run closes', () => {
    const { store, run } = setup();
    run.setOnAir(true);
    run.dispose();
    expect(store.getState().boundary).toBeUndefined();
  });

  it('lets show preset edits through with Editing Enabled', () => {
    const { store, run } = setup();
    run.setOnAir(true);
    const add = {
      label: 'preset.add' as const,
      change(project: { showPresets: unknown[] }) {
        project.showPresets.push({
          id: id(0xe0),
          name: 'Intro',
          destinations: [],
          surfaces: [],
          values: [],
        });
      },
    };
    expect(store.commit(add).ok).toBe(false);
    run.setEditing('enabled');
    expect(store.commit(add).ok).toBe(true);
  });

  it('gives LIVE EDIT only On Air, and ends it with On Air', () => {
    const { run, output } = setup();
    run.setLiveEdit(output, true);
    expect(run.getState().liveEdit).toEqual([]);
    run.setOnAir(true);
    run.setLiveEdit(output, true);
    expect(run.getState().liveEdit).toEqual([output]);
    run.setOnAir(false);
    expect(run.getState().liveEdit).toEqual([]);
  });
});

describe('transitions', () => {
  function fading() {
    const sent: Record<string, number>[] = [];
    const parts = setup({
      fading: (progress) => {
        sent.push(progress);
      },
    });
    parts.store.commit(setLaunchTiming('immediate'));
    parts.store.commit(setTransition('start', { kind: 'crossfade', beats: 2 }));
    return { ...parts, sent };
  }

  it('plays the show’s end, then its start, one after the other', () => {
    const { run, store, one, two, surface1, surface2, at } = setup();
    store.commit(setLaunchTiming('immediate'));
    store.commit(setTransition('start', { kind: 'fade', beats: 2 }));
    store.commit(setTransition('end', { kind: 'fade', beats: 1 }));
    at(3);
    run.show([{ surface: surface1, scene: two }]);
    expect(run.getState().fades.get(surface1)).toMatchObject({
      from: one,
      kind: 'dip',
      clock: 'beats',
      start: 3,
      length: 3,
      split: 1 / 3,
    });
    run.show([{ surface: surface2, scene: two }]);
    expect(run.getState().fades.get(surface2)).toMatchObject({
      from: null,
      kind: 'dip',
      length: 2,
      split: 0,
    });
  });

  it('a change asked with its own start and end plays those', () => {
    const { run, store, two, surface1 } = setup();
    store.commit(setLaunchTiming('immediate'));
    run.show([{ surface: surface1, scene: two }], undefined, {
      transitions: {
        clock: 'beats',
        start: { kind: 'crossfade', length: 4 },
        end: { kind: 'cut', length: 1 },
      },
    });
    expect(run.getState().fades.get(surface1)).toMatchObject({
      kind: 'blend',
      length: 4,
    });
  });

  it('a change comes with the show’s start mark, or with the marks it was asked with', () => {
    const { run, store, one, two, surface1, surface2 } = setup();
    store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
    run.show([{ surface: surface2, scene: two }], 'immediate');
    const shows = { start: { kind: 'fade', own: false, beats: 1 } };
    expect(run.getState().came).toEqual(new Map([[surface2, shows]]));
    expect(run.getState().shown.get(surface2)!.at(-1)).toMatchObject({
      scene: two,
      marks: shows,
    });
    const marks = {
      start: { kind: 'cut', own: true },
      end: { kind: 'fade', own: false },
    } as const;
    run.show([{ surface: surface1, scene: two }], 'immediate', { marks });
    expect(run.getState().came.get(surface1)).toBe(marks);
    expect(run.getState().came.get(surface2)).toEqual(shows);
    run.show([{ surface: surface1, scene: two }], 'immediate');
    expect(run.getState().shown.get(surface1)!.at(-1)).toMatchObject({
      scene: two,
      marks: { start: marks.start, end: undefined },
    });
    expect(one).not.toBe(two);
  });

  it('captures no manual values when nothing keeps any', () => {
    const { run, store } = setup();
    const output =
      store.getState().project.projectionArrangement.outputDestinations[0]!.id;
    expect(run.capture([output]).values).toEqual([]);
  });

  it('cuts with Cut on both sides: no fade, and no frames asked', () => {
    const { run, two, surface1, ticks } = setup();
    run.show([{ surface: surface1, scene: two }], 'immediate');
    expect(run.getState().fades.size).toBe(0);
    expect(ticks).toHaveLength(0);
  });

  it('gives each fade an ID of its own', () => {
    const { run, two, surface1, surface2 } = fading();
    run.show([{ surface: surface1, scene: two }]);
    run.show([{ surface: surface2, scene: two }]);
    const { fades } = run.getState();
    expect(fades.get(surface1)?.id).not.toBe(fades.get(surface2)?.id);
  });

  it('runs a fade with no one hearing its progress', () => {
    const { run, store, two, surface1, at } = setup();
    store.commit(setLaunchTiming('immediate'));
    store.commit(setTransition('start', { kind: 'crossfade', beats: 2 }));
    run.show([{ surface: surface1, scene: two }]);
    at(1);
    at(2);
    expect(run.getState().fades.size).toBe(0);
  });

  it('fades a surface from its scene to the one picked, from where the pick lands', () => {
    const { run, one, two, surface1, at } = fading();
    at(3);
    run.show([{ surface: surface1, scene: two }], 'bar');
    at(4);
    expect(run.getState().fades.get(surface1)).toMatchObject({
      from: one,
      kind: 'blend',
      clock: 'beats',
      start: 4,
      length: 2,
    });
  });

  it('sends each frame how far each fade is, then ends it and stops', () => {
    const { run, two, surface1, at, sent, ticks } = fading();
    run.show([{ surface: surface1, scene: two }]);
    const { id: fade } = run.getState().fades.get(surface1)!;
    at(1);
    expect(sent.at(-1)).toEqual({ [fade]: 0.5 });
    at(2);
    expect(sent.at(-1)).toEqual({});
    expect(run.getState().fades.size).toBe(0);
    expect(ticks).toHaveLength(0);
  });

  it('cuts when the beat clock stands still for half a second', () => {
    const { run, two, surface1, at } = fading();
    run.show([{ surface: surface1, scene: two }]);
    at(0.5, 100);
    at(0.5, 599);
    expect(run.getState().fades.size).toBe(1);
    at(0.5, 600);
    expect(run.getState().fades.size).toBe(0);
  });

  it('a fade in seconds runs to its end on the clock on the wall while the beat clock stands still', () => {
    const { run, store, two, surface1, surface2, at, sent, ticks } = fading();
    store.commit(setTransitionClock('seconds'));
    store.commit(setTransition('start', { kind: 'fade', seconds: 2 }));
    run.show([{ surface: surface2, scene: two }]);
    const fade = run.getState().fades.get(surface2)!;
    expect(fade).toMatchObject({
      kind: 'dip',
      clock: 'seconds',
      start: 0,
      length: 2,
    });
    at(0, 500);
    expect(sent.at(-1)).toEqual({ [fade.id]: 0.25 });
    at(0, 1000);
    expect(sent.at(-1)).toEqual({ [fade.id]: 0.5 });
    at(0, 1900);
    expect(sent.at(-1)![fade.id]).toBeCloseTo(0.95);
    expect(run.getState().fades.get(surface2)).toBe(fade);
    at(0, 2000);
    expect(sent.at(-1)).toEqual({});
    expect(run.getState().fades.size).toBe(0);
    expect(ticks).toHaveLength(0);

    store.commit(setTransitionClock('beats'));
    store.commit(setTransition('start', { kind: 'fade', beats: 8 }));
    run.show([{ surface: surface1, scene: null }]);
    run.show([{ surface: surface1, scene: two }]);
    expect(run.getState().fades.get(surface1)).toMatchObject({
      clock: 'beats',
      length: 8,
    });
    at(0, 2100);
    at(0, 2599);
    expect(run.getState().fades.size).toBe(1);
    at(0, 2600);
    expect(run.getState().fades.size).toBe(0);
  });

  it('with no tempo given, a start in seconds has no beats on the lanes', () => {
    const { run, store, two, surface2 } = fading();
    store.commit(setTransitionClock('seconds'));
    store.commit(setTransition('start', { kind: 'fade', seconds: 2 }));
    run.show([{ surface: surface2, scene: two }]);
    expect(run.getState().came.get(surface2)).toEqual({
      start: { kind: 'fade', own: false },
    });
  });

  it('a clip fades on its arrangement’s clock, whatever the show chose', () => {
    const MAIN = id(0xe1);
    const clipFade = (
      unit: 'bars' | 'seconds',
      chosen: 'beats' | 'seconds',
    ) => {
      const { run, store, two, surface1, at } = setup();
      store.commit(setLaunchTiming('immediate'));
      store.commit(
        setTransition('start', { kind: 'fade', beats: 2, seconds: 5 }),
      );
      store.commit(setTransitionClock(chosen));
      store.commit(addArrangement(MAIN));
      store.commit(
        dropClips(MAIN, { surfaces: [surface1], scene: two, start: 0 }, () =>
          id(0xc01),
        ),
      );
      if (unit === 'seconds') {
        store.commit(setArrangementUnit(MAIN, 'seconds', 120));
      }
      run.arrangements.toggle(MAIN);
      at(0, 0);
      return run.getState().fades.get(surface1);
    };
    expect(clipFade('bars', 'seconds')).toMatchObject({
      kind: 'dip',
      clock: 'beats',
      length: 2,
    });
    expect(clipFade('seconds', 'beats')).toMatchObject({
      kind: 'dip',
      clock: 'seconds',
      length: 5,
    });
  });

  it('ends the fade of a surface deleted meanwhile', () => {
    const { run, store, two, surface2, at } = fading();
    run.show([{ surface: surface2, scene: two }]);
    store.commit(deleteSurface(surface2 as never));
    at(1);
    expect(run.getState().fades.size).toBe(0);
  });
});
