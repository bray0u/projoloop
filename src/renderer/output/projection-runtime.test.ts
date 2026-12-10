import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type {
  Display,
  DisplayApi,
  DisplayAssignment,
} from '../../domain/bridge';
import { addOutput, deleteOutput } from '../../domain/map-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import type { OutputSnapshot } from '../../domain/render-snapshot';
import { sequentialIds } from '../../domain/test-ids';
import { assignmentOf } from './projection-state';
import {
  activityOf,
  createProjectionRuntime,
  type OpenWindow,
} from './projection-runtime';

const projector: Display = {
  id: '202',
  label: 'EPSON PJ',
  width: 1920,
  height: 1080,
  editor: false,
};
const laptop: Display = {
  id: '101',
  label: 'Built-in display',
  width: 1920,
  height: 1200,
  editor: true,
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(
  options: {
    displays?: Display[];
    saved?: (output: string) => Record<string, DisplayAssignment>;
    openFails?: boolean;
  } = {},
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const output = store.getState().project.projectionArrangement
    .outputDestinations[0]!.id as string;
  const saved = options.saved?.(output) ?? {};
  let tell: (displays: Display[]) => void = () => undefined;
  const assigned: [string, DisplayAssignment | null][] = [];
  const api: DisplayApi = {
    displays: () => Promise.resolve(options.displays ?? [laptop, projector]),
    onDisplaysChanged(listener) {
      tell = listener;
      return () => undefined;
    },
    displayAssignments: (ids) =>
      Promise.resolve(
        Object.fromEntries(
          Object.entries(saved).filter(([id]) => ids.includes(id)),
        ),
      ),
    assignDisplay(id, assignment) {
      assigned.push([id, assignment]);
      return Promise.resolve();
    },
  };
  const opened: {
    displayId: string;
    destinationId: string;
    closed: boolean;
    onClosed: () => void;
  }[] = [];
  const openWindow: OpenWindow = (request) => {
    if (options.openFails) return undefined;
    const entry = { ...request, closed: false };
    opened.push(entry);
    return {
      close() {
        entry.closed = true;
      },
    };
  };
  const sent: OutputSnapshot[][] = [];
  const runtime = createProjectionRuntime({
    store,
    api,
    client: { outputs: (outputs) => sent.push(outputs) },
    openWindow,
  });
  const activity = () => activityOf(runtime.getState(), output);
  return {
    store,
    output,
    runtime,
    opened,
    assigned,
    sent,
    activity,
    get tell() {
      return tell;
    },
  };
}

describe('the projection runtime', () => {
  it('opens a project with nothing projecting, though its display is ready', async () => {
    const { runtime, output, opened, activity } = setup({
      saved: (id) => ({ [id]: assignmentOf(projector) }),
    });
    await settle();
    expect(runtime.getState().assignments).toEqual({
      [output]: assignmentOf(projector),
    });
    expect(runtime.problem(output)).toBeUndefined();
    expect(activity()).toBe('inactive');
    expect(opened).toEqual([]);
  });

  it('has no display for an output never assigned on this computer', async () => {
    const { runtime, output } = setup();
    await settle();
    expect(runtime.problem(output)).toBe('unassigned');
  });

  it('assigns a display, saves it on this computer, and projects on it', async () => {
    const { runtime, output, opened, assigned, activity } = setup();
    await settle();
    await runtime.assign(output, projector);
    expect(assigned).toEqual([[output, assignmentOf(projector)]]);
    runtime.activate(output);
    expect(activity()).toBe('active');
    expect(opened.map((entry) => entry.displayId)).toEqual(['202']);
  });

  it('moves a projecting output to the newly chosen display', async () => {
    const { runtime, output, opened, activity } = setup();
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    await runtime.assign(output, laptop);
    expect(opened.map((entry) => [entry.displayId, entry.closed])).toEqual([
      ['202', true],
      ['101', false],
    ]);
    expect(activity()).toBe('active');
  });

  it('moves to a second display of the same model', async () => {
    const twin = { ...projector, id: '303' };
    const { runtime, output, opened } = setup({
      displays: [laptop, projector, twin],
    });
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    await runtime.assign(output, twin);
    expect(opened.map((entry) => [entry.displayId, entry.closed])).toEqual([
      ['202', true],
      ['303', false],
    ]);
  });

  it('leaves the window alone when shown again on the display it uses', async () => {
    const { runtime, output, opened, activity } = setup();
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    await runtime.assign(output, projector);
    runtime.activate(output);
    expect(opened.map((entry) => [entry.displayId, entry.closed])).toEqual([
      ['202', false],
    ]);
    expect(activity()).toBe('active');
  });

  it('keeps a None chosen while main answers with the saved display', async () => {
    const { runtime, output } = setup({
      saved: (id) => ({ [id]: assignmentOf(projector) }),
    });
    void runtime.assign(output, null);
    await settle();
    expect(runtime.getState().assignments[output]).toBeUndefined();
  });

  it('keeps a newer display list over a late first answer', async () => {
    const context = setup();
    context.tell([laptop]);
    await settle();
    expect(context.runtime.getState().displays).toEqual([laptop]);
  });

  it('stops projecting on Deactivate, and says Closed when the window closes by itself', async () => {
    const { runtime, output, opened, activity } = setup();
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    runtime.deactivate(output);
    expect(opened[0]?.closed).toBe(true);
    expect(activity()).toBe('inactive');
    runtime.activate(output);
    opened[1]?.onClosed();
    expect(activity()).toBe('closed');
  });

  it('projects again on the same display after its window was closed', async () => {
    const { runtime, output, opened, activity } = setup();
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    opened[0]?.onClosed();
    expect(runtime.problem(output)).toBeUndefined();
    runtime.activate(output);
    expect(activity()).toBe('active');
    expect(opened.map((entry) => entry.displayId)).toEqual(['202', '202']);
  });

  it('says Failed when the window does not open', async () => {
    const { runtime, output, activity } = setup({ openFails: true });
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    expect(activity()).toBe('failed');
  });

  it('stops when the display disconnects, and waits for review when it returns', async () => {
    const setupResult = setup();
    const { runtime, output, opened, activity } = setupResult;
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    setupResult.tell([laptop]);
    expect(activity()).toBe('disconnected');
    expect(opened[0]?.closed).toBe(true);
    opened[0]?.onClosed();
    expect(activity()).toBe('disconnected');
    expect(runtime.problem(output)).toBe('missing');
    setupResult.tell([laptop, projector]);
    expect(activity()).toBe('review');
    expect(opened).toHaveLength(1);
    runtime.activate(output);
    expect(activity()).toBe('active');
  });

  it('never projects one display from two outputs', async () => {
    const { store, runtime, output } = setup();
    await settle();
    store.commit(
      addOutput(
        '00000000-0000-4000-8000-0000000000a1' as never,
        '00000000-0000-4000-8000-0000000000a2' as never,
      ),
    );
    const second = '00000000-0000-4000-8000-0000000000a1';
    await runtime.assign(output, projector);
    await runtime.assign(second, projector);
    runtime.activate(output);
    expect(runtime.problem(second)).toBe('in-use');
    runtime.activate(second);
    expect(activityOf(runtime.getState(), second)).toBe('inactive');
  });

  it('stops an output deleted from the project', async () => {
    const { store, runtime, output, opened } = setup();
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    store.commit(deleteOutput(output as never));
    expect(opened[0]?.closed).toBe(true);
  });

  it('feeds the outputs with their test pattern and dragged corners to the renderer', async () => {
    const { store, runtime, output, sent } = setup();
    await settle();
    const surface =
      store.getState().project.projectionArrangement.mappingSurfaces[0]!;
    runtime.setPattern(output, 'grid');
    runtime.setDraft({
      surfaceId: surface.id,
      corners: [
        [0.1, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    });
    const last = sent.at(-1)?.[0];
    expect(last?.pattern).toBe('grid');
    expect(last?.surfaces[0]?.corners[0]).toEqual([0.1, 0]);
    runtime.setPattern(output, undefined);
    expect(sent.at(-1)?.[0]?.pattern).toBeUndefined();
  });

  it('drops answers from main that arrive after the project closed', async () => {
    const { runtime, sent } = setup({
      saved: (id) => ({ [id]: assignmentOf(projector) }),
    });
    const before = sent.length;
    runtime.dispose();
    await settle();
    expect(runtime.getState().displays).toEqual([]);
    expect(runtime.getState().assignments).toEqual({});
    expect(sent).toHaveLength(before);
  });

  it('closes every window when the project closes', async () => {
    const { runtime, output, opened } = setup();
    await settle();
    await runtime.assign(output, projector);
    runtime.activate(output);
    runtime.dispose();
    expect(opened[0]?.closed).toBe(true);
  });
});

describe('the running show on the outputs', () => {
  it('sends the outputs again when a fade ends, without it', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const { project } = store.getState();
    const surface = project.projectionArrangement.mappingSurfaces[0]!.id;
    const scene = project.scenes[0]!.id;
    const fade = {
      id: 'fade-1',
      from: null,
      kind: 'blend' as const,
      clock: 'beats' as const,
      start: 0,
      length: 1,
      split: 0,
    };
    const show = createStore(() => ({
      picks: new Map<string, string | null>([[surface, scene]]),
      fades: new Map([[surface as string, fade]]),
      blackout: false,
    }));
    const sent: OutputSnapshot[][] = [];
    createProjectionRuntime({
      store,
      api: {
        displays: () => Promise.resolve([]),
        onDisplaysChanged: () => () => undefined,
        displayAssignments: () => Promise.resolve({}),
        assignDisplay: () => Promise.resolve(),
      },
      client: { outputs: (outputs) => sent.push(outputs) },
      openWindow: () => undefined,
      show,
    });
    const shown = () => sent.at(-1)?.[0]?.surfaces[0];
    expect(shown()?.fade?.id).toBe('fade-1');
    show.setState({ fades: new Map() });
    expect(shown()?.fade).toBeUndefined();
    expect(shown()?.routes).toEqual([{ key: scene, opacity: 1 }]);
  });
});
