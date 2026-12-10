import type { VideoDecodingApi } from '../../domain/bridge';
import {
  VIDEO_DECODING_DEFAULT,
  type VideoDecoding,
} from '../../domain/video-decoding';
import { createKeptStore, type KeptStore } from './kept-store';

export type VideoDecodingStore = KeptStore<VideoDecoding>;

export function createVideoDecodingStore(
  api?: VideoDecodingApi,
): VideoDecodingStore {
  return createKeptStore(
    VIDEO_DECODING_DEFAULT,
    api && {
      load: () => api.videoDecoding(),
      save: (decoding) => api.saveVideoDecoding(decoding),
    },
  );
}
