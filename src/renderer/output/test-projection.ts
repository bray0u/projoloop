import type {
  Display,
  DisplayApi,
  DisplayAssignment,
} from '../../domain/bridge';
import type { ProjectStore } from '../../domain/project-store';
import type { RenderClient } from '../render-client';
import {
  createProjectionRuntime,
  type OpenWindow,
  type ShowFeed,
} from './projection-runtime';

export const laptop: Display = {
  id: '101',
  label: 'Built-in display',
  width: 1920,
  height: 1200,
  editor: true,
};

export const projector: Display = {
  id: '202',
  label: 'EPSON PJ',
  width: 1920,
  height: 1080,
  editor: false,
};

export function fakeProjection(
  store: ProjectStore,
  client: Pick<RenderClient, 'outputs'>,
  options: {
    displays?: Display[];
    openFails?: boolean;
    show?: ShowFeed;
  } = {},
) {
  let tell: (displays: Display[]) => void = () => undefined;
  const saved: Record<string, DisplayAssignment> = {};
  const api: DisplayApi = {
    displays: () => Promise.resolve(options.displays ?? [laptop, projector]),
    onDisplaysChanged(listener) {
      tell = listener;
      return () => undefined;
    },
    displayAssignments: (ids) =>
      Promise.resolve(
        Object.fromEntries(
          ids.flatMap((id) => (saved[id] ? [[id, saved[id]]] : [])),
        ),
      ),
    assignDisplay(id, assignment) {
      if (assignment) saved[id] = assignment;
      else Reflect.deleteProperty(saved, id);
      return Promise.resolve();
    },
  };
  const windows: {
    displayId: string;
    destinationId: string;
    closed: boolean;
    onClosed: () => void;
  }[] = [];
  const openWindow: OpenWindow = (request) => {
    if (options.openFails) return undefined;
    const entry = { ...request, closed: false };
    windows.push(entry);
    return {
      close() {
        entry.closed = true;
      },
    };
  };
  const runtime = createProjectionRuntime({
    store,
    api,
    client,
    openWindow,
    show: options.show,
  });
  return {
    runtime,
    windows,
    saved,
    displaysChange: (displays: Display[]) => {
      tell(displays);
    },
    closeFromOutside: (destinationId: string) => {
      const open = windows.findLast(
        (entry) => entry.destinationId === destinationId && !entry.closed,
      );
      if (!open) throw new Error(`No open window for ${destinationId}.`);
      open.closed = true;
      open.onClosed();
    },
  };
}
