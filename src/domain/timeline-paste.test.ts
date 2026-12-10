import { describe, expect, it } from 'vitest';
import type { ParameterSpec } from './parameters';
import type { ControlPoint, PointId, TargetKind } from './timeline';
import {
  copiedPoints,
  duplicatedPoints,
  pastedPoints,
  type PointsCopy,
} from './timeline-paste';

const pid = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as PointId;

const number = (
  min: number,
  max: number,
  extra: Partial<ParameterSpec> = {},
): TargetKind => ({
  type: 'number',
  spec: {
    key: 'opacity',
    range: { min, max },
    boundary: 'clamp',
    label: 'layer.opacity',
    scale: 1,
    ...extra,
  },
});
const UNIT = number(0, 1);
const SWITCH: TargetKind = { type: 'switch' };
const choice = (...choices: string[]): TargetKind => ({
  type: 'choice',
  choices,
});

const point = (
  n: number,
  beat: number,
  value: ControlPoint['value'],
  shape: ControlPoint['shape'] = 'linear',
): ControlPoint => ({ id: pid(n), beat, value, shape });

function ids() {
  let next = 0x900;
  return () => pid(next++);
}

describe('duplicatedPoints', () => {
  const place = { cycle: 16, step: 0.25 };

  it('puts the copies after the group, a grid step past its last point', () => {
    const group = [point(1, 1, 0), point(2, 3, 1), point(3, 2, true)];
    expect(duplicatedPoints(group, place, ids())).toEqual({
      copies: [
        { from: pid(1), id: pid(0x900), beat: 3.25 },
        { from: pid(2), id: pid(0x901), beat: 5.25 },
        { from: pid(3), id: pid(0x902), beat: 4.25 },
      ],
      left: 0,
    });
  });

  it('puts points on one beat a grid step later', () => {
    expect(
      duplicatedPoints([point(1, 2, 0), point(2, 2, true)], place, ids()),
    ).toEqual({
      copies: [
        { from: pid(1), id: pid(0x900), beat: 2.25 },
        { from: pid(2), id: pid(0x901), beat: 2.25 },
      ],
      left: 0,
    });
  });

  it('leaves out and counts the copies past the loop’s end; one on the end stays', () => {
    const group = [point(1, 6, 0), point(2, 11, 1), point(3, 11.75, 1)];
    expect(duplicatedPoints(group, place, ids())).toEqual({
      copies: [{ from: pid(1), id: pid(0x900), beat: 12 }],
      left: 2,
    });
    expect(
      duplicatedPoints(
        [point(1, 8.25, 0), point(2, 12, 0)],
        place,
        ids(),
      ).copies.map((copy) => copy.beat),
    ).toEqual([12.25, 16]);
  });

  it('makes nothing of no point', () => {
    expect(duplicatedPoints([], place, ids())).toEqual({ copies: [], left: 0 });
  });
});

describe('copiedPoints', () => {
  const lanes = [
    {
      kind: UNIT,
      points: [point(1, 0, 0), point(2, 2, 1, 'step'), point(3, 3, 0.5)],
    },
    { kind: SWITCH, points: [point(4, 1, true)] },
  ];

  it('keeps the selected points of one lane in beat order, without their IDs', () => {
    expect(copiedPoints(lanes, new Set([pid(3), pid(2)]))).toEqual({
      kind: UNIT,
      points: [
        { beat: 2, value: 1, shape: 'step' },
        { beat: 3, value: 0.5, shape: 'linear' },
      ],
    });
  });

  it('copies nothing from several lanes, or with nothing selected', () => {
    expect(copiedPoints(lanes, new Set([pid(1), pid(4)]))).toBe('lanes');
    expect(copiedPoints(lanes, new Set())).toBe('none');
    expect(copiedPoints(lanes, new Set([pid(0x77)]))).toBe('none');
  });
});

describe('pastedPoints', () => {
  const copy = (
    kind: TargetKind,
    points: PointsCopy['points'],
  ): PointsCopy => ({ kind, points });
  const unitCopy = copy(UNIT, [
    { beat: 2, value: 0.25, shape: 'step' },
    { beat: 3, value: 1, shape: 'linear' },
  ]);

  it('keeps their beats, values and shapes with no cursor, with new IDs', () => {
    expect(pastedPoints(unitCopy, UNIT, { cycle: 4 }, ids())).toEqual({
      ok: true,
      points: [point(0x900, 2, 0.25, 'step'), point(0x901, 3, 1)],
      left: 0,
    });
  });

  it('puts the first point on the cursor, keeping the spacing', () => {
    expect(
      pastedPoints(unitCopy, UNIT, { cycle: 4, at: 0.5 }, ids()),
    ).toMatchObject({
      points: [{ beat: 0.5 }, { beat: 1.5 }],
      left: 0,
    });
  });

  it('leaves out the points past the loop’s end, and counts them', () => {
    expect(
      pastedPoints(unitCopy, UNIT, { cycle: 4, at: 3.5 }, ids()),
    ).toMatchObject({ ok: true, points: [{ beat: 3.5 }], left: 1 });
    expect(
      pastedPoints(unitCopy, UNIT, { cycle: 4, at: 3 }, ids()),
    ).toMatchObject({ points: [{ beat: 3 }, { beat: 4 }], left: 0 });
  });

  it('carries a number to another range by its place along the slider', () => {
    const size = number(0, 4);
    expect(
      pastedPoints(
        copy(UNIT, [
          { beat: 0, value: 0, shape: 'linear' },
          { beat: 1, value: 0.5, shape: 'linear' },
          { beat: 2, value: 1, shape: 'linear' },
        ]),
        size,
        { cycle: 4 },
        ids(),
      ),
    ).toMatchObject({ points: [{ value: 0 }, { value: 2 }, { value: 4 }] });
  });

  it('carries a number along each side’s curve', () => {
    const log = number(1, 100, { curve: 'log' });
    const pasted = pastedPoints(
      copy(log, [{ beat: 0, value: 10, shape: 'linear' }]),
      UNIT,
      { cycle: 4 },
      ids(),
    );
    expect(pasted.ok && pasted.points[0]?.value).toBeCloseTo(0.5, 9);
  });

  it('keeps a number as it is on the same range and curve', () => {
    const odd = copy(UNIT, [{ beat: 0, value: 0.3, shape: 'linear' }]);
    expect(pastedPoints(odd, number(0, 1), { cycle: 4 }, ids())).toMatchObject({
      points: [{ value: 0.3 }],
    });
  });

  it('keeps a number exact on the same log slider, with no trip through its place', () => {
    const log = number(1, 100, { curve: 'log' });
    const seven = copy(log, [{ beat: 0, value: 7, shape: 'linear' }]);
    expect(
      pastedPoints(
        seven,
        number(1, 100, { curve: 'log' }),
        { cycle: 4 },
        ids(),
      ),
    ).toMatchObject({ points: [{ value: 7 }] });
  });

  it('rounds a number for a setting of whole numbers', () => {
    const frames = number(0, 10, { whole: true });
    expect(
      pastedPoints(
        copy(UNIT, [{ beat: 0, value: 0.34, shape: 'linear' }]),
        frames,
        { cycle: 4 },
        ids(),
      ),
    ).toMatchObject({ points: [{ value: 3 }] });
  });

  it('pastes on/off on on/off, a choice on the same choices', () => {
    const on = copy(SWITCH, [{ beat: 1, value: true, shape: 'step' }]);
    expect(pastedPoints(on, SWITCH, { cycle: 4 }, ids())).toMatchObject({
      points: [{ value: true }],
    });
    const blend = choice('normal', 'add');
    const add = copy(blend, [{ beat: 1, value: 'add', shape: 'step' }]);
    expect(
      pastedPoints(add, choice('normal', 'add'), { cycle: 4 }, ids()),
    ).toMatchObject({ points: [{ value: 'add' }] });
  });

  it('refuses a number copy that holds no number', () => {
    const odd = copy(UNIT, [{ beat: 0, value: 'add', shape: 'linear' }]);
    expect(pastedPoints(odd, UNIT, { cycle: 4 }, ids())).toEqual({
      ok: false,
      reason: 'kind',
    });
  });

  it('refuses another kind of setting, or other choices', () => {
    const on = copy(SWITCH, [{ beat: 1, value: true, shape: 'step' }]);
    expect(pastedPoints(on, UNIT, { cycle: 4 }, ids())).toEqual({
      ok: false,
      reason: 'kind',
    });
    expect(pastedPoints(unitCopy, SWITCH, { cycle: 4 }, ids())).toEqual({
      ok: false,
      reason: 'kind',
    });
    const add = copy(choice('normal', 'add'), [
      { beat: 1, value: 'add', shape: 'step' },
    ]);
    expect(
      pastedPoints(add, choice('normal', 'screen'), { cycle: 4 }, ids()),
    ).toEqual({ ok: false, reason: 'kind' });
    expect(
      pastedPoints(add, choice('add', 'normal'), { cycle: 4 }, ids()),
    ).toEqual({ ok: false, reason: 'kind' });
  });
});
