import { describe, expect, it } from 'vitest';
import type { RenderQuality } from '../../domain/render-quality';
import { createRenderQualityStore } from './render-quality-store';
import { followKept } from './kept-store';

function fakeRenderQualityApi(saved: RenderQuality) {
  const writes: RenderQuality[] = [];
  let answer: (quality: RenderQuality) => void = () => undefined;
  const loaded = new Promise<RenderQuality>((resolve) => {
    answer = resolve;
  });
  return {
    writes,
    answer: () => {
      answer(saved);
    },
    api: {
      renderQuality: () => loaded,
      saveRenderQuality(quality: RenderQuality) {
        writes.push(quality);
        return Promise.resolve();
      },
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Render quality store', () => {
  it('is Balanced until main answers, then reads the saved step', async () => {
    const fake = fakeRenderQualityApi('high');
    const store = createRenderQualityStore(fake.api);
    expect(store.getState()).toBe('balanced');
    fake.answer();
    await settle();
    expect(store.getState()).toBe('high');
  });

  it('sends the renders its step now and at each change', async () => {
    const fake = fakeRenderQualityApi('high');
    const store = createRenderQualityStore(fake.api);
    const sent: RenderQuality[] = [];
    followKept(store, (quality) => sent.push(quality));
    expect(sent).toEqual(['balanced']);
    fake.answer();
    await settle();
    store.save('balanced');
    expect(sent).toEqual(['balanced', 'high', 'balanced']);
  });

  it('keeps a step chosen before main answers, and has main save it', async () => {
    const fake = fakeRenderQualityApi('balanced');
    const store = createRenderQualityStore(fake.api);
    store.save('high');
    fake.answer();
    await settle();
    expect(store.getState()).toBe('high');
    expect(fake.writes).toEqual(['high']);
  });
});
