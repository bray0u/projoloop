import { gradientOf } from './test-sources';
import { describe, expect, it } from 'vitest';
import {
  createAutosave,
  SAVE_PAUSE,
  settleBeforeClose,
  type CloseChoice,
  type SaveStatus,
  type WriteResult,
} from './autosave';
import { setGradientParameter } from './edits';
import { createNewProject } from './new-project';
import type { Project } from './project';
import { createProjectStore } from './project-store';
import { sequentialIds } from './test-ids';

function controlledWrite() {
  const calls: { project: Project; finish: (result: WriteResult) => void }[] =
    [];
  const write = (project: Project) =>
    new Promise<WriteResult>((resolve) => {
      calls.push({ project, finish: resolve });
    });
  const finish = async (result: WriteResult = { ok: true }) => {
    const call = calls.shift();
    if (!call) throw new Error('No write is waiting.');
    call.finish(result);
    for (let step = 0; step < 10; step++) await Promise.resolve();
  };
  return { write, calls, finish };
}

function handTimers() {
  let now = 0;
  const waiting: { at: number; run: () => void }[] = [];
  const later = (run: () => void, ms: number) => {
    const timer = { at: now + ms, run };
    waiting.push(timer);
    return () => {
      const index = waiting.indexOf(timer);
      if (index >= 0) waiting.splice(index, 1);
    };
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = waiting
        .filter((timer) => timer.at <= end)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      waiting.splice(waiting.indexOf(due), 1);
      now = due.at;
      due.run();
    }
    now = end;
  };
  return { later, advance, now: () => now };
}

function setup() {
  const project = createNewProject(sequentialIds());
  const source = project.scenes[0]!.layers[0]!.source;
  const store = createProjectStore(project);
  const writes = controlledWrite();
  const timers = handTimers();
  const autosave = createAutosave(store, writes.write, timers.later);
  const turn = (degrees: number) =>
    store.commit(setGradientParameter(source.id, 'angle', degrees));
  const angleOf = (saved: Project) =>
    gradientOf(saved.scenes[0]!.layers[0]!.source).angle;
  const pause = () => {
    timers.advance(SAVE_PAUSE.quietMs);
  };
  return { store, writes, timers, autosave, turn, angleOf, pause };
}

const saved: SaveStatus = { state: 'saved' };
const saving: SaveStatus = { state: 'saving' };

describe('autosave', () => {
  it('starts as Saved: the opened project is already on disk', () => {
    const { autosave, writes } = setup();
    expect(autosave.getState()).toEqual(saved);
    expect(writes.calls).toHaveLength(0);
  });

  it('shows Saving… at the edit, writes 300 ms after the last edit, none before', async () => {
    const { autosave, writes, timers, turn, angleOf } = setup();
    turn(90);
    expect(autosave.getState()).toEqual(saving);
    timers.advance(299);
    expect(writes.calls).toHaveLength(0);
    timers.advance(1);
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([90]);
    await writes.finish();
    expect(autosave.getState()).toEqual(saved);
  });

  it('waits again from each new edit', () => {
    const { writes, timers, turn, angleOf } = setup();
    turn(10);
    timers.advance(200);
    turn(20);
    timers.advance(299);
    expect(writes.calls).toHaveLength(0);
    timers.advance(1);
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([20]);
  });

  it('a 2 s drag of 100 commits makes one write, of its last state', async () => {
    const { autosave, writes, timers, turn, angleOf, pause } = setup();
    const written: number[] = [];
    for (let step = 0; step < 100; step++) {
      turn(step + 1);
      timers.advance(20);
      for (const call of writes.calls) written.push(angleOf(call.project));
      while (writes.calls.length > 0) await writes.finish();
    }
    pause();
    expect(writes.calls).toHaveLength(0);
    expect(written).toEqual([100]);
    expect(autosave.getState()).toEqual(saved);
  });

  it('writes at least every 2 s during a longer drag', async () => {
    const { writes, timers, turn } = setup();
    const writtenAt: number[] = [];
    for (let step = 0; step < 110; step++) {
      if (step < 100) turn(step + 1);
      timers.advance(50);
      if (writes.calls.length > 0) writtenAt.push(timers.now());
      while (writes.calls.length > 0) await writes.finish();
    }
    expect(writtenAt).toEqual([2000, 4000, 5250]);
  });

  it('writes after Undo and Redo too', async () => {
    const { store, autosave, writes, turn, angleOf, pause } = setup();
    turn(90);
    pause();
    await writes.finish();
    store.undo();
    pause();
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([0]);
    await writes.finish();
    store.redo();
    pause();
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([90]);
    await writes.finish();
    expect(autosave.getState()).toEqual(saved);
  });

  it('runs one write at a time and then writes only the newest state', async () => {
    const { autosave, writes, turn, angleOf, pause } = setup();
    turn(10);
    pause();
    turn(20);
    turn(30);
    pause();
    expect(writes.calls).toHaveLength(1);
    await writes.finish();
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([30]);
    expect(autosave.getState()).toEqual(saving);
    await writes.finish();
    expect(autosave.getState()).toEqual(saved);
  });

  it('shows Save failed with the reason and does not retry by itself', async () => {
    const { autosave, writes, turn, pause } = setup();
    turn(90);
    pause();
    await writes.finish({ ok: false, reason: 'The disk is full.' });
    expect(autosave.getState()).toEqual({
      state: 'failed',
      reason: 'The disk is full.',
    });
    expect(writes.calls).toHaveLength(0);
  });

  it('treats a write that throws as a failed save', async () => {
    const { store, timers } = setup();
    const autosave = createAutosave(
      store,
      () => Promise.reject(new Error('IPC gone')),
      timers.later,
    );
    const source = store.getState().project.scenes[0]!.layers[0]!.source;
    store.commit(setGradientParameter(source.id, 'angle', 90));
    await expect(autosave.save()).resolves.toEqual({
      state: 'failed',
      reason: 'The project could not be saved.',
    });
  });

  it('keeps Save failed while newer edits are saved, until the newest is durable', async () => {
    const { autosave, writes, turn, pause } = setup();
    turn(10);
    pause();
    await writes.finish({ ok: false, reason: 'Denied.' });
    turn(20);
    pause();
    turn(30);
    pause();
    expect(autosave.getState()).toEqual({ state: 'failed', reason: 'Denied.' });
    await writes.finish();
    await writes.finish();
    expect(autosave.getState()).toEqual(saved);
  });

  it('keeps Save failed when an older write succeeds but a newer one waits', async () => {
    const { autosave, writes, turn, pause } = setup();
    turn(10);
    pause();
    await writes.finish({ ok: false, reason: 'Denied.' });
    turn(20);
    pause();
    turn(30);
    await writes.finish();
    expect(autosave.getState()).toEqual({ state: 'failed', reason: 'Denied.' });
  });

  it('Save (and Retry save) writes the newest state again after a failure', async () => {
    const { autosave, writes, turn, angleOf, pause } = setup();
    turn(90);
    pause();
    await writes.finish({ ok: false, reason: 'Denied.' });
    const result = autosave.save();
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([90]);
    await writes.finish();
    await expect(result).resolves.toEqual(saved);
  });

  it('Save with nothing new confirms Saved without writing', async () => {
    const { autosave, writes } = setup();
    await expect(autosave.save()).resolves.toEqual(saved);
    expect(writes.calls).toHaveLength(0);
  });

  it('still writes later edits after a Save with nothing new', async () => {
    const { autosave, writes, turn, pause } = setup();
    await autosave.save();
    turn(90);
    pause();
    expect(writes.calls).toHaveLength(1);
    await writes.finish();
    expect(autosave.getState()).toEqual(saved);
  });

  it('Save writes at once during the wait, and the wait then writes nothing more', async () => {
    const { autosave, writes, timers, turn, angleOf } = setup();
    turn(90);
    timers.advance(100);
    const result = autosave.save();
    expect(writes.calls.map((call) => angleOf(call.project))).toEqual([90]);
    await writes.finish();
    await expect(result).resolves.toEqual(saved);
    timers.advance(SAVE_PAUSE.longestWaitMs);
    expect(writes.calls).toHaveLength(0);
  });

  it('after a Save, the wait counts from the next edit', async () => {
    const { autosave, writes, timers, turn } = setup();
    turn(1);
    timers.advance(100);
    const result = autosave.save();
    await writes.finish();
    await result;
    const writtenAt: number[] = [];
    for (let step = 0; step < 45; step++) {
      timers.advance(50);
      turn(step + 2);
      if (writes.calls.length > 0) writtenAt.push(timers.now());
      while (writes.calls.length > 0) await writes.finish();
    }
    expect(writtenAt).toEqual([2150]);
  });

  it('Save during a write waits for it and for the newest state', async () => {
    const { autosave, writes, turn, pause } = setup();
    turn(10);
    pause();
    const result = autosave.save();
    turn(20);
    await writes.finish();
    await writes.finish();
    await expect(result).resolves.toEqual(saved);
  });

  it('stops writing once stopped', () => {
    const { autosave, writes, turn, pause } = setup();
    autosave.stop();
    turn(90);
    pause();
    expect(writes.calls).toHaveLength(0);
  });

  it('leaves no waiting write behind once stopped', () => {
    const { autosave, writes, timers, turn } = setup();
    turn(90);
    autosave.stop();
    timers.advance(SAVE_PAUSE.longestWaitMs);
    expect(writes.calls).toHaveLength(0);
  });

  it('tells subscribers when the status changes', async () => {
    const { autosave, writes, turn, pause } = setup();
    const heard: SaveStatus[] = [];
    autosave.subscribe((status) => heard.push(status));
    turn(90);
    pause();
    await writes.finish();
    expect(heard).toEqual([saving, saved]);
  });
});

describe('settleBeforeClose', () => {
  function closing(results: WriteResult[], choices: CloseChoice[]) {
    const { store, timers, turn } = setup();
    const asked: string[] = [];
    let writesLeft = [...results];
    const autosave = createAutosave(
      store,
      () => {
        const [next = { ok: true }, ...rest] = writesLeft;
        writesLeft = rest;
        return Promise.resolve(next);
      },
      timers.later,
    );
    const confirm = (reason: string) => {
      asked.push(reason);
      return Promise.resolve(choices.shift() ?? 'cancel');
    };
    turn(90);
    return { close: () => settleBeforeClose(autosave, confirm), asked };
  }

  it('closes without asking when the newest state is durable', async () => {
    const { close, asked } = closing([{ ok: true }], []);
    await expect(close()).resolves.toBe(true);
    expect(asked).toEqual([]);
  });

  it('asks after a failed save and closes on Close without saving', async () => {
    const failed = { ok: false, reason: 'Denied.' } as const;
    const { close, asked } = closing([failed], ['discard']);
    await expect(close()).resolves.toBe(true);
    expect(asked).toEqual(['Denied.']);
  });

  it('stays open on Cancel', async () => {
    const failed = { ok: false, reason: 'Denied.' } as const;
    const { close } = closing([failed], ['cancel']);
    await expect(close()).resolves.toBe(false);
  });

  it('retries the save on Retry save and closes once it succeeds', async () => {
    const failed = { ok: false, reason: 'Denied.' } as const;
    const { close, asked } = closing([failed, { ok: true }], ['retry']);
    await expect(close()).resolves.toBe(true);
    expect(asked).toEqual(['Denied.']);
  });

  it('asks again when the retry fails too', async () => {
    const failed = { ok: false, reason: 'Denied.' } as const;
    const { close, asked } = closing([failed, failed], ['retry', 'discard']);
    await expect(close()).resolves.toBe(true);
    expect(asked).toEqual(['Denied.', 'Denied.']);
  });
});
