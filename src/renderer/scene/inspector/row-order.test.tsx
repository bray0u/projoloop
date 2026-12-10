import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { BindingTarget } from '../../../domain/definitions/controls';
import {
  isDriven,
  OrderedRows,
  ordered,
  rankOf,
  RowOrderProvider,
  sameValue,
  useDrivenFirst,
  type OrderRow,
  type Rank,
  type RowOrder,
} from './row-order';

const lane = (owner: string, key: string) => ({ target: { owner, key } });
const bound = (target: BindingTarget) => ({ target });

const quiet = {
  project: { bindings: [] },
  scene: { timeline: { lanes: [] } } as never,
  layer: { reactions: [] },
};

describe('a driven setting', () => {
  const setting = { owner: 'fx', key: 'speed' };

  it('is none with no driver', () => {
    expect(isDriven(quiet.project, quiet.scene, quiet.layer, setting)).toBe(
      false,
    );
  });

  it('is one on the Timeline', () => {
    const scene = { timeline: { lanes: [lane('fx', 'speed')] } };
    expect(isDriven(quiet.project, scene as never, quiet.layer, setting)).toBe(
      true,
    );
    const other = {
      timeline: { lanes: [lane('fx', 'size'), lane('a', 'speed')] },
    };
    expect(isDriven(quiet.project, other as never, quiet.layer, setting)).toBe(
      false,
    );
  });

  it('is one reacting to audio', () => {
    const layer = { reactions: [lane('fx', 'speed')] };
    expect(isDriven(quiet.project, quiet.scene, layer as never, setting)).toBe(
      true,
    );
  });

  it('is one bound to a control: a number, a switch, a color, the layer’s visibility', () => {
    const drives = (target: BindingTarget, key = 'speed', owner = 'fx') =>
      isDriven(
        { bindings: [bound(target)] } as never,
        quiet.scene,
        quiet.layer,
        { owner, key },
      );
    expect(drives({ kind: 'setting', owner: 'fx', key: 'speed' })).toBe(true);
    expect(drives({ kind: 'switch', owner: 'fx', key: 'speed' })).toBe(true);
    expect(
      drives({ kind: 'color', owner: 'fx', key: 'speed', component: 'red' }),
    ).toBe(true);
    expect(drives({ kind: 'setting', owner: 'fx', key: 'size' })).toBe(false);
    expect(drives({ kind: 'setting', owner: 'other', key: 'speed' })).toBe(
      false,
    );
    expect(drives({ kind: 'visibility', layer: 'l' }, 'visible', 'l')).toBe(
      true,
    );
    expect(drives({ kind: 'visibility', layer: 'l' }, 'opacity', 'l')).toBe(
      false,
    );
    expect(drives({ kind: 'visibility', layer: 'x' }, 'visible', 'l')).toBe(
      false,
    );
    expect(drives({ kind: 'blackout' })).toBe(false);
  });
});

describe('a setting’s group', () => {
  const facts = (value: unknown, fallback: unknown) => ({
    owner: 'o',
    key: 'k',
    value,
    fallback,
  });

  it('is driven first, whatever its value', () => {
    expect(rankOf(facts(1, 1), true)).toBe(0);
    expect(rankOf(facts(2, 1), true)).toBe(0);
  });

  it('is changed when its value is not its default, else untouched', () => {
    expect(rankOf(facts(2, 1), false)).toBe(1);
    expect(rankOf(facts(1, 1), false)).toBe(2);
    expect(rankOf(facts([1, 0.5], [1, 0.5]), false)).toBe(2);
    expect(rankOf(facts('add', 'normal'), false)).toBe(1);
  });

  it('compares lists and words by value', () => {
    expect(sameValue([1, 2], [1, 2])).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
    expect(sameValue(true, false)).toBe(false);
  });
});

describe('the order of the rows', () => {
  const rows: [string, Rank | undefined][] = [
    ['name', undefined],
    ['a', 2],
    ['b', 1],
    ['c', 0],
    ['hint', undefined],
    ['d', 0],
    ['e', 2],
  ];
  const ids = (list: readonly [string, Rank | undefined][]) =>
    list.map(([id]) => id);

  it('puts driven, then changed, then untouched, keeping the order inside each group', () => {
    expect(ids(ordered(rows, ([, rank]) => rank))).toEqual([
      'name',
      'c',
      'd',
      'b',
      'hint',
      'a',
      'e',
    ]);
  });

  it('leaves rows that are no setting where they are', () => {
    const result = ordered(rows, ([, rank]) => rank);
    expect(result[0]?.[0]).toBe('name');
    expect(result[4]?.[0]).toBe('hint');
  });

  it('keeps a list already in order as it is', () => {
    const sorted: [string, Rank][] = [
      ['x', 0],
      ['y', 1],
      ['z', 2],
    ];
    expect(ids(ordered(sorted, ([, rank]) => rank))).toEqual(['x', 'y', 'z']);
  });
});

describe('the order of the rows, mixed', () => {
  it('sorts every group whatever order they come in', () => {
    const mixed: [string, Rank][] = [
      ['a', 1],
      ['b', 2],
      ['c', 0],
      ['d', 2],
      ['e', 1],
      ['f', 0],
    ];
    expect(ordered(mixed, ([, rank]) => rank).map(([id]) => id)).toEqual([
      'c',
      'f',
      'a',
      'e',
      'b',
      'd',
    ]);
  });
});

function OrderedNames({
  rows,
  order,
}: {
  rows: readonly OrderRow[];
  order: RowOrder | undefined;
}) {
  return order ? (
    <RowOrderProvider value={order}>
      <OrderedRows rows={rows} />
    </RowOrderProvider>
  ) : (
    <OrderedRows rows={rows} />
  );
}

const row = (id: string): OrderRow => ({
  id,
  facts: { owner: 'o', key: id, value: 0, fallback: 0 },
  node: <p>{id}</p>,
});
const names = () =>
  screen.getAllByRole('paragraph').map((entry) => entry.textContent);
const byGroups = (groups: Record<string, Rank>, on = true): RowOrder => ({
  on,
  rank: (facts) => groups[facts.key] ?? 2,
});

describe('rows on a tab', () => {
  const rows = ['a', 'b', 'c'].map(row);

  it('keep the usual order outside the Inspector, and with the toggle off', () => {
    const { rerender } = render(<OrderedNames rows={rows} order={undefined} />);
    expect(names()).toEqual(['a', 'b', 'c']);
    rerender(<OrderedNames rows={rows} order={byGroups({ c: 0 }, false)} />);
    expect(names()).toEqual(['a', 'b', 'c']);
  });

  it('hold a driven row first while it stops being driven during an edit', () => {
    const { rerender } = render(
      <OrderedNames rows={rows} order={byGroups({ c: 0, a: 2, b: 2 })} />,
    );
    expect(names()).toEqual(['c', 'a', 'b']);
    rerender(<OrderedNames rows={rows} order={byGroups({ c: 2, a: 1 })} />);
    expect(names()).toEqual(['c', 'a', 'b']);
  });

  it('hold a row that appears later in its first group while it is edited', () => {
    const { rerender } = render(
      <OrderedNames rows={rows} order={byGroups({ a: 1 })} />,
    );
    expect(names()).toEqual(['a', 'b', 'c']);
    const shown = [row('a'), row('b'), row('d'), row('c')];
    rerender(<OrderedNames rows={shown} order={byGroups({ a: 1 })} />);
    expect(names()).toEqual(['a', 'b', 'd', 'c']);
    rerender(<OrderedNames rows={shown} order={byGroups({ a: 1, d: 1 })} />);
    expect(names()).toEqual(['a', 'b', 'd', 'c']);
  });
});

function DrivenFirst() {
  return <p>{useDrivenFirst() ? 'on' : 'off'}</p>;
}

describe('whether driven first is on', () => {
  it('is off outside the Inspector, and what the toggle says inside', () => {
    const { rerender } = render(<DrivenFirst />);
    expect(names()).toEqual(['off']);
    rerender(
      <RowOrderProvider value={byGroups({})}>
        <DrivenFirst />
      </RowOrderProvider>,
    );
    expect(names()).toEqual(['on']);
    rerender(
      <RowOrderProvider value={byGroups({}, false)}>
        <DrivenFirst />
      </RowOrderProvider>,
    );
    expect(names()).toEqual(['off']);
  });
});
