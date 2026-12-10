import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecordApi, RecordWritten } from '../../domain/bridge';
import { duplicateOutput } from '../../domain/map-edits';
import {
  createProjectStore,
  type ProjectStore,
} from '../../domain/project-store';
import type { RecordNews } from '../../runtime/render-protocol';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { createRecorder, type Recorder } from '../output/record-runtime';
import { RecorderProvider } from '../output/recorder-context';
import { fakeProjection, projector } from '../output/test-projection';
import type { RecordPort, RenderClient } from '../render-client';
import { createRunRuntime, type RunRuntime } from '../run/run-runtime';
import { fakeClient, newProject } from '../test-kit';
import { MapGuardProvider } from './map-guard';
import { MapView } from './MapView';
import { useMapGuardValue } from './use-map-guard';

class QuietObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

let clock = 0;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietObserver);
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const settle = () =>
  act(async () => {
    for (let step = 0; step < 5; step++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });

function GuardedMap(props: {
  store: ProjectStore;
  run: RunRuntime;
  projection: ProjectionRuntime;
  client: RenderClient;
  recorder: Recorder;
}) {
  const guard = useMapGuardValue({ ...props, inMap: true });
  return (
    <MapGuardProvider value={guard}>
      <RecorderProvider value={props.recorder}>
        <MapView
          store={props.store}
          runtime={props.projection}
          client={props.client}
        />
      </RecorderProvider>
    </MapGuardProvider>
  );
}

async function setup({
  projecting = true,
  written = { ok: true },
}: { projecting?: boolean; written?: RecordWritten } = {}) {
  const store = createProjectStore(newProject());
  const client = fakeClient();
  const run = createRunRuntime({
    store,
    position: () => 0,
    frame: () => () => undefined,
  });
  const fake = fakeProjection(store, client.client, {
    displays: [projector],
    show: run,
  });
  const output = store.getState().project.projectionArrangement
    .outputDestinations[0]!.id as string;
  await fake.runtime.assign(output, projector);
  if (projecting) fake.runtime.activate(output);
  const posted: string[] = [];
  let hear: (news: RecordNews) => void = () => undefined;
  const port: RecordPort = {
    start(id, listener) {
      posted.push(`start ${id}`);
      hear = listener;
    },
    stop() {
      posted.push('stop');
    },
  };
  const calls: string[] = [];
  const api: RecordApi = {
    chooseRecordFile(name, file) {
      calls.push(`choose ${name} | ${file}`);
      return Promise.resolve({ kind: 'chosen', id: 'rec-1' });
    },
    writeRecord() {
      calls.push('write');
      return Promise.resolve(written);
    },
    finishRecord() {
      calls.push('finish');
      return Promise.resolve(written);
    },
  };
  const recorder = createRecorder({
    port,
    api,
    projection: fake.runtime,
    names: (id) => {
      const found = store
        .getState()
        .project.projectionArrangement.outputDestinations.find(
          (entry) => entry.id === id,
        );
      return found && { project: 'Show', output: found.name };
    },
    now: () => performance.now(),
    date: () => new Date(2026, 11, 7, 21, 5),
  });
  render(
    <GuardedMap
      store={store}
      run={run}
      projection={fake.runtime}
      client={client.client}
      recorder={recorder}
    />,
  );
  await settle();
  const toolbar = () => screen.getByRole('group', { name: 'Output 1' });
  const say = (news: RecordNews) => {
    act(() => {
      hear(news);
    });
  };
  const record = async () => {
    fireEvent.click(
      within(toolbar()).getByRole('button', { name: /^Record…$/ }),
    );
    await settle();
    say({ type: 'record-started' });
  };
  return {
    store,
    run,
    fake,
    output,
    recorder,
    toolbar,
    posted,
    calls,
    say,
    record,
  };
}

describe('the Record button in Map’s toolbar', () => {
  it('waits for projecting, and says so (A)', async () => {
    const { toolbar, calls } = await setup({ projecting: false });
    const button = within(toolbar()).getByRole('button', { name: 'Record…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Start projecting first.');
    fireEvent.click(button);
    await settle();
    expect(calls).toEqual([]);
  });

  it('opens the save window with the file’s name, then records (B, C)', async () => {
    const { toolbar, calls, posted, output } = await setup();
    const button = within(toolbar()).getByRole('button', { name: 'Record…' });
    expect(button).toHaveAttribute('aria-disabled', 'false');
    expect(button).toHaveAttribute('data-tip', 'Record this output to a file');
    fireEvent.click(button);
    await settle();
    expect(calls).toEqual([
      'choose Output 1 | Show · Output 1 2026-12-07 21-05.mp4',
    ]);
    expect(posted).toEqual([`start ${output}`]);
  });

  it('shows the lit dot and the running time, and one click stops (D)', async () => {
    const { toolbar, record, posted, say, calls } = await setup();
    await record();
    clock = 754_000;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    const button = within(toolbar()).getByRole('button', {
      name: 'Recording, 0:12:34',
    });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAttribute('data-tip', 'Stop recording');
    expect(button.querySelector('.record-dot.lit')).not.toBeNull();
    fireEvent.click(button);
    expect(posted.at(-1)).toBe('stop');
    say({ type: 'record-ended', ms: 754_000, failed: false });
    await settle();
    expect(calls.at(-1)).toBe('finish');
    expect(
      within(toolbar()).getByRole('button', { name: 'Record…' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('waits on another output while one records (E)', async () => {
    const { store, output, record } = await setup();
    act(() => {
      store.commit(
        duplicateOutput(
          output as never,
          '00000000-0000-4000-8000-0000000000f2' as never,
          ['00000000-0000-4000-8000-0000000000f3' as never],
        ),
      );
    });
    await settle();
    await record();
    const tree = screen.getByRole('navigation', { name: 'Outputs' });
    fireEvent.click(
      within(tree).getByRole('button', { name: /^Output 1 copy/ }),
    );
    await settle();
    const other = screen.getByRole('group', { name: 'Output 1 copy' });
    const button = within(other).getByRole('button', { name: 'Record…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Recording Output 1.');
  });

  it('shows the recorded output when the header’s mark asks (G)', async () => {
    const { store, output, record, recorder } = await setup();
    act(() => {
      store.commit(
        duplicateOutput(
          output as never,
          '00000000-0000-4000-8000-0000000000f2' as never,
          ['00000000-0000-4000-8000-0000000000f3' as never],
        ),
      );
    });
    await settle();
    await record();
    const tree = screen.getByRole('navigation', { name: 'Outputs' });
    fireEvent.click(
      within(tree).getByRole('button', { name: /^Output 1 copy/ }),
    );
    await settle();
    expect(screen.queryByRole('group', { name: 'Output 1' })).toBeNull();
    act(() => {
      recorder.showInMap();
    });
    expect(screen.getByRole('group', { name: 'Output 1' })).toBeVisible();
  });

  it('says once why a recording stopped, until the next Record (F)', async () => {
    const { toolbar, record, say } = await setup({
      written: { ok: false, problem: 'disk-full' },
    });
    await record();
    say({ type: 'record-data', position: 0, data: new Uint8Array(1) });
    await settle();
    say({ type: 'record-ended', ms: 252_000, failed: false });
    await settle();
    const button = within(toolbar()).getByRole('button', { name: 'Record…' });
    expect(button).toHaveAccessibleDescription(
      'Recording stopped: the disk is full. The first 4:12 are kept.',
    );
    fireEvent.click(button);
    expect(button).not.toHaveAccessibleDescription(/disk is full/);
  });

  it('adds to the Stop projecting question On Air that the recording stops too', async () => {
    const { run, toolbar, record, posted } = await setup();
    await record();
    act(() => {
      run.setOnAir(true);
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Enable live editing' }),
    );
    fireEvent.click(
      within(
        screen.getByRole('dialog', { name: 'Enable live editing on Output 1' }),
      ).getByRole('button', { name: 'Enable live editing' }),
    );
    fireEvent.click(
      within(toolbar()).getByRole('button', {
        name: 'Projecting · click to stop',
      }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Stop projection on Output 1',
    });
    expect(dialog).toHaveTextContent(
      'Output 1 stops projecting On Air. The recording stops too.',
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop projection' }),
    );
    expect(posted.at(-1)).toBe('stop');
  });
});
