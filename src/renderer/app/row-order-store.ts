import type { RowOrderApi } from '../../domain/bridge';
import { DRIVEN_FIRST_DEFAULT } from '../../domain/row-order';
import { createKeptStore, type KeptStore } from './kept-store';

export type RowOrderStore = KeptStore<boolean>;

export function createRowOrderStore(api?: RowOrderApi): RowOrderStore {
  return createKeptStore(
    DRIVEN_FIRST_DEFAULT,
    api && {
      load: () => api.drivenFirst(),
      save: (on) => api.saveDrivenFirst(on),
    },
  );
}
