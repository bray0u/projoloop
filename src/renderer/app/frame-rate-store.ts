import type { FrameRateApi } from '../../domain/bridge';
import { FRAME_RATE_DEFAULT, type FrameRate } from '../../domain/frame-rate';
import { createKeptStore, type KeptStore } from './kept-store';

export type FrameRateStore = KeptStore<FrameRate>;

export function createFrameRateStore(api?: FrameRateApi): FrameRateStore {
  return createKeptStore(
    FRAME_RATE_DEFAULT,
    api && {
      load: () => api.frameRate(),
      save: (rate) => api.saveFrameRate(rate),
    },
  );
}
