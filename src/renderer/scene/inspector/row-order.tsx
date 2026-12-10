import { createContext, useContext, useState, type ReactNode } from 'react';
import type { BindingTarget } from '../../../domain/definitions/controls';
import type { Layer, Project, Scene } from '../../../domain/project';
import { RowScope, type RowSetting } from '../../ui/setting-reset';

export type Rank = 0 | 1 | 2;

export interface SettingFacts {
  owner: string;
  key: string;
  value: unknown;
  fallback: unknown;
  reset?: (() => void) | undefined;
}

function binds(target: BindingTarget, owner: string, key: string): boolean {
  switch (target.kind) {
    case 'setting':
    case 'switch':
    case 'color':
      return target.owner === owner && target.key === key;
    case 'visibility':
      return target.layer === owner && key === 'visible';
    default:
      return false;
  }
}

export function isDriven(
  project: Pick<Project, 'bindings'>,
  scene: Pick<Scene, 'timeline'>,
  layer: Pick<Layer, 'reactions'>,
  { owner, key }: Pick<SettingFacts, 'owner' | 'key'>,
): boolean {
  const same = (target: { owner: string; key: string }) =>
    target.owner === owner && target.key === key;
  return (
    scene.timeline.lanes.some((lane) => same(lane.target)) ||
    layer.reactions.some((reaction) => same(reaction.target)) ||
    project.bindings.some((binding) => binds(binding.target, owner, key))
  );
}

export const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export function rankOf(facts: SettingFacts, driven: boolean): Rank {
  if (driven) return 0;
  return sameValue(facts.value, facts.fallback) ? 2 : 1;
}

interface Ranked<Row> {
  row: Row;
  rank: Rank;
}

export function ordered<Row>(
  rows: readonly Row[],
  rank: (row: Row) => Rank | undefined,
): Row[] {
  const ranked = rows.map((row) => ({ row, rank: rank(row) }));
  const queue = ranked
    .filter((entry): entry is Ranked<Row> => entry.rank !== undefined)
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.row);
  return ranked.map((entry) =>
    entry.rank === undefined ? entry.row : (queue.shift() as Row),
  );
}

export interface RowOrder {
  on: boolean;
  rank: (facts: SettingFacts) => Rank;
}

const RowOrderContext = createContext<RowOrder | undefined>(undefined);

export const RowOrderProvider = RowOrderContext.Provider;

export function useDrivenFirst(): boolean {
  return useContext(RowOrderContext)?.on === true;
}

export interface OrderRow {
  id: string;
  facts?: SettingFacts | undefined;
  node: ReactNode;
}

function useHeld<T>(epoch: unknown, make: () => T): T {
  const [held, setHeld] = useState(() => ({ epoch, value: make() }));
  if (held.epoch === epoch) return held.value;
  const next = { epoch, value: make() };
  setHeld(next);
  return next.value;
}

const groupsOf = (rows: readonly OrderRow[], order: RowOrder) =>
  new Map(
    rows.flatMap((row) =>
      row.facts ? [[row.id, order.rank(row.facts)] as const] : [],
    ),
  );

function useOrdered(
  rows: readonly OrderRow[],
  order: RowOrder | undefined,
): readonly OrderRow[] {
  const held = useHeld(order !== undefined, () =>
    order ? groupsOf(rows, order) : new Map<string, Rank>(),
  );
  if (!order) return rows;
  return ordered(rows, (row) => {
    if (!row.facts) return undefined;
    const known = held.get(row.id);
    if (known !== undefined) return known;
    const rank = order.rank(row.facts);
    held.set(row.id, rank);
    return rank;
  });
}

function rowOf(facts: SettingFacts | undefined): RowSetting | undefined {
  if (!facts) return undefined;
  const { owner, key, reset } = facts;
  return {
    owner,
    key,
    reset: reset && {
      edited: !sameValue(facts.value, facts.fallback),
      reset,
    },
  };
}

export function OrderedRows({ rows }: { rows: readonly OrderRow[] }) {
  const order = useContext(RowOrderContext);
  const shown = useOrdered(rows, order?.on === true ? order : undefined);
  return (
    <>
      {shown.map((row) => (
        <RowScope key={row.id} value={rowOf(row.facts)}>
          {row.node}
        </RowScope>
      ))}
    </>
  );
}
