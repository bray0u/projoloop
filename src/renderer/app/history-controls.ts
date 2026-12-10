import type {
  HistoryCommand,
  HistoryMenuState,
  ProjoloopApi,
} from '../../domain/bridge';
import type { AppKeyId } from '../../domain/app-keys';
import { keysOf, pressedIn } from '../ui/binds';
import {
  historyMenuState,
  type ProjectStore,
} from '../../domain/project-store';

const HISTORY_KEYS = {
  'app.undo': 'undo',
  'app.redo': 'redo',
} as const satisfies Partial<Record<AppKeyId, HistoryCommand>>;

const HISTORY_IDS = keysOf(HISTORY_KEYS);

export function historyKey(
  event: Parameters<typeof pressedIn>[0],
): HistoryCommand | undefined {
  const found = pressedIn(event, HISTORY_IDS);
  return found && HISTORY_KEYS[found.id];
}

function holdsUncommittedText(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && 'uncommitted' in target.dataset;
}

export function connectHistory(
  store: ProjectStore,
  api: Pick<ProjoloopApi, 'showHistory' | 'onHistoryCommand'>,
  keys: Pick<Window, 'addEventListener' | 'removeEventListener'>,
): () => void {
  const run = (command: HistoryCommand) => {
    store[command]();
  };

  let shown: HistoryMenuState | undefined;
  const show = () => {
    const next = historyMenuState(store.getState());
    if (next.undo === shown?.undo && next.redo === shown.redo) return;
    shown = next;
    api.showHistory(next);
  };
  show();

  const onKey = (event: KeyboardEvent) => {
    const command = historyKey(event);
    if (!command || holdsUncommittedText(event.target)) return;
    event.preventDefault();
    run(command);
  };
  keys.addEventListener('keydown', onKey);

  const stops = [
    store.subscribe(show),
    api.onHistoryCommand(run),
    () => {
      keys.removeEventListener('keydown', onKey);
    },
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
