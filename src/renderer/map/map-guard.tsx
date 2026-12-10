import { createContext, useContext, useState, type ReactNode } from 'react';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import type { LiveSessions } from './live-sessions';
import { Hint } from '../ui/Hint';

export interface MapGuard {
  onAir: boolean;
  live: readonly string[];
  enable(destinationId: string): void;
  lock(destinationId: string): void;
  sessions: LiveSessions | undefined;
}

const OFF_AIR: MapGuard = {
  onAir: false,
  live: [],
  enable: () => undefined,
  lock: () => undefined,
  sessions: undefined,
};

const GuardContext = createContext<MapGuard>(OFF_AIR);

export const MapGuardProvider = GuardContext.Provider;

export function useMapGuard(): MapGuard {
  return useContext(GuardContext);
}

export function canAlign(guard: MapGuard, destinationId: string): boolean {
  return !guard.onAir || guard.live.includes(destinationId);
}

export function Guarded({
  allowed,
  children,
}: {
  allowed: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset className="plain-fieldset" disabled={!allowed}>
      {!allowed && <Hint className="note">{text('map.offair.only')}</Hint>}
      {children}
    </fieldset>
  );
}

export interface Impact {
  title: string;
  body: string;
  confirm: string;
  run: () => void;
}

export function useImpact(): {
  ask: (impact: Impact) => void;
  dialog: ReactNode;
} {
  const guard = useMapGuard();
  const [asking, setAsking] = useState<Impact>();
  const dialog = asking && (
    <Dialog
      title={asking.title}
      className="preflight-dialog"
      small
      onClose={() => {
        setAsking(undefined);
      }}
    >
      <p>{asking.body}</p>
      <div className="dialog-actions">
        <Button
          onClick={() => {
            setAsking(undefined);
          }}
        >
          {text('map.impact.cancel')}
        </Button>
        <Button
          tone="primary"
          onClick={() => {
            asking.run();
            setAsking(undefined);
          }}
        >
          {asking.confirm}
        </Button>
      </div>
    </Dialog>
  );
  return {
    ask(impact) {
      if (guard.onAir) setAsking(impact);
      else impact.run();
    },
    dialog,
  };
}
