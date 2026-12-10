import { describe, expect, it } from 'vitest';
import {
  addArrangement,
  copyClips,
  deleteArrangement,
  deleteClips,
  dropClips,
  duplicateArrangement,
  duplicateClips,
  moveClip,
  pasteClips,
  placeClips,
  renameArrangement,
  setArrangementEnd,
  setArrangementLength,
  setArrangementUnit,
  setClipLength,
  setClipSides,
  setClipTransition,
} from './arrangement-edits';
import {
  clipAt,
  lostClips,
  nextArrangementName,
  trackOf,
} from './arrangements';
import { addSurface, deleteOutput, deleteSurface } from './map-edits';
import { createNewProject } from './new-project';
import { createProjectStore } from './project-store';
import { addScene, deleteScene } from './scene-edits';
import { copiedClips, copyIn } from './clip-group';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const surface = project().projectionArrangement.mappingSurfaces[0]!.id;
  const scene = project().scenes[0]!.id;
  let next = 0x900;
  const newId = () => id((next += 1));
  store.commit(addArrangement(id(0xa1)));
  const arrangement = () => project().arrangements[0]!;
  const drop = (start: number, surfaces: string[] = [surface]) =>
    store.commit(dropClips(id(0xa1), { surfaces, scene, start }, newId));
  const times = () =>
    trackOf(arrangement(), surface).map((clip) => [clip.start, clip.length]);
  return { store, project, surface, scene, arrangement, drop, times, newId };
}

describe('arrangement edits', () => {
  it('adds Arrangement 1: 16 bars, counting bars, looping, empty', () => {
    const { arrangement, project } = setup();
    expect(arrangement()).toEqual({
      id: id(0xa1),
      name: 'Arrangement 1',
      unit: 'bars',
      length: 64,
      atEnd: 'loop',
      clips: [],
    });
    expect(nextArrangementName(project().arrangements)).toBe('Arrangement 2');
  });

  it('renames, duplicates with new IDs and a name of its own, and deletes', () => {
    const { store, project, drop, newId } = setup();
    drop(0);
    store.commit(renameArrangement(id(0xa1), 'Main set'));
    store.commit(duplicateArrangement(id(0xa1), id(0xa2), newId));
    const [main, copy] = project().arrangements;
    expect(copy?.name).toBe('Main set copy');
    expect(copy?.clips[0]?.id).not.toBe(main?.clips[0]?.id);
    expect(copy?.clips[0]?.start).toBe(0);
    store.commit(deleteArrangement(id(0xa1)));
    expect(project().arrangements.map((entry) => entry.id)).toEqual([id(0xa2)]);
  });

  it('drops a scene for 4 bars, cut short by the next clip or the end', () => {
    const { drop, times } = setup();
    drop(32);
    expect(times()).toEqual([[32, 16]]);
    drop(24);
    expect(times()).toEqual([
      [24, 8],
      [32, 16],
    ]);
    drop(56);
    expect(times()).toEqual([
      [24, 8],
      [32, 16],
      [56, 8],
    ]);
    drop(64);
    expect(times()).toHaveLength(3);
  });

  it('cuts the clip playing where a scene drops; dropped on its start, replaces it', () => {
    const { drop, times } = setup();
    drop(0);
    drop(8);
    expect(times()).toEqual([
      [0, 8],
      [8, 16],
    ]);
    drop(8);
    expect(times()).toEqual([
      [0, 8],
      [8, 16],
    ]);
  });

  it('keeps the arrangement after the one duplicated', () => {
    const { store, project, newId } = setup();
    store.commit(addArrangement(id(0xa3)));
    store.commit(duplicateArrangement(id(0xa1), id(0xa2), newId));
    expect(project().arrangements.map((entry) => entry.id)).toEqual([
      id(0xa1),
      id(0xa2),
      id(0xa3),
    ]);
  });

  it('ignores a drop before the start or at the end, without a problem', () => {
    const { drop, times } = setup();
    expect(drop(-1)).toEqual({ ok: true });
    expect(drop(64)).toEqual({ ok: true });
    expect(times()).toEqual([]);
  });

  it('cuts the playing clip to where the drop lands; a beat in, it stays', () => {
    const { store, drop, times, surface, arrangement } = setup();
    drop(4);
    drop(12);
    expect(times()).toEqual([
      [4, 8],
      [12, 16],
    ]);
    drop(13);
    expect(times()).toEqual([
      [4, 8],
      [12, 1],
      [13, 16],
    ]);
    store.commit(
      addScene({ scene: id(0xc1), layer: id(0xc2), source: id(0xc3) }),
    );
    store.commit(
      dropClips(
        id(0xa1),
        {
          surfaces: [surface],
          scene: id(0xc1),
          start: 12,
        },
        () => id(0xd1),
      ),
    );
    expect(clipAt(arrangement(), surface, 12)?.scene).toBe(id(0xc1));
    expect(times()).toEqual([
      [4, 8],
      [12, 1],
      [13, 16],
    ]);
  });

  it('duplicates a clip into the last beat; with no room, quietly does nothing', () => {
    const { store, arrangement, drop, times, newId } = setup();
    drop(47);
    const clip = arrangement().clips[0]!.id;
    store.commit(duplicateClips(id(0xa1), [clip], [newId()]));
    expect(times()).toEqual([
      [47, 16],
      [63, 1],
    ]);
    const last = arrangement().clips[1]!.id;
    expect(store.commit(duplicateClips(id(0xa1), [last], [newId()]))).toEqual({
      ok: true,
    });
    expect(times()).toHaveLength(2);
  });

  it('drops one clip on each surface named', () => {
    const { arrangement, drop, project } = setup();
    const surfaces = project().projectionArrangement.mappingSurfaces.map(
      (entry) => entry.id,
    );
    drop(4, surfaces);
    expect(arrangement().clips.map((clip) => clip.surface)).toEqual(surfaces);
  });

  it('moves a clip; it stops at its neighbors and the ends', () => {
    const { store, arrangement, drop, times } = setup();
    drop(0);
    drop(32);
    const second = arrangement().clips[1]!.id;
    store.commit(moveClip(id(0xa1), second, 4));
    expect(times()).toEqual([
      [0, 16],
      [16, 16],
    ]);
    store.commit(moveClip(id(0xa1), second, 60));
    expect(times()[1]).toEqual([48, 16]);
  });

  it('sets a clip’s length up to the next clip', () => {
    const { store, arrangement, drop, project } = setup();
    drop(0);
    drop(32);
    const first = arrangement().clips[0]!.id;
    store.commit(setClipLength(id(0xa1), first, 40));
    expect(project().arrangements[0]!.clips[0]).toMatchObject({ length: 32 });
  });

  it('duplicates a clip right after it, when there is room; deletes one', () => {
    const { store, arrangement, drop, times, newId } = setup();
    drop(0);
    drop(24);
    const first = arrangement().clips[0]!.id;
    store.commit(duplicateClips(id(0xa1), [first], [newId()]));
    expect(times()).toEqual([
      [0, 16],
      [16, 8],
      [24, 16],
    ]);
    store.commit(duplicateClips(id(0xa1), [first], [newId()]));
    expect(times()).toHaveLength(3);
    store.commit(deleteClips(id(0xa1), [first]));
    expect(times()).toHaveLength(2);
  });

  it('cuts what goes past a shorter end', () => {
    const { store, drop, times } = setup();
    drop(0);
    drop(24);
    store.commit(setArrangementLength(id(0xa1), 30));
    expect(times()).toEqual([
      [0, 16],
      [24, 6],
    ]);
    store.commit(setArrangementLength(id(0xa1), 20));
    expect(times()).toEqual([[0, 16]]);
  });

  it('converts its times at the tempo between bars and seconds, not between seconds and minutes', () => {
    const { store, arrangement, drop, times } = setup();
    drop(8);
    store.commit(setArrangementUnit(id(0xa1), 'seconds', 120));
    expect(arrangement()).toMatchObject({ unit: 'seconds', length: 32 });
    expect(times()).toEqual([[4, 8]]);
    store.commit(setArrangementUnit(id(0xa1), 'minutes', 120));
    expect(times()).toEqual([[4, 8]]);
    store.commit(setArrangementUnit(id(0xa1), 'bars', 120));
    expect(times()).toEqual([[8, 16]]);
    store.commit(setArrangementEnd(id(0xa1), 'hold'));
    expect(arrangement().atEnd).toBe('hold');
  });

  describe('a clip’s own sides, when the unit changes', () => {
    function sided(own: Parameters<typeof setClipSides>[1][0]['transitions']) {
      const ctx = setup();
      ctx.drop(0);
      ctx.drop(16);
      const [a] = ctx.arrangement().clips;
      ctx.store.commit(
        setClipSides(id(0xa1), [{ id: a!.id, length: 0, transitions: own }]),
      );
      const sides = () =>
        ctx.arrangement().clips.map((clip) => clip.transitions);
      return { ...ctx, sides };
    }

    it('are converted at the tempo: 4 beats at 120 BPM become 2 s, a Cut’s kept length too', () => {
      const { store, sides } = sided({
        start: { kind: 'fade', length: 4 },
        end: { kind: 'cut', length: 3 },
      });
      store.commit(setArrangementUnit(id(0xa1), 'seconds', 120));
      expect(sides()).toEqual([
        {
          start: { kind: 'fade', length: 2 },
          end: { kind: 'cut', length: 1.5 },
        },
        {},
      ]);
      store.commit(setArrangementUnit(id(0xa1), 'bars', 120));
      expect(sides()[0]).toEqual({
        start: { kind: 'fade', length: 4 },
        end: { kind: 'cut', length: 3 },
      });
    });

    it('a side that follows the show still follows it', () => {
      const { store, sides } = sided({ end: { kind: 'fade', length: 8 } });
      store.commit(setArrangementUnit(id(0xa1), 'seconds', 120));
      expect(sides()).toEqual([{ end: { kind: 'fade', length: 4 } }, {}]);
    });

    it('stay as they are between seconds and minutes', () => {
      const { store, sides } = sided({ start: { kind: 'fade', length: 4 } });
      store.commit(setArrangementUnit(id(0xa1), 'seconds', 120));
      store.commit(setArrangementUnit(id(0xa1), 'minutes', 30));
      expect(sides()[0]).toEqual({ start: { kind: 'fade', length: 2 } });
    });

    it('stop at 30 s and at 0.1 s going to seconds', () => {
      const long = sided({ start: { kind: 'fade', length: 16 } });
      long.store.commit(setArrangementUnit(id(0xa1), 'seconds', 20));
      expect(long.sides()[0]).toEqual({ start: { kind: 'fade', length: 30 } });
      const short = sided({ end: { kind: 'fade', length: 0.25 } });
      short.store.commit(setArrangementUnit(id(0xa1), 'seconds', 240));
      expect(short.sides()[0]).toEqual({ end: { kind: 'fade', length: 0.1 } });
    });

    it('stop at 16 beats and at a quarter beat going to bars', () => {
      const { store, sides } = sided({});
      store.commit(setArrangementUnit(id(0xa1), 'seconds', 120));
      const [a] = store.getState().project.arrangements[0]!.clips;
      store.commit(
        setClipSides(id(0xa1), [
          {
            id: a!.id,
            length: 0,
            transitions: {
              start: { kind: 'crossfade', length: 30 },
              end: { kind: 'fade', length: 0.1 },
            },
          },
        ]),
      );
      store.commit(setArrangementUnit(id(0xa1), 'bars', 120));
      expect(sides()[0]).toEqual({
        start: { kind: 'crossfade', length: 16 },
        end: { kind: 'fade', length: 0.25 },
      });
    });

    it('come back with the times in one Undo', () => {
      const { store, sides, times } = sided({
        start: { kind: 'fade', length: 4 },
      });
      store.commit(setArrangementUnit(id(0xa1), 'seconds', 120));
      store.undo();
      expect(sides()[0]).toEqual({ start: { kind: 'fade', length: 4 } });
      expect(times()).toEqual([
        [0, 16],
        [16, 16],
      ]);
    });
  });

  it('a deleted scene, surface or output takes its clips along; Undo brings them back', () => {
    const { store, project, drop, surface, scene } = setup();
    const output = project().projectionArrangement.outputDestinations[0]!.id;
    store.commit(addSurface(output, id(0xb1)));
    drop(0, [surface, id(0xb1)]);
    expect(lostClips(project(), { kind: 'scene', ids: [scene] })).toEqual({
      clips: 2,
      arrangements: 1,
    });
    store.commit(
      addScene({ scene: id(0xc1), layer: id(0xc2), source: id(0xc3) }),
    );
    store.commit(deleteScene(scene));
    expect(project().arrangements[0]!.clips).toEqual([]);
    store.undo();
    expect(project().arrangements[0]!.clips).toHaveLength(2);
    store.commit(deleteSurface(surface));
    expect(project().arrangements[0]!.clips).toHaveLength(1);
    store.commit(deleteOutput(output));
    expect(project().arrangements[0]!.clips).toEqual([]);
  });

  it('counts only the arrangements a delete takes clips from', () => {
    const { store, project, drop, scene } = setup();
    store.commit(addArrangement(id(0xa3)));
    drop(0);
    expect(lostClips(project(), { kind: 'scene', ids: [scene] })).toEqual({
      clips: 1,
      arrangements: 1,
    });
  });

  it('moves a clip between its neighbors; its length reaches the next clip', () => {
    const { store, arrangement, drop, times } = setup();
    drop(0);
    drop(16);
    drop(48);
    const last = trackOf(arrangement(), arrangement().clips[0]!.surface)[2]!;
    store.commit(moveClip(id(0xa1), last.id, 20));
    expect(times()[2]).toEqual([32, 16]);
    store.commit(setClipLength(id(0xa1), last.id, 40));
    expect(times()[2]).toEqual([32, 32]);
  });

  it('finds the clip playing at a time; a gap has none', () => {
    const { arrangement, drop, surface } = setup();
    drop(8);
    expect(clipAt(arrangement(), surface, 7.9)).toBeUndefined();
    expect(clipAt(arrangement(), surface, 8)?.start).toBe(8);
    expect(clipAt(arrangement(), surface, 24)).toBeUndefined();
  });

  it('is refused when two clips would overlap on a track', () => {
    const { store, drop, arrangement } = setup();
    drop(0);
    const [clip] = arrangement().clips;
    const result = store.commit({
      label: 'clip.add',
      change(project) {
        project.arrangements[0]!.clips.push({
          ...clip!,
          id: id(0xd1),
          start: 8,
        });
      },
    });
    expect(result.ok).toBe(false);
    expect(arrangement().clips).toHaveLength(1);
  });
});

describe('edits on several clips', () => {
  function two() {
    const ctx = setup();
    const { store, project } = ctx;
    const output = project().projectionArrangement.outputDestinations[0]!.id;
    store.commit(addSurface(output, id(0xb1)));
    ctx.drop(0);
    ctx.drop(32);
    ctx.drop(8, [id(0xb1)]);
    const clips = () => ctx.arrangement().clips;
    const on = (surface: string) =>
      trackOf(ctx.arrangement(), surface).map((clip) => [
        clip.start,
        clip.length,
      ]);
    return { ...ctx, other: id(0xb1) as string, clips, on };
  }

  it('places several clips in one step: tracks, starts and lengths; Undo puts them back', () => {
    const { store, clips, on, surface, other } = two();
    const [a, , c] = clips();
    store.commit(
      placeClips(id(0xa1), [
        { id: a!.id, surface: other, start: 40, length: 8 },
        { id: c!.id, surface, start: 16, length: 16 },
      ]),
    );
    expect(on(surface)).toEqual([
      [16, 16],
      [32, 16],
    ]);
    expect(on(other)).toEqual([[40, 8]]);
    store.undo();
    expect(on(surface)).toEqual([
      [0, 16],
      [32, 16],
    ]);
  });

  it('copies clips to new places, the originals kept; a resize is its own step', () => {
    const { store, clips, on, surface, newId } = two();
    const [a] = clips();
    const copy = newId();
    store.commit(
      copyClips(
        id(0xa1),
        [{ id: a!.id, surface, start: 48, length: 16 }],
        [copy],
      ),
    );
    expect(on(surface)).toEqual([
      [0, 16],
      [32, 16],
      [48, 16],
    ]);
    expect(clips().find((clip) => clip.id === copy)?.transitions).toEqual(
      a!.transitions,
    );
    store.commit(
      placeClips(
        id(0xa1),
        [{ id: a!.id, surface, start: 0, length: 4 }],
        'clip.length',
      ),
    );
    expect(store.getState().undoStack.at(-1)?.label).toBe('clip.length');
  });

  it('pastes at a time: each on its track, cutting what plays there, cut by the next', () => {
    const { store, arrangement, clips, on, surface, other, newId } = two();
    const [, b, c] = clips();
    const copy = copiedClips(arrangement(), new Set([b!.id, c!.id]))!;
    store.commit(pasteClips(id(0xa1), copy, 4, [newId(), newId()]));
    expect(on(other)).toEqual([
      [4, 4],
      [8, 16],
    ]);
    expect(on(surface)).toEqual([
      [0, 16],
      [28, 4],
      [32, 16],
    ]);
    store.undo();
    store.commit(pasteClips(id(0xa1), copy, 12, [newId(), newId()]));
    expect(on(other)).toEqual([
      [8, 4],
      [12, 16],
    ]);
    expect(on(surface)).toEqual([
      [0, 16],
      [32, 4],
      [36, 16],
    ]);
  });

  it('leaves out a pasted clip past the end or on a surface gone', () => {
    const { store, arrangement, clips, on, surface, newId } = two();
    const [a, , c] = clips();
    const copy = copiedClips(arrangement(), new Set([a!.id, c!.id]))!;
    store.commit(deleteSurface(id(0xb1)));
    store.commit(pasteClips(id(0xa1), copy, 48, [newId(), newId()]));
    expect(on(surface)).toEqual([
      [0, 16],
      [32, 16],
      [48, 16],
    ]);
    expect(arrangement().clips).toHaveLength(3);
    store.commit(pasteClips(id(0xa1), copy, 64, [newId(), newId()]));
    expect(on(surface)).toHaveLength(3);
  });

  it('duplicates a group right after itself; a copy that would start in a clip is left out', () => {
    const { store, clips, on, surface, other, newId } = two();
    const [a, , c] = clips();
    store.commit(duplicateClips(id(0xa1), [a!.id, c!.id], [newId(), newId()]));
    expect(on(surface)).toEqual([
      [0, 16],
      [24, 8],
      [32, 16],
    ]);
    expect(on(other)).toEqual([
      [8, 16],
      [32, 16],
    ]);
    const [, b] = clips();
    store.commit(duplicateClips(id(0xa1), [b!.id, c!.id], [newId(), newId()]));
    expect(on(other)).toEqual([
      [8, 16],
      [32, 16],
      [48, 16],
    ]);
  });

  it('sets one side of several clips to their own transition; none: the show’s again', () => {
    const { store, arrangement, drop } = setup();
    drop(0);
    drop(16);
    drop(32);
    const [a, b, c] = arrangement().clips;
    const fade = { kind: 'fade' as const, length: 4 };
    const done = store.commit(
      setClipTransition(id(0xa1), new Set([a!.id, b!.id]), 'end', fade),
    );
    expect(done.ok).toBe(true);
    const sides = () => arrangement().clips.map((clip) => clip.transitions);
    expect(sides()).toEqual([{ end: fade }, { end: fade }, {}]);
    expect(sides()[0]!.end).not.toBe(sides()[1]!.end);
    store.commit(
      setClipTransition(id(0xa1), new Set([a!.id]), 'start', {
        kind: 'crossfade',
        length: 2,
      }),
    );
    expect(sides()[0]).toEqual({
      start: { kind: 'crossfade', length: 2 },
      end: fade,
    });
    store.commit(
      setClipTransition(id(0xa1), new Set([a!.id]), 'end', undefined),
    );
    expect(sides()[0]).toEqual({ start: { kind: 'crossfade', length: 2 } });
    expect(sides()[2]).toEqual({});
    expect(c!.transitions).toEqual({});
    store.undo();
    expect(sides()[0]!.end).toEqual(fade);
  });

  it('sets the sides a drag planned, each clip its own, in one step', () => {
    const { store, arrangement, drop } = setup();
    drop(0);
    drop(16);
    const [a, b] = arrangement().clips;
    const steps = () => store.getState().undoStack.length;
    const before = steps();
    const plans = [
      {
        id: a!.id,
        length: 6,
        transitions: { start: { kind: 'fade' as const, length: 6 } },
      },
      {
        id: b!.id,
        length: 2,
        transitions: { start: { kind: 'cut' as const, length: 2 } },
      },
      { id: 'gone', length: 2, transitions: {} },
    ];
    expect(store.commit(setClipSides(id(0xa1), plans)).ok).toBe(true);
    expect(steps()).toBe(before + 1);
    const sides = () => arrangement().clips.map((clip) => clip.transitions);
    expect(sides()).toEqual([plans[0]!.transitions, plans[1]!.transitions]);
    expect(sides()[0]!.start).not.toBe(plans[0]!.transitions.start);
    store.undo();
    expect(sides()).toEqual([{}, {}]);
  });

  it('a pasted clip keeps its own sides, apart from the clip it came from', () => {
    const { store, arrangement, drop, newId } = setup();
    drop(0);
    const [a] = arrangement().clips;
    const fade = { kind: 'fade' as const, length: 4 };
    store.commit(setClipTransition(id(0xa1), new Set([a!.id]), 'end', fade));
    const copy = copiedClips(arrangement(), new Set([a!.id]))!;
    store.commit(pasteClips(id(0xa1), copy, 32, [newId()]));
    const pasted = arrangement().clips.find((clip) => clip.start === 32)!;
    expect(pasted.transitions).toEqual({ end: fade });
    store.commit(
      setClipTransition(id(0xa1), new Set([pasted.id]), 'end', undefined),
    );
    expect(
      arrangement().clips.find((clip) => clip.id === a!.id)!.transitions,
    ).toEqual({ end: fade });
  });

  it('a clip pasted into an arrangement counted in seconds gets its own sides in seconds', () => {
    const { store, arrangement, project, drop, newId } = setup();
    drop(0);
    const [a] = arrangement().clips;
    const fade = { kind: 'fade' as const, length: 4 };
    store.commit(setClipTransition(id(0xa1), new Set([a!.id]), 'end', fade));
    const copy = copiedClips(arrangement(), new Set([a!.id]))!;
    store.commit(addArrangement(id(0xa2)));
    store.commit(setArrangementUnit(id(0xa2), 'seconds', 120));
    store.commit(
      pasteClips(id(0xa2), copyIn(copy, 'seconds', 120), 0, [newId()]),
    );
    expect(project().arrangements[1]!.clips).toMatchObject([
      {
        start: 0,
        length: 8,
        transitions: { end: { kind: 'fade', length: 2 } },
      },
    ]);
  });

  it('deletes several clips in one step', () => {
    const { store, clips } = two();
    const [a, b] = clips();
    const steps = () => store.getState().undoStack.length;
    const before = steps();
    store.commit(deleteClips(id(0xa1), []));
    expect(steps()).toBe(before);
    store.commit(deleteClips(id(0xa1), [a!.id, b!.id]));
    expect(clips()).toHaveLength(1);
    store.undo();
    expect(clips()).toHaveLength(3);
  });
});
