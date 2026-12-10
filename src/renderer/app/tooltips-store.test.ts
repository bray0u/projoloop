import { describe, expect, it } from 'vitest';
import { createTooltipsStore } from './tooltips-store';

function fakeTooltipsApi(saved: number) {
  const writes: number[] = [];
  let answer: (ms: number) => void = () => undefined;
  const loaded = new Promise<number>((resolve) => {
    answer = resolve;
  });
  return {
    writes,
    answer: () => {
      answer(saved);
    },
    api: {
      tooltipDelay: () => loaded,
      saveTooltipDelay(ms: number) {
        writes.push(ms);
        return Promise.resolve();
      },
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the tooltip delay store', () => {
  it('shows tooltips at once until main answers, then reads the saved delay', async () => {
    const fake = fakeTooltipsApi(400);
    const store = createTooltipsStore(fake.api);
    expect(store.getState()).toBe(0);
    fake.answer();
    await settle();
    expect(store.getState()).toBe(400);
  });

  it('keeps a delay set before main answers, and has main save it', async () => {
    const fake = fakeTooltipsApi(400);
    const store = createTooltipsStore(fake.api);
    store.save(250);
    fake.answer();
    await settle();
    expect(store.getState()).toBe(250);
    expect(fake.writes).toEqual([250]);
  });
});
