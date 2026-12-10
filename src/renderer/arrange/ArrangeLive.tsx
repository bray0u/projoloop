import { useState } from 'react';
import { useStore } from 'zustand';
import type { Arrangement } from '../../domain/arrangements';
import { editText } from '../../domain/edit-text';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import type { ArrangeLive, ArrangeSession } from './arrange-live';
import { Hint } from '../ui/Hint';
import { RegionHeading } from '../ui/RegionHeading';

function SessionGroup({
  session,
  live,
  store,
  name,
}: {
  session: ArrangeSession;
  live: ArrangeLive;
  store: ProjectStore;
  name: string;
}) {
  const undoStack = useStore(store, (state) => state.undoStack);
  return (
    <li>
      <RegionHeading level={4}>
        {text('arrange.live.session', {
          name,
          number: String(session.id),
          state: text(
            session.ended
              ? 'arrange.live.session.ended'
              : 'arrange.live.session.open',
          ),
        })}
      </RegionHeading>
      <ul>
        {session.changes.map((change, index) => (
          <li key={index}>
            {text(
              undoStack.includes(change.entry)
                ? 'arrange.live.change'
                : 'arrange.live.change.undone',
              { change: editText(change.label) },
            )}
          </li>
        ))}
      </ul>
      <div className="inspector-actions">
        <Button
          aria-disabled={!live.canUndo(session)}
          onClick={() => {
            live.undoLast(session);
          }}
        >
          {text('arrange.live.undo')}
        </Button>
        <Button
          onClick={() => {
            store.commit(live.revert(session));
          }}
        >
          {text('arrange.live.revert')}
        </Button>
      </div>
    </li>
  );
}

function Review({
  live,
  store,
  onClose,
}: {
  live: ArrangeLive;
  store: ProjectStore;
  onClose: () => void;
}) {
  const sessions = useStore(live, (state) => state.sessions);
  const arrangements = useStore(store, (state) => state.project.arrangements);
  const name = (id: string) =>
    arrangements.find((entry) => entry.id === id)?.name ?? '?';
  return (
    <Dialog
      title={text('arrange.live.review.title')}
      className="preflight-dialog"
      small
      onClose={onClose}
    >
      <ul className="incident-list">
        {sessions.map((session) => (
          <SessionGroup
            key={session.id}
            session={session}
            live={live}
            store={store}
            name={name(session.arrangementId)}
          />
        ))}
      </ul>
      {sessions.every((session) => session.changes.length === 0) && (
        <Hint>{text('arrange.live.none')}</Hint>
      )}
    </Dialog>
  );
}

export function LiveControls({
  arrangement,
  liveOn,
  live,
  store,
  onLive,
}: {
  arrangement: Arrangement;
  liveOn: string | undefined;
  live: ArrangeLive;
  store: ProjectStore;
  onLive: (id: string | undefined) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const values = { name: arrangement.name };
  const review = (
    <>
      <Button
        onClick={() => {
          setReviewing(true);
        }}
      >
        {text('arrange.live.review')}
      </Button>
      {reviewing && (
        <Review
          live={live}
          store={store}
          onClose={() => {
            setReviewing(false);
          }}
        />
      )}
    </>
  );
  const on = liveOn === arrangement.id;
  return (
    <>
      {on && (
        <span className="live-edit-badge">{text('arrange.live.badge')}</span>
      )}
      <Button
        onClick={() => {
          if (on) onLive(undefined);
          else setAsking(true);
        }}
      >
        {text(on ? 'arrange.live.lock' : 'arrange.live.enable')}
      </Button>
      {(on || live.getState().sessions.length > 0) && review}
      {asking && (
        <Dialog
          title={text('arrange.live.title', values)}
          className="preflight-dialog"
          small
          onClose={() => {
            setAsking(false);
          }}
        >
          <p>{text('arrange.live.body', values)}</p>
          <div className="dialog-actions">
            <Button
              onClick={() => {
                setAsking(false);
              }}
            >
              {text('arrange.live.cancel')}
            </Button>
            <Button
              tone="primary"
              onClick={() => {
                onLive(arrangement.id);
                setAsking(false);
              }}
            >
              {text('arrange.live.confirm')}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
