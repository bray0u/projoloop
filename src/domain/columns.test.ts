import { describe, expect, it } from 'vitest';
import {
  columnWidthsSchema,
  MAP_COLUMNS,
  RUN_COLUMNS,
  SCENE_COLUMNS,
  resizedColumns,
  shownColumns,
  type ColumnSpace,
} from './columns';

const space = (window: number): ColumnSpace => ({
  window,
  content: window,
  gap: 12,
});

const SCENE_ROOM_AT_1920 = 1920 - 2 * 12 - 480;
const MAP_ROOM_AT_1920 = 1920 - 2 * 12 - 386;

describe('the columns that hold a form', () => {
  it('are never under 480 px: the Scene Inspector and Preview, the Map Inspector, the Run side', () => {
    const scene = shownColumns({}, space(1920));
    const map = shownColumns({}, space(1920), MAP_COLUMNS);
    const run = shownColumns({}, space(1920), RUN_COLUMNS);
    expect(SCENE_COLUMNS.centerMin).toBe(480);
    expect(scene.min.preview).toBe(480);
    expect(map.min.mapInspector).toBe(480);
    expect(run.min.runSide).toBe(480);
  });
});

describe('the side columns of the Scene view', () => {
  it('show their default widths until the user resizes them', () => {
    expect(shownColumns({}, space(1920))).toMatchObject({
      folded: false,
      layers: 264,
      preview: 480,
    });
  });

  it('fold Layers only when the three columns do not fit at their minimums: under 1248 px', () => {
    expect(shownColumns({}, space(1248))).toMatchObject({ folded: false });
    expect(shownColumns({}, space(1247))).toMatchObject({
      folded: true,
      layers: 264,
      preview: 480,
    });
  });

  it('keep Layers open in a 1280 px window (720p)', () => {
    expect(shownColumns({}, space(1280))).toMatchObject({ folded: false });
  });

  it('fold by the minimums, not by the saved widths', () => {
    expect(
      shownColumns({ layers: 600, preview: 900 }, space(1248)),
    ).toMatchObject({ folded: false, layers: 264, preview: 480 });
  });

  it('fold by the window while the view has no size yet', () => {
    expect(
      shownColumns({}, { window: 1247, content: 0, gap: 12 }),
    ).toMatchObject({ folded: true });
    expect(
      shownColumns({}, { window: 1248, content: 0, gap: 12 }),
    ).toMatchObject({ folded: false });
  });

  it('show the saved widths, never under the defaults', () => {
    expect(
      shownColumns({ layers: 400, preview: 700 }, space(1920)),
    ).toMatchObject({ layers: 400, preview: 700 });
    expect(
      shownColumns({ layers: 100, preview: 100 }, space(1920)),
    ).toMatchObject({ layers: 264, preview: 480 });
  });

  it('come in whole pixels from a content width that is not, and are saved so', () => {
    const fractional = { ...space(1888.5), content: 1888.5 - 32.25 };
    const shown = shownColumns({ layers: 900, preview: 900 }, fractional);
    const { layers, preview, max } = shown;
    for (const width of [layers, preview, max.layers, max.preview]) {
      expect(Number.isInteger(width)).toBe(true);
    }
    const saved = resizedColumns({}, shown, 'layers', 300.4);
    expect(saved).toEqual({ layers: 300 });
    expect(columnWidthsSchema.parse(saved)).toEqual(saved);
  });

  it('let a column grow until the Inspector is 480 px wide', () => {
    const shown = shownColumns({}, space(1920));
    expect(shown.max).toEqual({
      layers: SCENE_ROOM_AT_1920 - 480,
      preview: SCENE_ROOM_AT_1920 - 264,
    });
    expect(shown.min).toEqual({ layers: 264, preview: 480 });
  });

  it('make the preview column give way first when the window gets too small, then Layers', () => {
    const saved = { layers: 300, preview: 1200 };
    expect(shownColumns(saved, space(1920))).toMatchObject({
      layers: 300,
      preview: SCENE_ROOM_AT_1920 - 300,
    });
    expect(shownColumns(saved, space(1300))).toMatchObject({
      layers: 300,
      preview: 1300 - 24 - 480 - 300,
    });
    expect(
      shownColumns({ layers: 500, preview: 1200 }, space(1300)),
    ).toMatchObject({ layers: 1300 - 24 - 480 - 480, preview: 480 });
  });

  it('let Layers grow into a wide preview column: the saved width stays', () => {
    const shown = shownColumns({ preview: 900 }, space(1920));
    expect(shown.max.layers).toBe(SCENE_ROOM_AT_1920 - 480);
    expect(
      shownColumns({ layers: 900, preview: 900 }, space(1920)),
    ).toMatchObject({ layers: 900, preview: SCENE_ROOM_AT_1920 - 900 });
  });

  it('keep the defaults when even they leave the Inspector under 480 px', () => {
    const shown = shownColumns({ preview: 900 }, space(800));
    expect(shown).toMatchObject({ folded: true, preview: 480 });
    expect(shown.max.preview).toBe(480);
  });

  it('give the folded panel its saved width, and only the preview column counts in the grid', () => {
    const shown = shownColumns({ layers: 360, preview: 900 }, space(1200));
    expect(shown).toMatchObject({
      folded: true,
      layers: 360,
      preview: 1200 - 12 - 480,
    });
    expect(shown.max.preview).toBe(1200 - 12 - 480);
    expect(shown.max.layers).toBe(480);
  });

  it('show the saved widths as they are while the view has no size (hidden)', () => {
    expect(
      shownColumns(
        { layers: 500, preview: 900 },
        { window: 1920, content: 0, gap: 12 },
      ),
    ).toMatchObject({ layers: 500, preview: 900 });
  });
});

describe('resizing a column', () => {
  const shown = shownColumns({}, space(1920));

  it('keeps the new width, whole pixels, inside the column limits', () => {
    expect(resizedColumns({}, shown, 'preview', 500.6)).toEqual({
      preview: 501,
    });
    expect(resizedColumns({}, shown, 'preview', 5000)).toEqual({
      preview: SCENE_ROOM_AT_1920 - 264,
    });
    expect(resizedColumns({ layers: 300 }, shown, 'layers', 10)).toEqual({});
  });

  it('keeps the stage height when a column is resized or reset', () => {
    expect(
      resizedColumns({ runStageHeight: 320 }, shown, 'preview', 500),
    ).toEqual({
      preview: 500,
      runStageHeight: 320,
    });
    expect(
      resizedColumns(
        { preview: 500, runStageHeight: 320 },
        shown,
        'preview',
        null,
      ),
    ).toEqual({ runStageHeight: 320 });
  });

  it('keeps nothing for a column back at its default width', () => {
    expect(resizedColumns({}, shown, 'preview', 480)).toEqual({});
    expect(resizedColumns({}, shown, 'layers', 264)).toEqual({});
  });

  it('forgets the width on a reset', () => {
    expect(
      resizedColumns({ layers: 300, preview: 500 }, shown, 'preview', null),
    ).toEqual({ layers: 300 });
  });
});

describe('the side columns of Map', () => {
  it('show Outputs and the Inspector at 280 and 480 px until resized', () => {
    expect(shownColumns({}, space(1920), MAP_COLUMNS)).toMatchObject({
      folded: false,
      mapOutputs: 280,
      mapInspector: 480,
    });
  });

  it('let a column grow until the canvas is 386 px wide, never under its default', () => {
    const shown = shownColumns({}, space(1920), MAP_COLUMNS);
    expect(shown.max).toEqual({
      mapOutputs: MAP_ROOM_AT_1920 - 480,
      mapInspector: MAP_ROOM_AT_1920 - 280,
    });
    expect(shown.min).toEqual({ mapOutputs: 280, mapInspector: 480 });
  });

  it('make the Inspector give way first when the window gets too small, then Outputs', () => {
    const room = 1300 - 24 - 386;
    expect(
      shownColumns(
        { mapOutputs: 400, mapInspector: 600 },
        space(1300),
        MAP_COLUMNS,
      ),
    ).toMatchObject({ mapOutputs: 400, mapInspector: room - 400 });
    expect(
      shownColumns(
        { mapOutputs: 600, mapInspector: 600 },
        space(1300),
        MAP_COLUMNS,
      ),
    ).toMatchObject({ mapOutputs: room - 480, mapInspector: 480 });
  });

  it('fit all three columns in the smallest window, 1204 px inside', () => {
    const shown = shownColumns({}, space(1204), MAP_COLUMNS);
    expect(shown).toMatchObject({ mapOutputs: 280, mapInspector: 480 });
    expect(shown.max.mapInspector).toBe(1204 - 24 - 386 - 280);
  });

  it('never fold, even in a narrow window', () => {
    expect(shownColumns({}, space(1000), MAP_COLUMNS)).toMatchObject({
      folded: false,
      mapOutputs: 280,
      mapInspector: 480,
    });
  });
});

describe('the side column of Run', () => {
  it('starts at 480 px, and may go from 480 px up to 760 px', () => {
    const shown = shownColumns({}, space(1920), RUN_COLUMNS);
    expect(shown).toMatchObject({ folded: false, runSide: 480 });
    expect(shown.min).toEqual({ runSide: 480 });
    expect(shown.max).toEqual({ runSide: 760 });
    expect(resizedColumns({}, shown, 'runSide', 900)).toEqual({
      runSide: 760,
    });
    expect(
      shownColumns({ runSide: 900 }, space(1920), RUN_COLUMNS),
    ).toMatchObject({ runSide: 760 });
    expect(
      shownColumns({ runSide: 600 }, space(1920), RUN_COLUMNS),
    ).toMatchObject({ runSide: 600 });
    expect(
      shownColumns({ runSide: 320 }, space(1920), RUN_COLUMNS),
    ).toMatchObject({ runSide: 480 });
  });

  it('keeps a width between 480 and 760 px, and forgets one back at 480', () => {
    const shown = shownColumns({}, space(1920), RUN_COLUMNS);
    expect(resizedColumns({}, shown, 'runSide', 500)).toEqual({ runSide: 500 });
    expect(resizedColumns({ runSide: 500 }, shown, 'runSide', 10)).toEqual({});
    expect(resizedColumns({ runSide: 500 }, shown, 'runSide', 480)).toEqual({});
  });

  it('gives way to the page past a 1280 px window, down to 480 px', () => {
    expect(
      shownColumns({ runSide: 2000 }, space(1281), RUN_COLUMNS),
    ).toMatchObject({ folded: false, runSide: 760, max: { runSide: 760 } });
    const neverFolds = {
      sides: RUN_COLUMNS.sides,
      centerMin: RUN_COLUMNS.centerMin,
    };
    expect(
      shownColumns({ runSide: 2000 }, space(1081), neverFolds),
    ).toMatchObject({
      runSide: 1081 - 12 - 386,
      max: { runSide: 1081 - 12 - 386 },
    });
  });

  it('folds up to a 1280 px window, and opens over the page at its width', () => {
    expect(shownColumns({}, space(1281), RUN_COLUMNS)).toMatchObject({
      folded: false,
    });
    expect(
      shownColumns({ runSide: 500 }, space(1280), RUN_COLUMNS),
    ).toMatchObject({ folded: true, runSide: 500, max: { runSide: 760 } });
    expect(
      shownColumns({ runSide: 700 }, space(600), RUN_COLUMNS),
    ).toMatchObject({ folded: true, runSide: 600, max: { runSide: 600 } });
  });
});

describe('the saved widths of each view', () => {
  it('are kept apart: a resize in one view leaves the others', () => {
    const saved = { layers: 300, mapOutputs: 400, runSide: 350 };
    const shown = shownColumns(saved, space(1920), MAP_COLUMNS);
    expect(resizedColumns(saved, shown, 'mapInspector', 500)).toEqual({
      ...saved,
      mapInspector: 500,
    });
    expect(shownColumns(saved, space(1920))).toMatchObject({ layers: 300 });
  });
});

describe('the saved widths', () => {
  it('read whole positive pixels and drop anything else', () => {
    expect(columnWidthsSchema.parse({ layers: 300, preview: 500 })).toEqual({
      layers: 300,
      preview: 500,
    });
    expect(
      columnWidthsSchema.parse({
        mapOutputs: 300,
        mapInspector: 0,
        runSide: 350,
      }),
    ).toEqual({ mapOutputs: 300, runSide: 350 });
    expect(columnWidthsSchema.parse({ layers: null, preview: 'wide' })).toEqual(
      {},
    );
  });

  it('do not read a width saved for the Inspector, from when it was a side column', () => {
    expect(columnWidthsSchema.parse({ layers: 300, inspector: 600 })).toEqual({
      layers: 300,
    });
  });
});
