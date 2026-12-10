import { describe, expect, it } from 'vitest';
import { addSurface, deleteOutput, deleteSurface } from './map-edits';
import { createNewProject } from './new-project';
import { createProjectStore } from './project-store';
import type { Corners, MappingSurface, OutputDestination } from './projection';
import {
  autoPlace,
  boundsOf,
  mapOutline,
  placeOf,
  stageBox,
  stageOutline,
  stageProblems,
  wrapTurn,
} from './stage';
import { placeSurfaces, resetPlaces, tidyPlace } from './stage-edits';
import { sequentialIds } from './test-ids';

const box = (left: number, top: number, right: number, bottom: number) =>
  [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ] as Corners;

const surface = (
  id: string,
  output: string,
  corners: Corners,
  more: Partial<MappingSurface> = {},
): MappingSurface =>
  ({
    id,
    name: id,
    outputDestinationId: output,
    corners,
    scene: null,
    opacity: 1,
    ...more,
  }) as MappingSurface;

const STAGE = {
  outputDestinations: [
    { id: 'wide', name: 'Wide', renderSize: { width: 3840, height: 1080 } },
    { id: 'plain', name: 'Plain' },
  ] as OutputDestination[],
  mappingSurfaces: [
    surface('back', 'wide', box(0, 0, 1, 1)),
    surface('screen', 'plain', box(0.2, 0.1, 0.6, 0.5)),
  ],
};
const [BACK, SCREEN] = STAGE.mappingSurfaces as [
  MappingSurface,
  MappingSurface,
];

describe('the stage', () => {
  it('starts each surface in its Map spot, outputs side by side with a gap', () => {
    expect(autoPlace(STAGE, BACK)).toEqual({
      surface: 'back',
      x: 16 / 9,
      y: 0.5,
      size: 1,
      turn: 0,
    });
    const screen = autoPlace(STAGE, SCREEN);
    expect(screen.x).toBeCloseTo(32 / 9 + 0.1 + 0.4 * (16 / 9));
    expect(screen.y).toBeCloseTo(0.3);
    expect(placeOf(STAGE, [], SCREEN)).toEqual(screen);
  });

  it('moves, sizes and turns a surface around its center, its shape kept', () => {
    const place = { surface: 'screen', x: 2, y: 1, size: 2, turn: 90 };
    expect(placeOf(STAGE, [place], SCREEN)).toBe(place);
    const outline = stageOutline(STAGE, [place], SCREEN);
    const width = 0.4 * (16 / 9);
    expect(outline[0]![0]).toBeCloseTo(2 + 0.4);
    expect(outline[0]![1]).toBeCloseTo(1 - width);
    expect(outline[2]![0]).toBeCloseTo(2 - 0.4);
    expect(outline[2]![1]).toBeCloseTo(1 + width);
    const plain = stageOutline(STAGE, [], BACK);
    expect(plain[1]![0]).toBeCloseTo(32 / 9);
    expect(plain[1]![1]).toBeCloseTo(0);
  });

  it('boxes a turned surface with its shape’s box, turned with it', () => {
    const shaped = surface('tri', 'plain', box(0.1, 0.2, 0.5, 0.6), {
      shape: [
        [0.5, 0],
        [1, 1],
        [0, 1],
      ],
    });
    const stage = { ...STAGE, mappingSurfaces: [shaped] };
    const place = { surface: 'tri', x: 1, y: 1, size: 1, turn: 180 };
    const corners = stageBox(stage, [place], shaped);
    const width = 0.4 * (16 / 9);
    expect(corners[0]![0]).toBeCloseTo(1 + width / 2);
    expect(corners[0]![1]).toBeCloseTo(1.2);
    expect(corners[2]![0]).toBeCloseTo(1 - width / 2);
    expect(corners[2]![1]).toBeCloseTo(0.8);
  });

  it('draws a free shape, else its mesh, else its corners', () => {
    const shaped = surface('tri', 'plain', box(0, 0, 0.5, 0.5), {
      shape: [
        [0.5, 0],
        [1, 1],
        [0, 1],
      ],
    });
    expect(mapOutline(shaped)).toEqual([
      [0.25, 0],
      [0.5, 0.5],
      [0, 0.5],
    ]);
    expect(mapOutline(SCREEN)).toHaveLength(4);
  });

  it('fits every outline in one box', () => {
    expect(
      boundsOf([
        [
          [1, 2],
          [3, -1],
        ],
        [[-2, 5]],
      ]),
    ).toEqual({ left: -2, top: -1, width: 5, height: 6 });
    expect(boundsOf([])).toBeUndefined();
  });

  it('wraps a turn round, keeps a size within its limits', () => {
    expect(wrapTurn(190)).toBe(-170);
    expect(wrapTurn(-180)).toBe(180);
    expect(wrapTurn(540)).toBe(180);
    expect(wrapTurn(-30)).toBe(-30);
    const tidy = tidyPlace({ surface: 'a', x: 0, y: 0, size: 0.01, turn: 200 });
    expect(tidy).toEqual({ surface: 'a', x: 0, y: 0, size: 0.05, turn: -160 });
    expect(
      tidyPlace({ surface: 'a', x: 0, y: 0, size: 30, turn: 0 }).size,
    ).toBe(20);
  });

  it('names places of a surface gone or placed twice', () => {
    const place = { surface: 'back', x: 0, y: 0, size: 1, turn: 0 };
    expect(stageProblems([place], STAGE.mappingSurfaces)).toEqual([]);
    expect(
      stageProblems([place, { ...place, surface: 'gone' }, place], [BACK]),
    ).toEqual([
      'A stage place names a surface that does not exist.',
      'A surface has two places on the stage.',
    ]);
  });
});

describe('placing surfaces on the stage', () => {
  function setup() {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const project = () => store.getState().project;
    const output = project().projectionArrangement.outputDestinations[0]!.id;
    store.commit(
      addSurface(output, '00000000-0000-4000-8000-0000000000b1' as never),
    );
    const [one, two] = project().projectionArrangement.mappingSurfaces.map(
      (entry) => entry.id as string,
    ) as [string, string];
    return { store, project, output, one, two };
  }

  it('places several in one step, replaces a place, and sends one back', () => {
    const { store, project, one, two } = setup();
    const steps = store.getState().undoStack.length;
    store.commit(
      placeSurfaces([
        { surface: one, x: 1, y: 2, size: 1, turn: 0 },
        { surface: two, x: 3, y: 4, size: 1, turn: 0 },
      ]),
    );
    expect(store.getState().undoStack).toHaveLength(steps + 1);
    store.commit(
      placeSurfaces([{ surface: one, x: 5, y: 2, size: 1, turn: 0 }]),
    );
    expect(project().stagePlaces.map((place) => place.x)).toEqual([5, 3]);
    store.commit(resetPlaces([one]));
    expect(project().stagePlaces.map((place) => place.surface)).toEqual([two]);
  });

  it('drops a deleted surface’s place, and its output’s', () => {
    const { store, project, output, one, two } = setup();
    store.commit(
      placeSurfaces([
        { surface: one, x: 1, y: 2, size: 1, turn: 0 },
        { surface: two, x: 3, y: 4, size: 1, turn: 0 },
      ]),
    );
    store.commit(deleteSurface(two as never));
    expect(project().stagePlaces.map((place) => place.surface)).toEqual([one]);
    store.commit(deleteOutput(output));
    expect(project().stagePlaces).toEqual([]);
  });

  it('refuses a place for a surface that does not exist', () => {
    const { store } = setup();
    expect(
      store.commit(
        placeSurfaces([
          {
            surface: '00000000-0000-4000-8000-0000000000ff',
            x: 0,
            y: 0,
            size: 1,
            turn: 0,
          },
        ]),
      ).ok,
    ).toBe(false);
  });
});
