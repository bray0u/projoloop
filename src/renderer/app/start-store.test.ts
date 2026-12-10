import { describe, expect, it, vi } from 'vitest';
import {
  createStartStore,
  followRecentMenu,
  reopenAtStart,
} from './start-store';
import { fakeStartApi, recentCard } from '../test-kit';

const two = () => [recentCard('Bidule'), recentCard('Other')];

async function ready(begin: Parameters<typeof fakeStartApi>[0] = {}) {
  const fake = fakeStartApi({ recents: two(), ...begin });
  const store = createStartStore(fake.api);
  await store.refresh();
  return { ...fake, store };
}

describe('the start store', () => {
  it('knows nothing before main answers, and changes nothing then', () => {
    const fake = fakeStartApi({ recents: two() });
    const store = createStartStore(fake.api);
    expect(store.getState().state).toBeUndefined();
    store.setStartup('reopen');
    store.dismissStopped();
    expect(store.getState().state).toBeUndefined();
    expect(fake.calls).toEqual(['startup reopen', 'dismiss']);
  });

  it('reads what main knows', async () => {
    const { store } = await ready();
    expect(store.getState().state).toEqual({
      recents: two(),
      stopped: null,
      startup: 'start',
    });
  });

  it('keeps what it shows when main does not answer', async () => {
    const { store, api } = await ready();
    const before = store.getState().state;
    api.startState = () => Promise.reject(new Error('no answer'));
    await expect(store.refresh()).resolves.toBe(before);
  });

  it('removes a card at once, and tells main', async () => {
    const { store, calls } = await ready();
    const removing = store.remove('D:\\Shows\\Bidule');
    expect(store.getState().state?.recents.map((card) => card.name)).toEqual([
      'Other',
    ]);
    await removing;
    expect(calls).toEqual(['remove D:\\Shows\\Bidule']);
  });

  it('reads the list again after a card is located, and only then', async () => {
    const { store, api, answers } = await ready();
    const asked = vi.spyOn(api, 'startState');
    answers.locate.push('canceled', 'different', 'located');
    await expect(store.locate('D:\\Shows\\Bidule')).resolves.toBe('canceled');
    await expect(store.locate('D:\\Shows\\Bidule')).resolves.toBe('different');
    expect(asked).not.toHaveBeenCalled();
    await expect(store.locate('D:\\Shows\\Bidule')).resolves.toBe('located');
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('ends the unexpected-stop banner at once', async () => {
    const { store, calls } = await ready({
      stopped: { folder: 'D:\\Shows\\Bidule', name: 'Bidule' },
    });
    store.dismissStopped();
    expect(store.getState().state?.stopped).toBeNull();
    expect(calls).toEqual(['dismiss']);
  });

  it('shows the startup choice at once', async () => {
    const { store, calls, state } = await ready();
    store.setStartup('reopen');
    expect(store.getState().state?.startup).toBe('reopen');
    expect(calls).toEqual(['startup reopen']);
    expect(state().startup).toBe('reopen');
  });
});

describe('reopening at start', () => {
  it('opens the last project when the user asked for that', async () => {
    const { store } = await ready({ startup: 'reopen' });
    const open = vi.fn(() => Promise.resolve());
    await reopenAtStart(store, open);
    expect(open).toHaveBeenCalledWith('D:\\Shows\\Bidule');
  });

  it('opens nothing otherwise, or when main does not answer', async () => {
    const { store } = await ready();
    const open = vi.fn(() => Promise.resolve());
    await reopenAtStart(store, open);
    await reopenAtStart({ refresh: () => Promise.resolve(undefined) }, open);
    expect(open).not.toHaveBeenCalled();
  });
});

describe('following File > Open recent', () => {
  it('opens the project chosen, then reads the list again, until told to stop', async () => {
    const { store, api, menuOpenRecent } = await ready();
    const asked = vi.spyOn(api, 'startState');
    let opened: () => void = () => undefined;
    const open = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          opened = resolve;
        }),
    );
    const stop = followRecentMenu(api, store, open);
    menuOpenRecent('D:\\Shows\\Other');
    expect(open).toHaveBeenCalledWith('D:\\Shows\\Other');
    expect(asked).not.toHaveBeenCalled();
    opened();
    await vi.waitFor(() => {
      expect(asked).toHaveBeenCalledTimes(1);
    });
    stop();
    menuOpenRecent('D:\\Shows\\Bidule');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('shows the list main cleared, until told to stop', async () => {
    const { store, api, menuClearRecents } = await ready();
    const asked = vi.spyOn(api, 'startState');
    const stop = followRecentMenu(api, store, () => Promise.resolve());
    menuClearRecents();
    await vi.waitFor(() => {
      expect(store.getState().state?.recents).toEqual([]);
    });
    stop();
    menuClearRecents();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
