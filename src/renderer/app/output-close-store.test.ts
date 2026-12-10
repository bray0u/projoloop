import { describe, expect, it } from 'vitest';
import { closeRefuser, createOutputCloseStore } from './output-close-store';

function fakeOutputCloseApi(saved: boolean) {
  const writes: boolean[] = [];
  return {
    writes,
    api: {
      outputsClosable: () => Promise.resolve(saved),
      saveOutputsClosable(on: boolean) {
        writes.push(on);
        return Promise.resolve();
      },
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the output close store', () => {
  it('lets windows close until main answers, then reads the saved choice', async () => {
    const store = createOutputCloseStore(fakeOutputCloseApi(false).api);
    expect(store.getState()).toBe(true);
    await settle();
    expect(store.getState()).toBe(false);
  });

  it('refuses a close only while the show is On Air and the choice is off, read at each ask', () => {
    const store = createOutputCloseStore();
    let onAir = false;
    const refuses = closeRefuser({ getState: () => ({ onAir }) }, store);
    store.save(false);
    expect(refuses()).toBe(false);
    onAir = true;
    expect(refuses()).toBe(true);
    store.save(true);
    expect(refuses()).toBe(false);
    store.save(false);
    expect(closeRefuser(undefined, store)()).toBe(false);
  });

  it('has main save a new choice', async () => {
    const fake = fakeOutputCloseApi(true);
    const store = createOutputCloseStore(fake.api);
    store.save(false);
    await settle();
    expect(store.getState()).toBe(false);
    expect(fake.writes).toEqual([false]);
  });
});
