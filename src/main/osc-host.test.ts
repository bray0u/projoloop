import { describe, expect, it } from 'vitest';
import { OSC_DEFAULT, type OscSettings, type OscStatus } from '../domain/osc';
import { createOscHost } from './osc-host';

function setup(options: { saved?: OscSettings; free?: boolean } = {}) {
  let saved = options.saved ?? OSC_DEFAULT;
  const started: number[] = [];
  let stops = 0;
  const told: OscStatus[] = [];
  const server = {
    start: (port: number) => {
      started.push(port);
      return Promise.resolve<'listening' | 'busy'>(
        options.free === false ? 'busy' : 'listening',
      );
    },
    stop: () => {
      stops++;
      return Promise.resolve();
    },
  } as const;
  const host = createOscHost({
    server,
    kept: {
      get: () => saved,
      set: (settings) => {
        saved = settings;
        return Promise.resolve();
      },
    },
    address: () => Promise.resolve('192.168.1.20'),
    tell: (status) => told.push(status),
  });
  return { host, started, told, stops: () => stops, saved: () => saved };
}

describe('the OSC switch', () => {
  it('is off, and listens to nothing, by default', async () => {
    const { host, started } = setup();
    await host.begin();
    expect(started).toEqual([]);
    expect(await host.status()).toEqual({
      on: false,
      port: 8000,
      state: 'off',
      address: null,
    });
  });

  it('listens at the start when it was left on, and says where', async () => {
    const { host, started } = setup({ saved: { on: true, port: 9100 } });
    await host.begin();
    expect(started).toEqual([9100]);
    expect(await host.status()).toEqual({
      on: true,
      port: 9100,
      state: 'listening',
      address: '192.168.1.20',
    });
  });

  it('turns on and off, keeps the choice, and tells the windows', async () => {
    const { host, started, told, stops, saved } = setup();
    const on = await host.set({ on: true, port: 8000 });
    expect(on).toMatchObject({ on: true, state: 'listening' });
    expect(saved()).toEqual({ on: true, port: 8000 });
    expect(started).toEqual([8000]);
    const off = await host.set({ on: false, port: 8000 });
    expect(off).toMatchObject({ on: false, state: 'off', address: null });
    expect(stops()).toBe(1);
    expect(told.map((status) => status.state)).toEqual(['listening', 'off']);
  });

  it('moves to a new port while on', async () => {
    const { host, started } = setup();
    await host.set({ on: true, port: 8000 });
    await host.set({ on: true, port: 8001 });
    expect(started).toEqual([8000, 8001]);
  });

  it('says busy, with no address, when the port is taken', async () => {
    const { host } = setup({ free: false });
    expect(await host.set({ on: true, port: 8000 })).toEqual({
      on: true,
      port: 8000,
      state: 'busy',
      address: null,
    });
  });

  it('says busy, with no address, when it starts busy', async () => {
    const { host } = setup({ saved: { on: true, port: 8000 }, free: false });
    await host.begin();
    expect((await host.status()).state).toBe('busy');
  });
});
