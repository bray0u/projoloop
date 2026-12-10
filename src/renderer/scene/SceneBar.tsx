import {
  createContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Edit } from '../../domain/edits';
import type {
  LayerId,
  Project,
  Scene,
  SceneId,
  SourceId,
} from '../../domain/project';
import type { CommitResult, ProjectStore } from '../../domain/project-store';
import {
  addScene,
  deleteScene,
  duplicateScene,
  renameScene,
} from '../../domain/scene-edits';
import { text } from '../../domain/strings';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { nameFormat } from '../ui/field-formats';
import { pressed } from '../ui/binds';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useScenePicture } from '../pictures/use-scene-pictures';
import type { Selection, SessionStore } from '../app/session-store';
import { ButtonGroup, type GroupAction } from '../ui/ButtonGroup';
import { PlayPauseButton } from '../timeline/PreviewToolbar';
import type { GlobalClock } from '../audio/global-clock';
import { DeleteIcon, DuplicateIcon, RenameIcon } from '../ui/icons';
import { AddTab, Tab, TabList } from '../ui/Tabs';

export const SceneTools = createContext<ReactNode>(null);

export function entrySelection(scene: Scene): Selection | undefined {
  const top = scene.layers.at(-1);
  return top && { kind: 'layer', id: top.id };
}

function showScene(
  store: ProjectStore,
  session: SessionStore,
  id: SceneId | undefined,
): void {
  const found = store
    .getState()
    .project.scenes.find((entry) => entry.id === id);
  if (found) session.selectScene(found.id, entrySelection(found));
}

function added(store: ProjectStore, edit: () => Edit): SceneId | undefined {
  const before = new Set(
    store.getState().project.scenes.map((entry) => entry.id),
  );
  store.commit(edit());
  return store.getState().project.scenes.find((entry) => !before.has(entry.id))
    ?.id;
}

function savedAs(
  typed: string,
  name: string,
  onSave: (name: string) => CommitResult,
): boolean {
  const parsed = nameFormat.parse(typed);
  if (parsed === undefined) return false;
  return parsed === name || onSave(parsed).ok;
}

function Picture({
  pictures,
  id,
}: {
  pictures: ScenePictures | undefined;
  id: SceneId;
}) {
  const url = useScenePicture(pictures, id);
  return url === undefined ? null : <img src={url} alt="" draggable={false} />;
}

export function RenameBox({
  name,
  label = text('scene.name'),
  onSave,
  onDone,
}: {
  name: string;
  label?: string;
  onSave: (name: string) => CommitResult;
  onDone: (byKey: boolean) => void;
}) {
  const [typed, setTyped] = useState(name);
  const [refused, setRefused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const left = useRef(false);
  const leave = (byKey: boolean) => {
    left.current = true;
    onDone(byKey);
  };
  const save = () => savedAs(typed, name, onSave);
  return (
    <span className="scene-rename">
      <input
        ref={input}
        type="text"
        aria-label={label}
        aria-invalid={refused}
        value={typed}
        data-uncommitted=""
        onChange={(event) => {
          setTyped(event.target.value);
          setRefused(false);
        }}
        onBlur={() => {
          if (left.current) return;
          save();
          leave(false);
        }}
        onKeyDown={(event) => {
          if (pressed(event, 'standard.cancel')) leave(true);
          if (!pressed(event, 'standard.confirm')) return;
          if (save()) leave(true);
          else setRefused(true);
        }}
      />
      {refused && (
        <span className="field-problem" role="alert">
          {text('field.name')}
        </span>
      )}
    </span>
  );
}

function Chip({
  scene,
  shown,
  pictures,
  focused,
  onShow,
  onRename,
  renaming,
}: {
  scene: Scene;
  shown: boolean;
  pictures: ScenePictures | undefined;
  focused: boolean;
  onShow: () => void;
  onRename: () => void;
  renaming?: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (shown) button.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  useEffect(() => {
    if (focused) button.current?.focus();
  }, [focused]);
  if (renaming) {
    return (
      <div role="tab" aria-selected={shown} className="tab tab-renaming">
        <Picture pictures={pictures} id={scene.id} />
        {renaming}
      </div>
    );
  }
  return (
    <Tab
      ref={button}
      selected={shown}
      onSelect={onShow}
      onDoubleClick={onRename}
    >
      <Picture pictures={pictures} id={scene.id} />
      <span>{scene.name}</span>
    </Tab>
  );
}

export interface SceneBarProps {
  project: Project;
  scene: Scene;
  store: ProjectStore;
  session: SessionStore;
  newId: () => string;
  pictures: ScenePictures | undefined;
  clock: Pick<GlobalClock, 'position'> | undefined;
  children?: ReactNode;
}

export function SceneBar({
  project,
  scene,
  store,
  session,
  newId,
  pictures,
  clock,
  children,
}: SceneBarProps) {
  const [renaming, setRenaming] = useState<SceneId>();
  const [renamed, setRenamed] = useState<SceneId>();
  const show = (id: SceneId | undefined) => {
    showScene(store, session, id);
  };
  const confirmation = useDeleteConfirmation(store);
  const actions: GroupAction[] = [
    {
      label: text('scene.rename'),
      icon: <RenameIcon />,
      onRun: () => {
        setRenaming(scene.id);
      },
    },
    {
      label: text('scene.duplicate'),
      icon: <DuplicateIcon />,
      onRun: () => {
        show(added(store, () => duplicateScene(scene.id, newId)));
      },
    },
    {
      label: text('scene.delete'),
      icon: <DeleteIcon />,
      danger: true,
      unavailable:
        project.scenes.length < 2 ? text('scene.delete.last') : undefined,
      ...confirmation.deletion({
        doomed: { kind: 'scene', id: scene.id },
        title: text('delete.title', { name: scene.name }),
        confirm: text('delete.confirm'),
        run: () => {
          const index = project.scenes.findIndex(
            (entry) => entry.id === scene.id,
          );
          store.commit(deleteScene(scene.id));
          const { scenes } = store.getState().project;
          show((scenes[index] ?? scenes[index - 1])?.id);
        },
      }),
    },
  ];
  return (
    <>
      {confirmation.dialog}
      <nav className="scene-bar" aria-label={text('scene.scenes')}>
        <TabList
          label={text('scene.scenes')}
          size="large"
          onWheel={(event) => {
            event.currentTarget.scrollLeft += event.deltaY;
          }}
          after={
            <AddTab
              label={text('scene.add')}
              onClick={() => {
                const ids = {
                  scene: newId() as SceneId,
                  layer: newId() as LayerId,
                  source: newId() as SourceId,
                };
                if (!store.commit(addScene(ids)).ok) return;
                show(ids.scene);
                setRenaming(ids.scene);
              }}
            />
          }
        >
          {project.scenes.map((entry) => (
            <Chip
              key={entry.id}
              scene={entry}
              shown={entry.id === scene.id}
              pictures={pictures}
              focused={entry.id === renamed}
              onShow={() => {
                setRenamed(undefined);
                show(entry.id);
              }}
              onRename={() => {
                show(entry.id);
                setRenaming(entry.id);
              }}
              renaming={
                renaming === entry.id && (
                  <RenameBox
                    name={entry.name}
                    onSave={(name) => store.commit(renameScene(entry.id, name))}
                    onDone={(byKey) => {
                      setRenaming(undefined);
                      setRenamed(byKey ? entry.id : undefined);
                    }}
                  />
                )
              }
            />
          ))}
        </TabList>
      </nav>
      <div className="scene-frame">
        <SceneTools.Provider
          value={
            <div className="scene-title">
              <PlayPauseButton scene={scene} session={session} clock={clock} />
              <ButtonGroup
                label={text('scene.actions', { name: scene.name })}
                items={actions}
              />
            </div>
          }
        >
          {children}
        </SceneTools.Provider>
      </div>
    </>
  );
}
