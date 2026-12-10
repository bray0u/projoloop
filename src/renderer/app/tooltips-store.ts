import type { TooltipsApi } from '../../domain/bridge';
import { TOOLTIP_DELAY_MS_DEFAULT } from '../../domain/tooltips';
import { createKeptStore, type KeptStore } from './kept-store';

export type TooltipsStore = KeptStore<number>;

export function createTooltipsStore(api?: TooltipsApi): TooltipsStore {
  return createKeptStore(
    TOOLTIP_DELAY_MS_DEFAULT,
    api && {
      load: () => api.tooltipDelay(),
      save: (ms) => api.saveTooltipDelay(ms),
    },
  );
}
