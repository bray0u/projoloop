import type { ColumnsApi } from '../../domain/bridge';
import type { ColumnWidths } from '../../domain/columns';
import { createKeptStore, type KeptStore } from './kept-store';

export type ColumnsStore = KeptStore<ColumnWidths>;

export function createColumnsStore(api?: ColumnsApi): ColumnsStore {
  return createKeptStore<ColumnWidths>(
    {},
    api && {
      load: () => api.columns(),
      save: (widths) => api.saveColumns(widths),
    },
  );
}
