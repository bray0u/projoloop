import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  createAutosave,
  settleBeforeClose,
  type Autosave,
} from '../../domain/autosave';
import type {
  FileCommand,
  AudioApi,
  BackupApi,
  ControllerApi,
  DisplayApi,
  LutApi,
  MediaApi,
  OpenResult,
  ProjectMenuApi,
  ProjectPlace,
  ProjoloopApi,
  RecordApi,
  ScenePicturesApi,
} from '../../domain/bridge';
import {
  createProjectStore,
  type ProjectLimits,
  type ProjectStore,
} from '../../domain/project-store';
import { laterBy } from '../display-frames';
import { connectHistory } from './history-controls';
import { createFirstFocus, type FirstFocus } from './first-focus';
import { createSessionStore, type SessionStore } from './session-store';

export interface OpenProjectView {
  name: string;
  store: ProjectStore;
  session: SessionStore;
  autosave: Autosave;
  media: MediaApi;
  luts: LutApi;
  audio: AudioApi;
  controllers: ControllerApi;
  displays: DisplayApi;
  pictures: ScenePicturesApi;
  records: RecordApi;
  backups: BackupApi;
  menu: ProjectMenuApi;
  firstFocus: FirstFocus;
  leaving: Leaving;
}

export interface Leaving {
  add(finish: () => Promise<void>): () => void;
  finish(): Promise<void>;
}

export function createLeaving(): Leaving {
  const finishes = new Set<() => Promise<void>>();
  return {
    add(finish) {
      finishes.add(finish);
      return () => {
        finishes.delete(finish);
      };
    },
    async finish() {
      await Promise.all([...finishes].map((finish) => finish()));
    },
  };
}

export interface OpenProblem {
  name: string;
  reasons: string[];
}

export interface AppState {
  project: OpenProjectView | undefined;
  problem: OpenProblem | undefined;
  newForm: boolean;
  restoring: boolean;
}

export type PlaceApi = Pick<
  ProjoloopApi,
  'placeStart' | 'checkPlace' | 'chooseLocation'
>;

export interface AppController extends Pick<
  StoreApi<AppState>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  run(command: FileCommand): Promise<void>;
  openRecent(folder: string): Promise<void>;
  dismissProblem(): void;
  createProject(place: ProjectPlace): Promise<void>;
  closeNewForm(): void;
  closeRestore(): void;
  places: PlaceApi;
}

function openProjectView(
  opened: Extract<OpenResult, { kind: 'opened' }>,
  api: ProjoloopApi,
  created: boolean,
  limits: ProjectLimits | undefined,
): OpenProjectView {
  const store = createProjectStore(opened.project, limits);
  const first = opened.project.scenes[0]?.layers[0];
  const session = createSessionStore(
    first && {
      kind: 'layer',
      id: first.id,
      tab: created ? 'source' : undefined,
    },
  );
  const autosave = createAutosave(
    store,
    (project) => api.saveProject(project),
    laterBy,
  );
  return {
    name: opened.name,
    store,
    session,
    autosave,
    media: api,
    luts: api,
    audio: api,
    controllers: api,
    displays: api,
    pictures: api,
    records: api,
    backups: api,
    menu: api,
    leaving: createLeaving(),
    firstFocus: createFirstFocus(created ? 'change-source' : undefined),
  };
}

async function finishLeaving(
  project: OpenProjectView | undefined,
): Promise<void> {
  await project?.leaving.finish();
}

export function createAppController(
  api: ProjoloopApi,
  keys: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  limits?: ProjectLimits,
): AppController {
  const state = createStore<AppState>(() => ({
    project: undefined,
    problem: undefined,
    newForm: false,
    restoring: false,
  }));
  let disconnect: () => void = () => undefined;

  async function settle(): Promise<boolean> {
    const project = state.getState().project;
    return (
      !project ||
      settleBeforeClose(project.autosave, (reason) => api.confirmClose(reason))
    );
  }

  function leaveProject(): void {
    state.getState().project?.autosave.stop();
    disconnect();
    api.showHistory({ undo: null, redo: null });
  }

  function show(
    opened: Extract<OpenResult, { kind: 'opened' }>,
    created: boolean,
  ): void {
    leaveProject();
    const project = openProjectView(opened, api, created, limits);
    disconnect = connectHistory(project.store, api, keys);
    state.setState({ project, problem: undefined, restoring: false });
  }

  async function open(
    ask: () => Promise<OpenResult>,
    created = false,
  ): Promise<void> {
    if (!(await settle())) return;
    const result = await ask();
    if (result.kind === 'opened') {
      await finishLeaving(state.getState().project);
      show(result, created);
    }
    if (result.kind === 'failed') {
      state.setState({
        problem: { name: result.name, reasons: result.reasons },
      });
    }
  }

  async function close(): Promise<void> {
    if (!(await settle())) return;
    await finishLeaving(state.getState().project);
    leaveProject();
    state.setState({ project: undefined });
    await api.closeProject();
  }

  const commands: Record<FileCommand, () => Promise<unknown>> = {
    new: async () => {
      if (await settle()) state.setState({ newForm: true });
    },
    open: () => open(() => api.openProject()),
    save: async () => state.getState().project?.autosave.save(),
    restore: () => {
      state.setState({ restoring: state.getState().project !== undefined });
      return Promise.resolve();
    },
    close,
    quit: close,
  };

  let queue = Promise.resolve();
  function inTurn(task: () => Promise<unknown>): Promise<void> {
    const next = queue.then(async () => {
      await task();
    });
    queue = next.catch(() => undefined);
    return next;
  }
  return {
    getState: state.getState,
    getInitialState: state.getInitialState,
    subscribe: state.subscribe,
    run: (command) => inTurn(commands[command]),
    openRecent: (folder) => inTurn(() => open(() => api.openRecent(folder))),
    dismissProblem() {
      state.setState({ problem: undefined });
    },
    createProject: (place) =>
      inTurn(() => {
        state.setState({ newForm: false });
        return open(() => api.newProject(place), true);
      }),
    closeNewForm() {
      state.setState({ newForm: false });
    },
    closeRestore() {
      state.setState({ restoring: false });
    },
    places: api,
  };
}
