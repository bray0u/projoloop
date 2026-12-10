import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { LiveControls } from '../arrange/ArrangeLive';
import { Stage } from '../arrange/Stage';
import { StageBand } from '../arrange/StageBand';
import type { ColumnsStore } from '../app/columns-store';
import { createArrangeLive, type ArrangeLive } from '../arrange/arrange-live';
import {
  openArrangement,
  type ArrangeSessionStore,
} from '../arrange/arrange-session';
import { ArrangeView } from '../arrange/ArrangeView';
import { ArrangePlay, ArrangePlayhead } from './ArrangePlay';
import type { ShowServices } from './services';

export interface LiveArrange {
  on: string | undefined;
  sessions: ArrangeLive;
}

export function useArrangeLive(
  services: ShowServices,
  active: boolean,
): LiveArrange {
  const on = useStore(services.run, (state) => state.liveArrange);
  const [sessions] = useState(() => createArrangeLive(services.store));
  useEffect(
    () => () => {
      sessions.dispose();
    },
    [sessions],
  );
  useEffect(() => {
    sessions.authorize(on);
  }, [sessions, on]);
  useEffect(() => {
    if (!active) services.run.setLiveArrange(undefined);
  }, [active, services.run]);
  return { on, sessions };
}

export function useEditable(
  services: ShowServices,
  arrange: ArrangeSessionStore,
  live: string | undefined,
): boolean {
  const onAir = useStore(services.run, (state) => state.onAir);
  const locked = useStore(services.run, (state) => state.editing === 'locked');
  const arrangements = useStore(
    services.store,
    (state) => state.project.arrangements,
  );
  const open = useStore(arrange, (state) => state.open);
  const id = openArrangement(arrangements, open)?.id;
  if (locked) return false;
  return !onAir || (id !== undefined && live === id);
}

export function RunStage({
  services,
  arrange,
  editable,
  locked,
  columns,
  shown,
  held,
}: {
  services: ShowServices;
  arrange: ArrangeSessionStore;
  editable: boolean;
  locked: boolean;
  held?: { scenes: Map<string, string | null> | undefined } | undefined;
  columns: ColumnsStore;
  shown: boolean;
}) {
  const arrangements = useStore(
    services.store,
    (state) => state.project.arrangements,
  );
  const open = useStore(arrange, (state) => state.open);
  const arrangement =
    held || locked ? undefined : openArrangement(arrangements, open);
  return (
    <StageBand columns={columns}>
      <Stage
        store={services.store}
        session={arrange}
        pictures={services.pictures}
        arrangement={arrangement}
        held={locked ? undefined : held?.scenes}
        editable={editable}
        locked={locked}
        played={
          arrangement &&
          (() => services.run.arrangements.played(arrangement.id))
        }
        live={{
          client: services.client,
          run: services.run,
          playing: services.run.arrangements.state,
          scenes: services.stageScenes,
          shown,
        }}
      />
    </StageBand>
  );
}

export function RunTimeline({
  services,
  arrange,
  live,
  editable,
  onRename,
}: {
  services: ShowServices;
  arrange: ArrangeSessionStore;
  live: LiveArrange;
  editable: boolean;
  onRename: (id: string | undefined) => void;
}) {
  const onAir = useStore(services.run, (state) => state.onAir);
  return (
    <ArrangeView
      parts={{
        store: services.store,
        session: arrange,
        pictures: services.pictures,
        bpm: () => services.clock.status.getState().bpm,
        onAir,
        editable,
        onRename,
        live: (arrangement) =>
          onAir && (
            <LiveControls
              arrangement={arrangement}
              liveOn={live.on}
              live={live.sessions}
              store={services.store}
              onLive={(id) => {
                services.run.setLiveArrange(id);
              }}
            />
          ),
        play: (arrangement) => (
          <ArrangePlay
            services={services}
            session={arrange}
            arrangement={arrangement}
          />
        ),
        playhead: (arrangement, view) => (
          <ArrangePlayhead
            services={services}
            arrangement={arrangement}
            view={view}
          />
        ),
      }}
    />
  );
}
