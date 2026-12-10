import type { OscSettings, OscState, OscStatus } from '../domain/osc';

export function createOscHost(options: {
  server: {
    start: (port: number) => Promise<'listening' | 'busy'>;
    stop: () => Promise<void>;
  };
  kept: {
    get: () => OscSettings;
    set: (settings: OscSettings) => Promise<void>;
  };
  address: () => Promise<string | undefined>;
  tell: (status: OscStatus) => void;
}) {
  const { server, kept, tell } = options;
  let state: OscState = 'off';

  const status = async (): Promise<OscStatus> => ({
    ...kept.get(),
    state,
    address: state === 'listening' ? ((await options.address()) ?? null) : null,
  });
  const told = async () => {
    const now = await status();
    tell(now);
    return now;
  };
  const apply = async (settings: OscSettings) => {
    if (settings.on) {
      state = await server.start(settings.port);
      return;
    }
    await server.stop();
    state = 'off';
  };

  return {
    status,
    async begin(): Promise<void> {
      await apply(kept.get());
    },
    async set(settings: OscSettings): Promise<OscStatus> {
      await kept.set(settings);
      await apply(settings);
      return told();
    },
    stop: () => server.stop(),
  };
}
