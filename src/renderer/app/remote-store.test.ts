import { describe, expect, it, vi } from 'vitest';
import type { RemoteApi, RemoteStatus } from '../../domain/remote';
import { createRemoteStore } from './remote-store';

const ON: RemoteStatus = {
  on: true,
  phones: 0,
  address: 'http://10.0.0.2:47820/?t=k',
};
const OFF: RemoteStatus = { on: false, phones: 0, address: null };

function fakeApi(first: RemoteStatus = OFF) {
  let changed: ((status: RemoteStatus) => void) | undefined;
  const remoteStatus = vi.fn(() => Promise.resolve(first));
  const setRemote = vi.fn((on: boolean) => Promise.resolve(on ? ON : OFF));
  const savePadRate = vi.fn(() => Promise.resolve());
  const api: RemoteApi = {
    padRate: () => Promise.resolve(45),
    savePadRate,
    remoteStatus,
    setRemote,
    disconnectRemotes: vi.fn(() =>
      Promise.resolve({ ...ON, address: 'http://10.0.0.2:47820/?t=new' }),
    ),
    onRemoteChanged: (listener) => {
      changed = listener;
      return () => undefined;
    },
    onRemotePress: () => () => undefined,
    showRemote: () => undefined,
  };
  return {
    api,
    remoteStatus,
    setRemote,
    savePadRate,
    fromMain: (status: RemoteStatus) => changed?.(status),
  };
}

describe('the Remote store', () => {
  it('starts off, then shows what main says', async () => {
    const store = createRemoteStore(fakeApi(ON).api);
    expect(store.getState()).toEqual(OFF);
    await vi.waitFor(() => {
      expect(store.getState()).toEqual(ON);
    });
  });

  it('switched on, shows On at once, then the address', async () => {
    const { api, remoteStatus, setRemote } = fakeApi();
    const store = createRemoteStore(api);
    await vi.waitFor(() => {
      expect(remoteStatus).toHaveBeenCalled();
    });
    store.set(true);
    expect(store.getState()).toEqual({ on: true, phones: 0, address: null });
    await vi.waitFor(() => {
      expect(store.getState()).toEqual(ON);
    });
    expect(setRemote).toHaveBeenCalledWith(true);
  });

  it('switched off, forgets the address and the phones at once', async () => {
    const store = createRemoteStore(fakeApi(ON).api);
    await vi.waitFor(() => {
      expect(store.getState().on).toBe(true);
    });
    store.set(false);
    expect(store.getState()).toEqual(OFF);
  });

  it('follows main: a phone connects', () => {
    const { api, fromMain } = fakeApi();
    const store = createRemoteStore(api);
    fromMain({ ...ON, phones: 2 });
    expect(store.getState().phones).toBe(2);
  });

  it('Disconnect all shows the new address', async () => {
    const store = createRemoteStore(fakeApi(ON).api);
    store.disconnectAll();
    await vi.waitFor(() => {
      expect(store.getState().address).toContain('t=new');
    });
  });

  it('keeps what it shows when main does not answer', async () => {
    const { api } = fakeApi();
    api.setRemote = () => Promise.reject(new Error('gone'));
    const store = createRemoteStore(api);
    store.set(true);
    await Promise.resolve();
    expect(store.getState().on).toBe(true);
  });

  it('reads the pad rate from main and saves a new one', async () => {
    const { api, savePadRate } = fakeApi();
    const store = createRemoteStore(api);
    expect(store.padRate.getState()).toBe(30);
    await vi.waitFor(() => {
      expect(store.padRate.getState()).toBe(45);
    });
    store.padRate.save(60);
    await vi.waitFor(() => {
      expect(savePadRate).toHaveBeenCalledWith(60);
    });
  });

  it('without main, stays off and has no link', () => {
    const store = createRemoteStore();
    store.set(true);
    store.disconnectAll();
    expect(store.getState()).toEqual(OFF);
    expect(store.link).toBeUndefined();
  });
});
