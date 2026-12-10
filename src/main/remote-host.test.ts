import { describe, expect, it } from 'vitest';
import type { RemoteStatus } from '../domain/remote';
import { createRemoteHost } from './remote-host';
import type { RemoteServer } from './remote-server';

function setup(
  options: { kept?: boolean; host?: string | undefined; fails?: boolean } = {},
) {
  let kept = options.kept ?? false;
  let listening = false;
  let key = 0;
  let phones = 0;
  const told: RemoteStatus[] = [];
  const server: Pick<
    RemoteServer,
    'start' | 'stop' | 'port' | 'token' | 'renew' | 'phones'
  > = {
    start: () => {
      if (options.fails) return Promise.reject(new Error('no port'));
      listening = true;
      key += 1;
      return Promise.resolve(47820);
    },
    stop: () => {
      listening = false;
      phones = 0;
      return Promise.resolve();
    },
    port: () => (listening ? 47820 : undefined),
    token: () => `key${String(key)}`,
    renew: () => {
      key += 1;
      phones = 0;
    },
    phones: () => phones,
  };
  const host = createRemoteHost({
    server,
    kept: {
      get: () => kept,
      set: (on) => {
        kept = on;
        return Promise.resolve();
      },
    },
    address: () =>
      Promise.resolve('host' in options ? options.host : '192.168.1.20'),
    tell: (status) => told.push(status),
  });
  return {
    host,
    told,
    kept: () => kept,
    listening: () => listening,
    connect: (count: number) => {
      phones = count;
      return host.phonesChanged();
    },
  };
}

describe('Remote in the main process', () => {
  it('is off until asked: nothing listens', async () => {
    const { host, listening } = setup();
    await host.begin();
    expect(listening()).toBe(false);
    expect(await host.status()).toEqual({
      on: false,
      phones: 0,
      address: null,
    });
  });

  it('kept on, it listens when the app starts', async () => {
    const { host, listening } = setup({ kept: true });
    await host.begin();
    expect(listening()).toBe(true);
    expect(await host.status()).toEqual({
      on: true,
      phones: 0,
      address: 'http://192.168.1.20:47820/?t=key1',
    });
  });

  it('switched on, it listens, keeps the choice and says its address', async () => {
    const { host, kept, listening, told } = setup();
    const status = await host.set(true);
    expect(kept()).toBe(true);
    expect(listening()).toBe(true);
    expect(status.address).toBe('http://192.168.1.20:47820/?t=key1');
    expect(told).toEqual([status]);
  });

  it('switched on twice, it keeps its key', async () => {
    const { host } = setup();
    await host.set(true);
    expect((await host.set(true)).address).toContain('key1');
  });

  it('switched off, nothing listens and the choice is kept', async () => {
    const { host, kept, listening } = setup({ kept: true });
    await host.begin();
    const status = await host.set(false);
    expect(status).toEqual({ on: false, phones: 0, address: null });
    expect(kept()).toBe(false);
    expect(listening()).toBe(false);
  });

  it('tells the interface when a phone comes or goes', async () => {
    const { host, told, connect } = setup({ kept: true });
    await host.begin();
    await connect(2);
    expect(told.at(-1)?.phones).toBe(2);
  });

  it('Disconnect all makes a new key', async () => {
    const { host, told, connect } = setup({ kept: true });
    await host.begin();
    await connect(1);
    const status = await host.renew();
    expect(status).toEqual({
      on: true,
      phones: 0,
      address: 'http://192.168.1.20:47820/?t=key2',
    });
    expect(told.at(-1)).toEqual(status);
  });

  it('Disconnect all does nothing while off', async () => {
    const { host } = setup();
    expect(await host.renew()).toEqual({ on: false, phones: 0, address: null });
  });

  it('has no address without a network', async () => {
    const { host } = setup({ kept: true, host: undefined });
    await host.begin();
    expect(await host.status()).toEqual({ on: true, phones: 0, address: null });
  });

  it('stays on with no address when it cannot listen', async () => {
    const { host } = setup({ fails: true });
    expect(await host.set(true)).toEqual({
      on: true,
      phones: 0,
      address: null,
    });
  });
});
