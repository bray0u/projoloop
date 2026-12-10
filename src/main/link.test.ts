import { describe, expect, it } from 'vitest';
import { createLink, LINK_IDLE_MS, type LinkAddon } from './link';

function fakeAddon(reading: unknown = { peers: 2, tempo: 124, phase: 1.5 }) {
  const calls: string[] = [];
  const addon: LinkAddon = {
    enable(on) {
      calls.push(on ? 'on' : 'off');
    },
    read(quantum) {
      calls.push(`read ${String(quantum)}`);
      return reading;
    },
  };
  return { addon, calls };
}

function fakeLater() {
  const waiting = new Map<number, () => void>();
  let next = 0;
  return {
    later: (_ms: number, run: () => void) => {
      const id = next++;
      waiting.set(id, run);
      return () => waiting.delete(id);
    },
    runAll() {
      const due = [...waiting.values()];
      waiting.clear();
      for (const run of due) run();
    },
    count: () => waiting.size,
  };
}

describe('createLink', () => {
  it('answers null where the add-on does not load, and loads once', () => {
    let loads = 0;
    const link = createLink({
      load: () => {
        loads += 1;
        return undefined;
      },
      later: fakeLater().later,
    });
    expect(link.read()).toBeNull();
    expect(link.read()).toBeNull();
    expect(loads).toBe(1);
  });

  it('joins on the first read, reads a bar of four, and stays joined', () => {
    const { addon, calls } = fakeAddon();
    const link = createLink({ load: () => addon, later: fakeLater().later });
    expect(link.read()).toEqual({ peers: 2, tempo: 124, phase: 1.5 });
    link.read();
    expect(calls).toEqual(['on', 'read 4', 'read 4']);
  });

  it(`leaves ${String(LINK_IDLE_MS)} ms after the last read, joins again on the next`, () => {
    const { addon, calls } = fakeAddon();
    const timers = fakeLater();
    const link = createLink({ load: () => addon, later: timers.later });
    link.read();
    link.read();
    expect(timers.count()).toBe(1);
    timers.runAll();
    link.read();
    expect(calls).toEqual(['on', 'read 4', 'read 4', 'off', 'on', 'read 4']);
  });

  it('stop leaves the session once, and only when joined', () => {
    const { addon, calls } = fakeAddon();
    const timers = fakeLater();
    const link = createLink({ load: () => addon, later: timers.later });
    link.stop();
    link.read();
    link.stop();
    link.stop();
    expect(calls).toEqual(['on', 'read 4', 'off']);
    expect(timers.count()).toBe(0);
  });

  it('refuses a reading out of shape', () => {
    const { addon } = fakeAddon({ peers: -1, tempo: 120, phase: 0 });
    const link = createLink({ load: () => addon, later: fakeLater().later });
    expect(() => link.read()).toThrow();
  });
});
