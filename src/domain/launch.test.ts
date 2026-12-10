import { describe, expect, it } from 'vitest';
import {
  shownBar,
  boundaryOf,
  capturedSurfaces,
  destinationsOf,
  dueRequests,
  followedPicks,
  picked,
  presetPicks,
  presetProblems,
  savedPicks,
  showingDestinations,
  shownScenes,
  withRequest,
  type Request,
} from './launch';
import {
  addOutput,
  addSurface,
  deleteSurface,
  setSurfaceScene,
} from './map-edits';
import { createNewProject } from './new-project';
import type { SceneId } from './project';
import { createProjectStore } from './project-store';
import { addScene, deleteScene } from './scene-edits';
import type { ShowPreset } from './show';
import { sequentialIds } from './test-ids';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function show() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const ids = (n: number) => ({
    scene: id(n),
    layer: id(n + 1),
    source: id(n + 2),
  });
  store.commit(addScene(ids(0xa0)));
  store.commit(addOutput(id(0x90), id(0x91)));
  store.commit(addScene(ids(0xb0)));
  store.commit(setSurfaceScene(id(0x91), id(0xb0)));
  const project = () => store.getState().project;
  const output1 = project().projectionArrangement.outputDestinations[0]!.id;
  store.commit(addSurface(output1, id(0x92)));
  return {
    store,
    project,
    one: project().scenes[0]!.id as string,
    two: id(0xa0) as SceneId as string,
    three: id(0xb0) as SceneId as string,
    surface1: project().projectionArrangement.mappingSurfaces[0]!.id as string,
    surface2: id(0x91) as string,
    surface3: id(0x92) as string,
    output1: output1 as string,
    output2: id(0x90) as string,
  };
}

describe('picks', () => {
  it('start from each surface’s Starting scene', () => {
    const { project, one, three, surface1, surface2, surface3 } = show();
    expect(savedPicks(project())).toEqual(
      new Map([
        [surface1, one],
        [surface2, three],
        [surface3, null],
      ]),
    );
  });

  it('show each scene once, however many surfaces show it', () => {
    expect(
      shownScenes(
        new Map([
          ['a', 'x'],
          ['b', 'x'],
          ['c', null],
        ]),
      ),
    ).toEqual(new Set(['x']));
  });

  it('change only the surfaces picked, and skip what is gone', () => {
    const { project, one, two, three, surface1, surface2, surface3 } = show();
    const next = picked(project(), savedPicks(project()), [
      { surface: surface3, scene: two },
      { surface: surface1, scene: null },
      { surface: id(0xf0), scene: two },
      { surface: surface2, scene: id(0xf1) },
    ]);
    expect(next).toEqual(
      new Map([
        [surface1, null],
        [surface2, three],
        [surface3, two],
      ]),
    );
    expect(one).not.toBe(two);
  });

  it('name the outputs whose surfaces show a scene', () => {
    const { project, surface1, surface2, output1, output2 } = show();
    expect(showingDestinations(project(), savedPicks(project()))).toEqual([
      output1,
      output2,
    ]);
    const blank = new Map([
      [surface1, null],
      [surface2, null],
    ]);
    expect(showingDestinations(project(), blank)).toEqual([]);
    expect(destinationsOf(project(), [surface2])).toEqual([output2]);
  });
});

describe('picks following the project', () => {
  it('keep what Run picked while the Starting scene stays', () => {
    const { store, project, two, surface1, surface3 } = show();
    const before = project();
    const picks = picked(before, savedPicks(before), [
      { surface: surface1, scene: two },
    ]);
    store.commit(setSurfaceScene(surface3 as never, two));
    const after = followedPicks(before, project(), picks);
    expect(after.get(surface1)).toBe(two);
    expect(after.get(surface3)).toBe(two);
  });

  it('drop a surface that is gone, and add a new one with its Starting scene', () => {
    const { store, project, surface3, output2 } = show();
    const before = project();
    store.commit(deleteSurface(surface3 as never));
    store.commit(addSurface(output2 as never, id(0x93)));
    const after = followedPicks(before, project(), savedPicks(before));
    expect(after.has(surface3)).toBe(false);
    expect(after.get(id(0x93))).toBeNull();
  });

  it('leave a surface empty when its scene is deleted', () => {
    const { store, project, two, surface3 } = show();
    const before = project();
    const picks = picked(before, savedPicks(before), [
      { surface: surface3, scene: two },
    ]);
    store.commit(deleteScene(two as never));
    expect(followedPicks(before, project(), picks).get(surface3)).toBeNull();
  });
});

describe('show presets', () => {
  const preset = (
    destinations: string[],
    surfaces: ShowPreset['surfaces'],
  ): ShowPreset => ({
    id: id(0xe0),
    name: 'Intro',
    destinations,
    surfaces,
    values: [],
  });

  it('capture every surface on the chosen outputs with its scene', () => {
    const { project, one, surface1, surface3, output1 } = show();
    expect(
      capturedSurfaces(project(), savedPicks(project()), [output1]),
    ).toEqual([
      { id: surface1, scene: one },
      { id: surface3, scene: null },
    ]);
  });

  it('recall each surface’s scene', () => {
    const { two, surface1, surface3, output1 } = show();
    const recall = preset(
      [output1],
      [
        { id: surface1, scene: null },
        { id: surface3, scene: two },
      ],
    );
    expect(presetPicks(recall)).toEqual([
      { surface: surface1, scene: null },
      { surface: surface3, scene: two },
    ]);
  });

  it('name each reference that is gone', () => {
    const { project, one, surface1 } = show();
    expect(
      presetProblems(
        project(),
        preset(
          [id(0xf0)],
          [
            { id: surface1, scene: one },
            { id: id(0xf1), scene: null },
            { id: surface1, scene: id(0xf2) },
          ],
        ),
      ),
    ).toEqual([
      { kind: 'destination', id: id(0xf0) },
      { kind: 'surface', id: id(0xf1) },
      { kind: 'scene', id: id(0xf2) },
    ]);
  });
});

describe('launch timing', () => {
  it.each([
    ['immediate', 5.5, 5.5],
    ['beat', 5.5, 6],
    ['beat', 6, 7],
    ['bar', 5.5, 8],
    ['bar', 8, 12],
    ['bar', 0, 4],
  ] as const)('%s from beat %d waits for beat %d', (timing, position, at) => {
    expect(boundaryOf(timing, position)).toBe(at);
  });
});

describe('pending requests', () => {
  const request = (n: number, surfaces: string[]): Request => ({
    id: `r${String(n)}`,
    surfaces,
    boundary: n,
    timing: 'bar',
    kind: 'show',
    picks: surfaces.map((surface) => ({ surface, scene: null })),
  });

  it('a newer request supersedes older ones sharing a surface, and only those', () => {
    const older = request(1, ['a']);
    const elsewhere = request(2, ['b']);
    const newer = request(3, ['a']);
    const result = withRequest([older, elsewhere], newer);
    expect(result.pending).toEqual([elsewhere, newer]);
    expect(result.superseded).toEqual([older]);
  });

  it('a pick on one surface of a group supersedes the whole group', () => {
    const group = request(1, ['a', 'b']);
    const one = request(2, ['b']);
    expect(withRequest([group], one)).toEqual({
      pending: [one],
      superseded: [group],
    });
  });

  it('runs the requests whose boundary has come', () => {
    const soon = request(4, ['a']);
    const later = request(8, ['b']);
    expect(dueRequests([soon, later], 4)).toEqual({
      due: [soon],
      waiting: [later],
    });
  });
});

describe('the bar the beat clock shows', () => {
  it.each([
    [1, 1],
    [42, 42],
    [99_999, 99_999],
    [100_000, 1],
    [100_001, 2],
    [199_998, 99_999],
    [199_999, 1],
  ])('bar %d reads %d: after 99999 comes 1', (bar, shown) => {
    expect(shownBar(bar)).toBe(shown);
  });

  it.each([0, -1, -100_000])(
    'bar %d, before the first, reads as it is',
    (bar) => {
      expect(shownBar(bar)).toBe(bar);
    },
  );
});
