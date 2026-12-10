import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ChooseLutResult, LutApi } from '../../domain/bridge';
import { readCube, type CubeLut } from '../../domain/cube-lut';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { RenderClient } from '../render-client';

export type TableStatus =
  | { state: 'reading' }
  | { state: 'ready' }
  | { state: 'missing' }
  | { state: 'invalid'; reason: string };

export type TableStatuses = ReadonlyMap<string, TableStatus>;

export function filesOf(project: Pick<Project, 'scenes'>): Set<string> {
  const files = new Set<string>();
  for (const scene of project.scenes) {
    const effects = [
      ...scene.effects,
      ...scene.layers.flatMap((layer) => layer.effects),
    ];
    for (const { file } of effects) if (file !== undefined) files.add(file);
  }
  return files;
}

async function readTable(
  api: Pick<LutApi, 'readLut'>,
  file: string,
): Promise<{ status: TableStatus; table?: CubeLut }> {
  const read = await api.readLut(file);
  if (read.kind === 'missing') return { status: { state: 'missing' } };
  if (read.kind === 'refused') {
    return { status: { state: 'invalid', reason: read.reason } };
  }
  const cube = readCube(read.text);
  return cube.ok
    ? { status: { state: 'ready' }, table: cube.lut }
    : { status: { state: 'invalid', reason: cube.reason } };
}

function withStatus(
  statuses: TableStatuses,
  file: string,
  status: TableStatus | undefined,
): TableStatuses {
  const next = new Map(statuses);
  if (status) next.set(file, status);
  else next.delete(file);
  return next;
}

export interface TableFeed {
  statuses: StoreApi<TableStatuses>;
  dispose(): void;
}

export function createTableFeed(options: {
  store: ProjectStore;
  api: Pick<LutApi, 'readLut'>;
  client: Pick<RenderClient, 'table'>;
}): TableFeed {
  const { store, api, client } = options;
  const statuses = createStore<TableStatuses>(() => new Map());
  const set = (file: string, status: TableStatus | undefined) => {
    statuses.setState(withStatus(statuses.getState(), file, status), true);
  };
  let disposed = false;

  async function load(file: string) {
    set(file, { state: 'reading' });
    const { status, table } = await readTable(api, file);
    if (disposed || !statuses.getState().has(file)) return;
    if (table) client.table(file, table);
    set(file, status);
  }

  function sync() {
    const files = filesOf(store.getState().project);
    const known = statuses.getState();
    for (const file of files) if (!known.has(file)) void load(file);
    for (const file of known.keys()) {
      if (files.has(file)) continue;
      set(file, undefined);
      client.table(file, undefined);
    }
  }

  const unsubscribe = store.subscribe(sync);
  sync();
  return {
    statuses,
    dispose() {
      disposed = true;
      unsubscribe();
      for (const file of statuses.getState().keys()) {
        client.table(file, undefined);
      }
    },
  };
}

export interface TableServices {
  statuses: Pick<
    StoreApi<TableStatuses>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  choose(): Promise<ChooseLutResult>;
}

const TablesContext = createContext<TableServices | undefined>(undefined);

export const TablesProvider = TablesContext.Provider;

const FALLBACK: TableServices = {
  statuses: createStore<TableStatuses>(() => new Map()),
  choose: () => Promise.resolve({ kind: 'canceled' }),
};

export function useTableFeed(
  project: { store: ProjectStore; luts: LutApi },
  client: Pick<RenderClient, 'table'>,
): TableServices {
  const { store, luts } = project;
  const [feed, setFeed] = useState<TableFeed>();
  useEffect(() => {
    const made = createTableFeed({ store, api: luts, client });
    setFeed(made);
    return () => {
      made.dispose();
    };
  }, [store, luts, client]);
  return useMemo(
    () => ({
      statuses: feed?.statuses ?? FALLBACK.statuses,
      choose: () => luts.chooseLut(),
    }),
    [feed, luts],
  );
}

export function useTables(): TableServices {
  return useContext(TablesContext) ?? FALLBACK;
}
