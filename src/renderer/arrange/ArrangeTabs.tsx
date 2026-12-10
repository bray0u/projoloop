import { useStore } from 'zustand';
import {
  addArrangement,
  renameArrangement,
} from '../../domain/arrangement-edits';
import type { ArrangementId } from '../../domain/arrangements';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { RenameBox } from '../scene/SceneBar';
import { AddTab, Tab, TabList } from '../ui/Tabs';
import { openArrangement, type ArrangeSessionStore } from './arrange-session';

export function addAndOpen(
  store: ProjectStore,
  session: ArrangeSessionStore,
  onRename: (id: string) => void,
): void {
  const id = crypto.randomUUID() as ArrangementId;
  if (!store.commit(addArrangement(id)).ok) return;
  session.setState({ open: id, clips: [], cursor: 0 });
  onRename(id);
}

export function ArrangeTabs({
  store,
  session,
  renaming,
  onRename,
  locked,
}: {
  store: ProjectStore;
  session: ArrangeSessionStore;
  renaming: string | undefined;
  onRename: (id: string | undefined) => void;
  locked: boolean;
}) {
  const arrangements = useStore(store, (state) => state.project.arrangements);
  const open = useStore(session, (state) => state.open);
  const shown = openArrangement(arrangements, open);
  return (
    <TabList
      label={text('arrange.tabs')}
      size="small"
      onWheel={(event) => {
        event.currentTarget.scrollLeft += event.deltaY;
      }}
      after={
        <AddTab
          label={text('arrange.add')}
          aria-disabled={locked}
          onClick={() => {
            if (!locked) addAndOpen(store, session, onRename);
          }}
        />
      }
    >
      {arrangements.map((entry) =>
        entry.id === renaming ? (
          <div
            key={entry.id}
            role="tab"
            aria-selected={entry === shown}
            className="tab tab-renaming"
          >
            <RenameBox
              name={entry.name}
              label={text('arrange.name')}
              onSave={(name) => store.commit(renameArrangement(entry.id, name))}
              onDone={() => {
                onRename(undefined);
              }}
            />
          </div>
        ) : (
          <Tab
            key={entry.id}
            selected={entry === shown}
            onSelect={() => {
              session.setState({ open: entry.id, clips: [], cursor: 0 });
            }}
            onDoubleClick={() => {
              if (!locked) onRename(entry.id);
            }}
          >
            <span>{entry.name}</span>
          </Tab>
        ),
      )}
    </TabList>
  );
}
