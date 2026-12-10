import { describe, expect, it } from 'vitest';
import type { VideoDecoding } from '../../domain/video-decoding';
import { createVideoDecodingStore } from './video-decoding-store';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Video decoding store (237)', () => {
  it('is CPU until main answers, then reads the saved choice, and has main save a new one', async () => {
    const writes: VideoDecoding[] = [];
    const store = createVideoDecodingStore({
      videoDecoding: () => Promise.resolve('gpu' as const),
      saveVideoDecoding(decoding) {
        writes.push(decoding);
        return Promise.resolve();
      },
    });
    expect(store.getState()).toBe('cpu');
    await settle();
    expect(store.getState()).toBe('gpu');
    store.save('cpu');
    await settle();
    expect(store.getState()).toBe('cpu');
    expect(writes).toEqual(['cpu']);
  });
});
