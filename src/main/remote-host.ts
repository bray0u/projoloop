import type { RemoteStatus } from '../domain/remote';
import { remoteAddress } from './remote-address';
import type { RemoteServer } from './remote-server';

export function createRemoteHost(options: {
  server: Pick<
    RemoteServer,
    'start' | 'stop' | 'port' | 'token' | 'renew' | 'phones'
  >;
  kept: { get: () => boolean; set: (on: boolean) => Promise<void> };
  address: () => Promise<string | undefined>;
  tell: (status: RemoteStatus) => void;
}) {
  const { server, kept, tell } = options;

  const status = async (): Promise<RemoteStatus> => {
    const port = server.port();
    const host = port === undefined ? undefined : await options.address();
    return {
      on: kept.get(),
      phones: server.phones(),
      address:
        host === undefined || port === undefined
          ? null
          : remoteAddress(host, port, server.token()),
    };
  };
  const told = async () => {
    const now = await status();
    tell(now);
    return now;
  };
  const listen = async () => {
    if (server.port() === undefined)
      await server.start().catch(() => undefined);
  };

  return {
    status,
    async begin(): Promise<void> {
      if (kept.get()) await listen();
    },
    async set(on: boolean): Promise<RemoteStatus> {
      await kept.set(on);
      if (on) await listen();
      else await server.stop();
      return told();
    },
    async renew(): Promise<RemoteStatus> {
      if (server.port() !== undefined) server.renew();
      return told();
    },
    phonesChanged: told,
    stop: () => server.stop(),
  };
}
