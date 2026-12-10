import { z } from 'zod';

export type Column =
  'layers' | 'preview' | 'mapOutputs' | 'mapInspector' | 'runSide';

const sizeSchema = z.number().int().positive().max(8000).optional();

export const columnWidthsSchema = z.object({
  layers: sizeSchema.catch(undefined),
  preview: sizeSchema.catch(undefined),
  mapOutputs: sizeSchema.catch(undefined),
  mapInspector: sizeSchema.catch(undefined),
  runSide: sizeSchema.catch(undefined),
  runStageHeight: sizeSchema.catch(undefined),
});

export const STAGE_HEIGHT = { min: 120, max: 640, default: 240 } as const;

export function stageHeight(saved: number | undefined): number {
  const wanted = saved ?? STAGE_HEIGHT.default;
  return Math.min(STAGE_HEIGHT.max, Math.max(STAGE_HEIGHT.min, wanted));
}
export type ColumnWidths = z.infer<typeof columnWidthsSchema>;

export type Widths = Partial<Record<Column, number>>;

export interface Side {
  column: Column;
  at: 'left' | 'right';
  width: number;
  min: number;
  max?: number;
}

export type Fold = { upToWindow: number } | 'whenCrowded';

export interface ColumnLayout {
  sides: readonly Side[];
  centerMin: number;
  fold?: Fold;
}

const FORM_MIN_WIDTH = 480;
const PICTURE_MIN_WIDTH = 386;

export const SCENE_COLUMNS: ColumnLayout = {
  sides: [
    { column: 'layers', at: 'left', width: 264, min: 264 },
    {
      column: 'preview',
      at: 'right',
      width: FORM_MIN_WIDTH,
      min: FORM_MIN_WIDTH,
    },
  ],
  centerMin: FORM_MIN_WIDTH,
  fold: 'whenCrowded',
};

export const MAP_COLUMNS: ColumnLayout = {
  sides: [
    { column: 'mapOutputs', at: 'left', width: 280, min: 280 },
    {
      column: 'mapInspector',
      at: 'left',
      width: FORM_MIN_WIDTH,
      min: FORM_MIN_WIDTH,
    },
  ],
  centerMin: PICTURE_MIN_WIDTH,
};

export const RUN_COLUMNS: ColumnLayout = {
  sides: [
    {
      column: 'runSide',
      at: 'right',
      width: FORM_MIN_WIDTH,
      min: FORM_MIN_WIDTH,
      max: 760,
    },
  ],
  centerMin: PICTURE_MIN_WIDTH,
  fold: { upToWindow: 1280 },
};

export interface ColumnSpace {
  window: number;
  content: number;
  gap: number;
}

export type ShownColumns = Widths & {
  folded: boolean;
  min: Widths;
  max: Widths;
  defaults: Widths;
};

function eachSide(
  sides: readonly Side[],
  value: (side: Side) => number,
): Widths {
  return Object.fromEntries(sides.map((side) => [side.column, value(side)]));
}

export function shownColumns(
  saved: ColumnWidths,
  space: ColumnSpace,
  layout: ColumnLayout = SCENE_COLUMNS,
): ShownColumns {
  const { sides } = layout;
  const folded = foldsIn(layout, space);
  const want = (side: Side) => wantedWidth(saved, side);
  const wanted = eachSide(sides, want);
  const fixed = {
    folded,
    min: eachSide(sides, (side) => side.min),
    defaults: eachSide(sides, (side) => side.width),
  };
  if (space.content <= 0) {
    return { ...fixed, ...wanted, max: wanted };
  }
  const [first] = sides;
  const beside = folded ? sides.slice(1) : sides;
  const room = space.content - space.gap * beside.length;
  const shown = sideBySide(beside, want, Math.floor(room - layout.centerMin));
  if (!folded || !first) return { ...fixed, ...shown };
  const besideWidths = beside.reduce(
    (sum, side) => sum + (shown[side.column] ?? 0),
    0,
  );
  const overCenter = Math.min(
    first.max ?? Infinity,
    Math.max(first.min, room - besideWidths),
  );
  return {
    ...fixed,
    ...shown,
    [first.column]: Math.min(want(first), overCenter),
    max: { ...shown.max, [first.column]: overCenter },
  };
}

function foldsIn({ sides, centerMin, fold }: ColumnLayout, space: ColumnSpace) {
  if (fold === undefined) return false;
  if (fold !== 'whenCrowded') return space.window <= fold.upToWindow;
  const width = space.content || space.window;
  const needed = sides.reduce(
    (sum, side) => sum + side.min + space.gap,
    centerMin,
  );
  return width < needed;
}

const wantedWidth = (saved: ColumnWidths, side: Side) =>
  Math.min(
    side.max ?? Infinity,
    Math.max(side.min, saved[side.column] ?? side.width),
  );

function sideBySide(
  sides: readonly Side[],
  want: (side: Side) => number,
  room: number,
): Widths & { max: Widths } {
  const givingWay = [...sides].reverse();
  let over = Math.max(
    0,
    sides.reduce((sum, side) => sum + want(side), 0) - room,
  );
  const widths: Widths = {};
  for (const side of givingWay) {
    const given = Math.min(over, want(side) - side.min);
    widths[side.column] = want(side) - given;
    over -= given;
  }
  const max: Widths = {};
  givingWay.forEach((side, at) => {
    const others = givingWay.reduce(
      (sum, other, index) =>
        index === at
          ? sum
          : sum + (index < at ? other.min : (widths[other.column] ?? 0)),
      0,
    );
    max[side.column] = Math.min(
      side.max ?? Infinity,
      Math.max(side.min, room - others),
    );
  });
  return { ...widths, max };
}

export function resizedColumns(
  saved: ColumnWidths,
  shown: ShownColumns,
  column: Column,
  width: number | null,
): ColumnWidths {
  const next = Object.fromEntries(
    Object.entries(saved).filter(([key]) => key !== column),
  );
  if (width === null) return next;
  const limited = limitedWidth(shown, column, width);
  return limited === shown.defaults[column]
    ? next
    : { ...next, [column]: limited };
}

export function limitedWidth(
  shown: ShownColumns,
  column: Column,
  width: number,
): number {
  const min = shown.min[column] ?? width;
  const max = shown.max[column] ?? width;
  return Math.round(Math.min(max, Math.max(min, width)));
}
