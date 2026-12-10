import { describe, expect, it } from 'vitest';
import type { FrameRate } from '../../domain/frame-rate';
import { createFrameRateStore } from './frame-rate-store';
import { followKept } from './kept-store';

function fakeFrameRateApi(saved: FrameRate) {
  const writes: FrameRate[] = [];
  return {
    writes,
    api: {
      frameRate: () => Promise.resolve(saved),
      saveFrameRate(rate: FrameRate) {
        writes.push(rate);
        return Promise.resolve();
      },
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the frame rate store (238)', () => {
  it('is 60 until main answers, then reads the saved rate', async () => {
    const store = createFrameRateStore(fakeFrameRateApi(30).api);
    expect(store.getState()).toBe(60);
    await settle();
    expect(store.getState()).toBe(30);
  });

  it('sends the renders its rate now and at each change, and has main save a choice', async () => {
    const fake = fakeFrameRateApi(60);
    const store = createFrameRateStore(fake.api);
    const sent: FrameRate[] = [];
    followKept(store, (rate) => sent.push(rate));
    store.save(30);
    await settle();
    expect(sent).toEqual([60, 30]);
    expect(fake.writes).toEqual([30]);
  });
});
