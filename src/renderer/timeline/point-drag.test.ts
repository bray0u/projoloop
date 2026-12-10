import { describe, expect, it } from 'vitest';
import type { ParameterSpec } from '../../domain/parameters';
import type { Lane, PointId, TargetKind } from '../../domain/timeline';
import {
  dragChanges,
  dragCopies,
  draggedLanes,
  dragStep,
  keptInside,
  type PointDrag,
} from './point-drag';

const id = (name: string) => name as PointId;
const lane = {
  target: { owner: 'o', key: 'opacity' },
  points: [
    { id: id('a'), beat: 2, value: 0, shape: 'linear' },
    { id: id('b'), beat: 6, value: 1, shape: 'linear' },
  ],
} as unknown as Lane;

const drag = (change: Partial<PointDrag>): PointDrag => ({
  origin: new Map([[id('a'), 2]]),
  primary: id('a'),
  beats: 0,
  value: undefined,
  copy: false,
  ...change,
});

describe('keptInside', () => {
  it('stops every dragged point at either end of the cycle', () => {
    const origin = new Map([
      [id('a'), 2],
      [id('b'), 6],
    ]);
    expect(keptInside(origin, -5, 15.75)).toBe(-2);
    expect(keptInside(origin, 20, 15.75)).toBe(9.75);
    expect(keptInside(origin, 1, 15.75)).toBe(1);
  });
});

describe('draggedLanes', () => {
  it('shows the dragged points moved and in beat order, the primary at its new value', () => {
    const [shown] = draggedLanes([lane], drag({ beats: 5, value: 0.5 }));
    expect(
      shown!.points.map((point) => [point.id, point.beat, point.value]),
    ).toEqual([
      ['b', 6, 1],
      ['a', 7, 0.5],
    ]);
  });

  it('gives the new value to the primary point only', () => {
    const both = drag({
      origin: new Map([
        [id('a'), 2],
        [id('b'), 6],
      ]),
      value: 0.5,
    });
    const [shown] = draggedLanes([lane], both);
    expect(shown!.points.map((point) => point.value)).toEqual([0.5, 1]);
  });

  it('shows a copied point’s source in its place too, once the copy left its beat', () => {
    const copied = drag({ beats: 5, value: 0.5, copy: true });
    const [shown] = draggedLanes([lane], copied);
    expect(
      shown!.points.map((point) => [point.id, point.beat, point.value]),
    ).toEqual([
      ['a:source', 2, 0],
      ['b', 6, 1],
      ['a', 7, 0.5],
    ]);
    const [still] = draggedLanes([lane], drag({ copy: true }));
    expect(still!.points.map((point) => point.id)).toEqual(['a', 'b']);
  });

  it('leaves the lanes as they are without a drag', () => {
    const lanes = [lane];
    expect(draggedLanes(lanes, undefined)).toBe(lanes);
  });
});

describe('dragChanges', () => {
  it('moves the points, and sets the primary value, without float noise', () => {
    expect(dragChanges(drag({ beats: 0.1 + 0.2, value: 0.123456789 }))).toEqual(
      {
        label: 'timeline.point.move',
        changes: [{ id: 'a', beat: 2.3, value: 0.1235 }],
      },
    );
  });

  it('is a value change when the points stay on their beats', () => {
    expect(dragChanges(drag({ value: 0.5 })).label).toBe(
      'timeline.point.value',
    );
  });
});

describe('dragCopies', () => {
  const both = new Map([
    [id('a'), 2],
    [id('b'), 6],
  ]);

  it('names each copy’s source and beat; only the primary takes the dragged value', () => {
    expect(
      dragCopies(
        drag({ origin: both, beats: 0.1 + 0.2, value: 0.5, copy: true }),
      ),
    ).toEqual([
      { from: 'a', beat: 2.3, value: 0.5 },
      { from: 'b', beat: 6.3 },
    ]);
  });

  it('makes none on the points’ own beats, nor of a move', () => {
    expect(dragCopies(drag({ origin: both, value: 0.5, copy: true }))).toEqual(
      [],
    );
    expect(dragCopies(drag({ origin: both, beats: 1 }))).toEqual([]);
  });
});

describe('dragStep', () => {
  const frame = {
    ppb: 10,
    cycle: 16,
    snap: '1/4' as const,
    height: 44,
    kind: {
      type: 'number' as const,
      spec: { range: { min: 0, max: 1 } } as ParameterSpec,
    },
  };

  it('moves on the grid and takes the value from the pointer height', () => {
    const step = dragStep(drag({}), 100, { x: 113, y: 22, free: false }, frame);
    expect(step.beats).toBe(1.25);
    expect(step.value).toBeCloseTo(0.5);
  });

  it('moves freely with Alt, and stops on the cycle end beat itself', () => {
    expect(
      dragStep(drag({}), 100, { x: 113, y: 22, free: true }, frame).beats,
    ).toBeCloseTo(1.3);
    expect(
      dragStep(drag({}), 100, { x: 900, y: 22, free: false }, frame).beats,
    ).toBe(14);
    expect(
      dragStep(drag({}), 100, { x: 900, y: 22, free: true }, frame).beats,
    ).toBe(14);
  });

  it('locks to time or to the value, and says whether it copies', () => {
    const at = (fields: object) =>
      dragStep(drag({}), 100, { x: 113, y: 22, free: false, ...fields }, frame);
    expect(at({ lock: 'time' })).toMatchObject({
      beats: 1.25,
      value: undefined,
      copy: false,
    });
    const valued = at({ lock: 'value' });
    expect(valued.beats).toBe(0);
    expect(valued.value).toBeCloseTo(0.5);
    const copied = at({ copy: true });
    expect(copied.copy).toBe(true);
    expect(copied.value).toBeCloseTo(0.5);
    expect(at({ copy: true, lock: 'value' })).toMatchObject({
      beats: 0,
      value: undefined,
      copy: true,
    });
  });

  it('leaves the value alone with no kind given (the pointer kept its height)', () => {
    expect(
      dragStep(
        drag({}),
        100,
        { x: 100, y: 0, free: false },
        {
          ...frame,
          kind: undefined,
        },
      ).value,
    ).toBeUndefined();
  });

  it('takes On or Off, or the choice drawn nearest, from the pointer height', () => {
    const at = (y: number, kind: TargetKind) =>
      dragStep(drag({}), 100, { x: 100, y, free: false }, { ...frame, kind })
        .value;
    const onOff = { type: 'switch' } as const;
    expect(at(12, onOff)).toBe(true);
    expect(at(32, onOff)).toBe(false);
    const blend = { type: 'choice', choices: ['a', 'b', 'c'] } as const;
    expect(at(10, blend)).toBe('c');
    expect(at(21, blend)).toBe('b');
    expect(at(34, blend)).toBe('a');
  });

  it('rounds a dragged number as it will be saved: 4 significant digits', () => {
    const wide = {
      ...frame,
      kind: {
        type: 'number' as const,
        spec: { range: { min: 0, max: 100 } } as ParameterSpec,
      },
    };
    const step = dragStep(drag({}), 100, { x: 100, y: 17, free: false }, wide);
    expect(step.value).toBe(70.83);
    expect(dragChanges(step).changes[0]).toMatchObject({ value: 70.83 });
  });

  it('commits a choice as it is: no number rounding', () => {
    const moved = { ...drag({}), value: 'screen' };
    expect(dragChanges(moved).changes[0]).toMatchObject({ value: 'screen' });
  });
});
