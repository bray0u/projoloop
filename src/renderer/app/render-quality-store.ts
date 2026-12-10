import type { RenderQualityApi } from '../../domain/bridge';
import {
  RENDER_QUALITY_DEFAULT,
  type RenderQuality,
} from '../../domain/render-quality';
import { createKeptStore, type KeptStore } from './kept-store';

export type RenderQualityStore = KeptStore<RenderQuality>;

export function createRenderQualityStore(
  api?: RenderQualityApi,
): RenderQualityStore {
  return createKeptStore(
    RENDER_QUALITY_DEFAULT,
    api && {
      load: () => api.renderQuality(),
      save: (quality) => api.saveRenderQuality(quality),
    },
  );
}
