import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type {
  RecordApi,
  RecordChoice,
  RecordWritten,
} from '../../domain/bridge';
import type { RecordNews } from '../../runtime/render-protocol';
import type { RecordPort } from '../render-client';
import type { Activity } from './projection-state';
import { createProjectStore } from '../../domain/project-store';
import { newProject } from '../test-kit';
import { createRecorder, recordNames } from './record-runtime';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function kit(
  options: {
    choice?: RecordChoice;
    written?: RecordWritten;
    finished?: RecordWritten;
    port?: boolean;
  } = {},
) {
  const projection = createStore<{
    activity: Readonly<Record<string, Activity>>;
  }>(() => ({ activity: { out: 'active', side: 'inactive' } }));
  const posted: string[] = [];
  let hear: (news: RecordNews) => void = () => undefined;
  const port: RecordPort = {
    start(destinationId, listener) {
      posted.push(`start ${destinationId}`);
      hear = listener;
    },
    stop() {
      posted.push('stop');
    },
  };
  const calls: string[] = [];
  let pick: ((choice: RecordChoice) => void) | undefined;
  const api: RecordApi = {
    chooseRecordFile(output, file) {
      calls.push(`choose ${output} | ${file}`);
      if (options.choice) return Promise.resolve(options.choice);
      return new Promise((resolve) => {
        pick = resolve;
      });
    },
    writeRecord(id, position, data) {
      calls.push(`write ${id} ${String(position)} ${String(data.length)}`);
      return Promise.resolve(options.written ?? { ok: true });
    },
    finishRecord(id) {
      calls.push(`finish ${id}`);
      return Promise.resolve(options.finished ?? { ok: true });
    },
  };
  let now = 500;
  const recorder = createRecorder({
    port: options.port === false ? undefined : port,
    api,
    projection,
    names: (id) =>
      id === 'out' || id === 'side'
        ? { project: 'Show', output: id === 'out' ? 'Main screen' : 'Side' }
        : undefined,
    now: () => now,
    date: () => new Date(2026, 11, 7, 21, 5),
  });
  return {
    recorder,
    state: () => recorder.getState(),
    projection,
    posted,
    calls,
    say: (news: RecordNews) => {
      hear(news);
    },
    pick: (choice: RecordChoice) => pick?.(choice),
    setNow: (at: number) => {
      now = at;
    },
  };
}

async function recording(options: Parameters<typeof kit>[0] = {}) {
  const run = kit({ choice: { kind: 'chosen', id: 'rec-1' }, ...options });
  await run.recorder.start('out');
  run.say({ type: 'record-started' });
  return run;
}

describe('starting a recording', () => {
  it('asks for the file under the project, output and time, then starts the worker', async () => {
    const run = kit({ choice: { kind: 'chosen', id: 'rec-1' } });
    await run.recorder.start('out');
    expect(run.calls).toEqual([
      'choose Main screen | Show · Main screen 2026-12-07 21-05.mp4',
    ]);
    expect(run.posted).toEqual(['start out']);
    expect(run.state().active).toEqual({
      destinationId: 'out',
      phase: 'starting',
    });
  });

  it('shows the time from the moment the worker starts', async () => {
    const run = await recording();
    expect(run.state().active).toEqual({
      destinationId: 'out',
      phase: 'recording',
      startedAt: 500,
    });
  });

  it('is choosing while the save window is open', () => {
    const run = kit();
    void run.recorder.start('out');
    expect(run.state().active?.phase).toBe('choosing');
  });

  it('changes nothing when the save window is canceled', async () => {
    const run = kit({ choice: { kind: 'canceled' } });
    await run.recorder.start('out');
    expect(run.state()).toMatchObject({ active: undefined, note: undefined });
    expect(run.posted).toEqual([]);
  });

  it('says so when the file cannot be created', async () => {
    const run = kit({ choice: { kind: 'failed' } });
    await run.recorder.start('out');
    expect(run.state().note).toEqual({
      kind: 'refused',
      destinationId: 'out',
      reason: 'file',
    });
  });

  it('refuses an output that is not projecting, asking nothing', async () => {
    const run = kit();
    await run.recorder.start('side');
    expect(run.calls).toEqual([]);
    expect(run.state().note).toEqual({
      kind: 'refused',
      destinationId: 'side',
      reason: 'no-output',
    });
  });

  it('refuses when there is no worker to record', async () => {
    const run = kit({ port: false });
    await run.recorder.start('out');
    expect(run.calls).toEqual([]);
    expect(run.state().note).toMatchObject({ reason: 'no-encoder' });
  });

  it('starts one recording at a time', async () => {
    const run = await recording();
    await run.recorder.start('out');
    expect(run.posted).toEqual(['start out']);
  });

  it('closes the file when the worker refuses, and says why', async () => {
    const run = kit({ choice: { kind: 'chosen', id: 'rec-1' } });
    await run.recorder.start('out');
    run.say({ type: 'record-refused', reason: 'no-encoder' });
    await flush();
    expect(run.calls.at(-1)).toBe('finish rec-1');
    expect(run.state()).toMatchObject({
      active: undefined,
      note: { kind: 'refused', destinationId: 'out', reason: 'no-encoder' },
    });
  });

  it('clears the last note at the next Record', async () => {
    const run = kit({ choice: { kind: 'failed' } });
    await run.recorder.start('out');
    expect(run.state().note).toBeDefined();
    void run.recorder.start('out');
    expect(run.state().note).toBeUndefined();
  });

  it('closes the file at once when the display is lost during the save window', async () => {
    const run = kit();
    void run.recorder.start('out');
    run.projection.setState({ activity: { out: 'disconnected' } });
    run.pick({ kind: 'chosen', id: 'rec-1' });
    await flush();
    expect(run.posted).toEqual([]);
    expect(run.calls.at(-1)).toBe('finish rec-1');
    expect(run.state()).toMatchObject({
      active: undefined,
      note: { reason: 'no-output' },
    });
  });

  it('closes the file with no note when the user stopped projecting during the save window', async () => {
    const run = kit();
    void run.recorder.start('out');
    run.projection.setState({ activity: { out: 'inactive' } });
    run.pick({ kind: 'chosen', id: 'rec-1' });
    await flush();
    expect(run.calls.at(-1)).toBe('finish rec-1');
    expect(run.state()).toMatchObject({ active: undefined, note: undefined });
  });
});

describe('writing and stopping', () => {
  it('writes the parts in order, then closes the file once the worker ends', async () => {
    const run = await recording();
    run.say({ type: 'record-data', position: 0, data: new Uint8Array(4) });
    run.say({ type: 'record-data', position: 4, data: new Uint8Array(2) });
    await flush();
    expect(run.posted).toEqual(['start out']);
    const stopped = run.recorder.stop();
    expect(run.posted).toEqual(['start out', 'stop']);
    expect(run.state().active?.phase).toBe('stopping');
    run.say({ type: 'record-ended', ms: 9000, failed: false });
    await stopped;
    expect(run.calls.slice(1)).toEqual([
      'write rec-1 0 4',
      'write rec-1 4 2',
      'finish rec-1',
    ]);
    expect(run.state()).toMatchObject({ active: undefined, note: undefined });
  });

  it('stops the worker at the first write problem, and names it with the time kept', async () => {
    const run = await recording({
      written: { ok: false, problem: 'disk-full' },
      finished: { ok: false, problem: 'disk-full' },
    });
    run.say({ type: 'record-data', position: 0, data: new Uint8Array(4) });
    await flush();
    expect(run.posted).toEqual(['start out', 'stop']);
    run.say({ type: 'record-ended', ms: 252_000, failed: false });
    await flush();
    expect(run.state()).toMatchObject({
      active: undefined,
      note: {
        kind: 'stopped',
        destinationId: 'out',
        reason: 'disk-full',
        keptMs: 252_000,
      },
    });
  });

  it('names an encoder failure', async () => {
    const run = await recording();
    run.say({ type: 'record-ended', ms: 4000, failed: true });
    await flush();
    expect(run.state().note).toMatchObject({ reason: 'encoder' });
  });

  it('names a problem met only when closing the file', async () => {
    const run = await recording({
      finished: { ok: false, problem: 'write-failed' },
    });
    run.say({ type: 'record-ended', ms: 4000, failed: false });
    await flush();
    expect(run.state().note).toMatchObject({ reason: 'write-failed' });
  });

  it('stops with no note when the user stops projecting', async () => {
    const run = await recording();
    run.projection.setState({ activity: { out: 'inactive' } });
    expect(run.posted).toEqual(['start out', 'stop']);
    run.say({ type: 'record-ended', ms: 4000, failed: false });
    await flush();
    expect(run.state()).toMatchObject({ active: undefined, note: undefined });
  });

  it('stops and says so when the output’s display is lost', async () => {
    const run = await recording();
    run.projection.setState({ activity: { out: 'disconnected' } });
    run.projection.setState({ activity: { out: 'review' } });
    expect(run.posted).toEqual(['start out', 'stop']);
    run.say({ type: 'record-ended', ms: 61_000, failed: false });
    await flush();
    expect(run.state().note).toEqual({
      kind: 'stopped',
      destinationId: 'out',
      reason: 'lost',
      keptMs: 61_000,
    });
  });

  it('stops after the save window when asked during it', async () => {
    const run = kit();
    const started = run.recorder.start('out');
    const stopped = run.recorder.stop();
    run.pick({ kind: 'chosen', id: 'rec-1' });
    await started;
    await stopped;
    expect(run.posted).toEqual([]);
    expect(run.calls.at(-1)).toBe('finish rec-1');
    expect(run.state()).toMatchObject({ active: undefined, note: undefined });
  });

  it('asks the worker to stop while it is starting', async () => {
    const run = kit({ choice: { kind: 'chosen', id: 'rec-1' } });
    await run.recorder.start('out');
    const stopped = run.recorder.stop();
    expect(run.posted).toEqual(['start out', 'stop']);
    run.say({ type: 'record-started' });
    run.say({ type: 'record-ended', ms: 0, failed: false });
    await stopped;
    expect(run.state().active).toBeUndefined();
  });

  it('has nothing to stop when nothing records', async () => {
    const run = kit();
    await run.recorder.stop();
    expect(run.posted).toEqual([]);
  });

  it('finishes the file when the project closes, then hears no more', async () => {
    const run = await recording();
    const disposed = run.recorder.dispose();
    run.say({ type: 'record-ended', ms: 1000, failed: false });
    await disposed;
    expect(run.calls.at(-1)).toBe('finish rec-1');
    run.projection.setState({ activity: { out: 'disconnected' } });
    expect(run.posted).toEqual(['start out', 'stop']);
  });
});

describe('showing the recorded output in Map', () => {
  it('asks Map to show the output, once per click', async () => {
    const run = await recording();
    run.recorder.showInMap();
    run.recorder.showInMap();
    expect(run.state().shown).toEqual({ destinationId: 'out', ask: 2 });
  });

  it('asks nothing when nothing records', () => {
    const run = kit();
    run.recorder.showInMap();
    expect(run.state().shown).toBeUndefined();
  });
});

describe('the store', () => {
  it('starts empty', () => {
    expect(kit().state()).toEqual({
      active: undefined,
      note: undefined,
      shown: undefined,
    });
  });

  it('calls a listener on each change', async () => {
    const run = kit({ choice: { kind: 'canceled' } });
    const heard = vi.fn();
    run.recorder.subscribe(heard);
    await run.recorder.start('out');
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe('the names a recording file takes', () => {
  it('names the project and the output, and nothing for an output gone', () => {
    const store = createProjectStore(newProject());
    const output = store.getState().project.projectionArrangement
      .outputDestinations[0]!.id as string;
    const names = recordNames('Show', store);
    expect(names(output)).toEqual({ project: 'Show', output: 'Output 1' });
    expect(names('gone')).toBeUndefined();
  });
});
