import { useState } from 'react';
import { useStore } from 'zustand';
import { editText } from '../../domain/edit-text';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { CloseIcon } from '../ui/icons';
import type { LiveSession, LiveSessions } from './live-sessions';
import { useImpact } from './map-guard';
import { Hint } from '../ui/Hint';
import { RegionHeading } from '../ui/RegionHeading';

function SessionGroup({
  session,
  sessions,
  store,
  outputName,
}: {
  session: LiveSession;
  sessions: LiveSessions;
  store: ProjectStore;
  outputName: string;
}) {
  const undoStack = useStore(store, (state) => state.undoStack);
  const impact = useImpact();
  const values = { output: outputName, number: String(session.id) };
  return (
    <li>
      {impact.dialog}
      <RegionHeading level={4}>
        {text('map.live.session', {
          ...values,
          state: text(
            session.ended === undefined
              ? 'map.live.session.open'
              : 'map.live.session.ended',
          ),
        })}
      </RegionHeading>
      <ul>
        {session.changes.map((change, index) => (
          <li key={index}>
            {text(
              undoStack.includes(change.entry)
                ? 'map.live.change'
                : 'map.live.change.undone',
              { change: editText(change.label), surface: change.surface },
            )}
          </li>
        ))}
      </ul>
      <div className="inspector-actions">
        <Button
          aria-disabled={!sessions.canUndo(session)}
          onClick={() => {
            sessions.undoLast(session);
          }}
        >
          {text('map.live.undo')}
        </Button>
        <Button
          onClick={() => {
            impact.ask({
              title: text('map.live.revert.title', values),
              body: text('map.live.revert.body', values),
              confirm: text('map.live.revert'),
              run: () => {
                store.commit(sessions.revert(session));
              },
            });
          }}
        >
          {text('map.live.revert')}
        </Button>
      </div>
    </li>
  );
}

export function LiveReview({
  store,
  sessions,
}: {
  store: ProjectStore;
  sessions: LiveSessions;
}) {
  const all = useStore(sessions, (state) => state.sessions);
  const outputs = useStore(
    store,
    (state) => state.project.projectionArrangement.outputDestinations,
  );
  const [open, setOpen] = useState(false);
  if (all.length === 0) return null;
  const name = (id: string) =>
    outputs.find((output) => output.id === id)?.name ?? id;
  return (
    <div className="map-live-review">
      <Button
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
        }}
      >
        {text('map.live.review')}
      </Button>
      {open && (
        <Dialog
          title={text('map.live.review.title')}
          className="preflight-dialog"
          small
          onClose={() => {
            setOpen(false);
          }}
        >
          <ul className="incident-list">
            {all.map((session) => (
              <SessionGroup
                key={session.id}
                session={session}
                sessions={sessions}
                store={store}
                outputName={name(session.destinationId)}
              />
            ))}
          </ul>
          {all.every((session) => session.changes.length === 0) && (
            <Hint>{text('map.live.review.none')}</Hint>
          )}
          <div className="dialog-actions">
            <Button
              tone="quiet"
              className="icon-close"
              aria-label={text('map.live.close')}
              data-tip={text('map.live.close')}
              onClick={() => {
                setOpen(false);
              }}
            >
              <CloseIcon />
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
