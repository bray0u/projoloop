import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ShaderMarkerApi } from '../domain/bridge';
import type { ShaderHold } from '../runtime/shader-pictures';
import type { RenderClient, ShaderGate } from './render-client';

export interface ShaderGuard {
  held: Pick<
    StoreApi<ShaderHold>,
    'getState' | 'getInitialState' | 'subscribe'
  >;
  runAgain: (sourceIds: readonly string[]) => void;
  check: (fragments: string[]) => Promise<(string | undefined)[]>;
}

export interface ProjectShaders {
  current(): readonly string[] | undefined;
  onOpen(listener: () => void): void;
}

export const isHeld = (held: ShaderHold, sourceId: string): boolean =>
  held.includes(sourceId);

type States = ReturnType<NonNullable<RenderClient['shaders']>['getState']>;

const newlyLost = (states: States, before: States): boolean =>
  Object.entries(states).some(
    ([id, { state }]) => state === 'lost' && before[id]?.state !== 'lost',
  );

const ask = (client: Client, fragments: string[]) =>
  client.checkShaders?.(fragments) ??
  Promise.resolve(fragments.map(() => undefined));

type Client = Pick<RenderClient, 'checkShaders' | 'shaderGate' | 'shaders'>;

function markWriter(
  marker: ShaderMarkerApi,
  wanted: () => boolean,
  onFound: () => void,
): () => Promise<void> {
  let marked = false;
  let writing = marker
    .shadersTrying()
    .catch(() => false)
    .then((found) => {
      marked = found;
      if (found) onFound();
    });
  return () => {
    writing = writing.then(async () => {
      const want = wanted();
      if (want === marked) return;
      await marker.saveShadersTrying(want);
      marked = want;
    });
    return writing;
  };
}

function shaderHolds(gate: ShaderGate | undefined, project: ProjectShaders) {
  const held = createStore<ShaderHold>(() => []);
  let waitingForProject = false;
  let ranAgain = false;

  const hold = (next: ShaderHold) => {
    held.setState(next, true);
    gate?.hold(next);
  };
  const openShaders = () => project.current() ?? [];

  return {
    held,
    wantsMark: () =>
      waitingForProject || (held.getState().length > 0 && !ranAgain),
    markFound: () => {
      if (project.current()) hold(openShaders());
      else waitingForProject = true;
    },
    opened: () => {
      hold(waitingForProject ? openShaders() : []);
      waitingForProject = false;
    },
    lost: () => {
      ranAgain = false;
      hold(openShaders());
    },
    runAgain: (sourceIds: readonly string[]) => {
      const now = held.getState();
      if (now.length === 0) return;
      ranAgain = true;
      hold(now.filter((id) => !sourceIds.includes(id)));
    },
  };
}

export function createShaderGuard(
  client: Client,
  marker: ShaderMarkerApi,
  project: ProjectShaders,
): ShaderGuard {
  const gate = client.shaderGate;
  const holds = shaderHolds(gate, project);
  let unproven: string[] = [];
  let checks = 0;

  const wanted = () => unproven.length > 0 || checks > 0 || holds.wantsMark();
  const sync = markWriter(marker, wanted, holds.markFound);

  project.onOpen(() => {
    holds.opened();
    void sync();
  });

  gate?.setUnprovenListener((keys) => {
    unproven = keys;
    void sync().then(() => {
      if (keys.length > 0) gate.allow(keys);
    });
  });

  client.shaders?.subscribe((states, before) => {
    if (!newlyLost(states, before)) return;
    holds.lost();
    void sync();
  });

  return {
    held: holds.held,
    runAgain: holds.runAgain,
    async check(fragments) {
      checks += 1;
      try {
        await sync();
        return await ask(client, fragments);
      } finally {
        checks -= 1;
        void sync();
      }
    },
  };
}
