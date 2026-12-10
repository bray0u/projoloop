import { describe, expect, it, vi } from 'vitest';
import {
  OSC_OFF,
  type OscApi,
  type OscSettings,
  type OscStatus,
} from '../../domain/osc';
import { createOscStore } from './osc-store';

const LISTENING: OscStatus = {
  on: true,
  port: 8000,
  state: 'listening',
  address: '10.0.0.2',
};

function fakeApi(first: OscStatus = OSC_OFF) {
  let changed: ((status: OscStatus) => void) | undefined;
  const oscStatus = vi.fn(() => Promise.resolve(first));
  const setOsc = vi.fn((settings: OscSettings) =>
    Promise.resolve<OscStatus>(
      settings.on
        ? { ...LISTENING, port: settings.port }
        : { ...OSC_OFF, port: settings.port },
    ),
  );
  const api: OscApi = {
    oscStatus,
    setOsc,
    onOscChanged: (listener) => {
      changed = listener;
      return () => undefined;
    },
    onOscMessage: () => () => undefined,
  };
  return {
    api,
    oscStatus,
    setOsc,
    fromMain: (status: OscStatus) => changed?.(status),
  };
}

describe('the OSC store', () => {
  it('starts off, then shows what main says', async () => {
    const store = createOscStore(fakeApi(LISTENING).api);
    expect(store.getState()).toEqual(OSC_OFF);
    await vi.waitFor(() => {
      expect(store.getState()).toEqual(LISTENING);
    });
  });

  it('switched on, shows On at once, then where it listens', async () => {
    const { api, oscStatus, setOsc } = fakeApi();
    const store = createOscStore(api);
    await vi.waitFor(() => {
      expect(oscStatus).toHaveBeenCalled();
    });
    store.set({ on: true, port: 9000 });
    expect(store.getState()).toMatchObject({
      on: true,
      port: 9000,
      state: 'off',
    });
    await vi.waitFor(() => {
      expect(store.getState()).toEqual({ ...LISTENING, port: 9000 });
    });
    expect(setOsc).toHaveBeenCalledWith({ on: true, port: 9000 });
  });

  it('switched off, forgets the address at once', async () => {
    const { api } = fakeApi(LISTENING);
    const store = createOscStore(api);
    await vi.waitFor(() => {
      expect(store.getState().on).toBe(true);
    });
    store.set({ on: false, port: 8000 });
    expect(store.getState()).toEqual(OSC_OFF);
  });

  it('follows main when the state changes, a busy port included', () => {
    const { api, fromMain } = fakeApi();
    const store = createOscStore(api);
    fromMain({ ...LISTENING, state: 'busy', address: null });
    expect(store.getState()).toMatchObject({ state: 'busy', address: null });
  });

  it('keeps what it shows when main does not answer', async () => {
    const { api, setOsc } = fakeApi();
    setOsc.mockRejectedValue(new Error('gone'));
    const store = createOscStore(api);
    store.set({ on: true, port: 8000 });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().on).toBe(true);
  });

  it('stays off, and does nothing, without a link to main', () => {
    const store = createOscStore();
    store.set({ on: true, port: 8000 });
    expect(store.getState()).toEqual(OSC_OFF);
    expect(store.link).toBeUndefined();
  });
});
