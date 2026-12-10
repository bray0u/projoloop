import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { ShaderHold } from '../runtime/shader-pictures';
import type { ShaderGate, ShaderStates } from './render-client';
import { createShaderGuard, isHeld, type ProjectShaders } from './shader-guard';

const settled = async () => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
};

const NO_PROJECT: ProjectShaders = {
  current: () => undefined,
  onOpen: () => undefined,
};

function openedProject(sources?: string[]) {
  const project = { sources };
  const listeners: (() => void)[] = [];
  const shaders: ProjectShaders = {
    current: () => project.sources,
    onOpen: (listener) => listeners.push(listener),
  };
  const open = (next: string[]) => {
    project.sources = next;
    for (const listener of listeners) listener();
  };
  const add = (source: string) => {
    project.sources = [...(project.sources ?? []), source];
  };
  return { shaders, open, add };
}

function setUp(found = false, sources?: string[]) {
  const log: string[] = [];
  const disk = { trying: found };
  const writes: (() => void)[] = [];
  const slow = { on: false };
  const worker: { hear?: (keys: string[]) => void; held?: ShaderHold } = {};
  const shaders = createStore<ShaderStates>(() => ({}));
  const project = openedProject(sources);
  const gate: ShaderGate = {
    setUnprovenListener(listener) {
      worker.hear = listener;
      listener([]);
    },
    allow: (keys) => log.push(`allow ${keys.join(',')}`),
    hold(held) {
      worker.held = held;
      log.push(`hold ${held.join(',')}`);
    },
  };
  const guard = createShaderGuard(
    {
      shaderGate: gate,
      shaders,
      checkShaders(fragments) {
        log.push('check');
        return Promise.resolve(fragments.map(() => undefined));
      },
    },
    {
      shadersTrying: () => Promise.resolve(disk.trying),
      saveShadersTrying(on) {
        const write = () => {
          disk.trying = on;
          log.push(`mark ${on ? 'on' : 'off'}`);
        };
        if (!slow.on) {
          write();
          return Promise.resolve();
        }
        return new Promise((resolve) => {
          writes.push(() => {
            write();
            resolve();
          });
        });
      },
    },
    project.shaders,
  );
  const unproven = (keys: string[]) => worker.hear?.(keys);
  return {
    guard,
    log,
    disk,
    slow,
    writes,
    unproven,
    shaders,
    worker,
    project,
  };
}

describe('the guard on pasted shaders', () => {
  it('holds nothing and writes nothing while no shader runs', async () => {
    const { guard, log } = setUp();
    await settled();
    expect(guard.held.getState()).toEqual([]);
    expect(log).toEqual([]);
  });

  it('allows a new program only once the mark is on disk, and takes the mark off once it is proven', async () => {
    const { log, slow, writes, unproven, disk } = setUp();
    await settled();
    slow.on = true;
    unproven(['a']);
    await settled();
    expect(log).toEqual([]);
    writes.shift()?.();
    await settled();
    expect(log).toEqual(['mark on', 'allow a']);
    unproven(['a', 'b']);
    await settled();
    expect(log.slice(2)).toEqual(['allow a,b']);
    slow.on = false;
    unproven([]);
    await settled();
    expect(log.slice(3)).toEqual(['mark off']);
    expect(disk.trying).toBe(false);
  });

  it('checks a draft only once the mark is on disk, then takes it off', async () => {
    const { guard, log } = setUp();
    await settled();
    expect(await guard.check(['x', 'y'])).toEqual([undefined, undefined]);
    await settled();
    expect(log).toEqual(['mark on', 'check', 'mark off']);
  });

  it('keeps the mark while a program is still unproven after a check', async () => {
    const { guard, log, unproven } = setUp();
    await settled();
    unproven(['a']);
    await guard.check(['x']);
    await settled();
    expect(log).toEqual(['mark on', 'allow a', 'check']);
  });

  it('holds the shaders of the first project opened when the mark is found at start, until each is run again', async () => {
    const { guard, log, unproven, disk, project } = setUp(true);
    await settled();
    expect(guard.held.getState()).toEqual([]);
    unproven([]);
    await settled();
    expect(disk.trying).toBe(true);

    project.open(['one', 'two']);
    expect(guard.held.getState()).toEqual(['one', 'two']);
    expect(log).toEqual(['hold one,two']);
    project.add('three');
    expect(isHeld(guard.held.getState(), 'three')).toBe(false);

    guard.runAgain(['one']);
    expect(isHeld(guard.held.getState(), 'one')).toBe(false);
    expect(isHeld(guard.held.getState(), 'two')).toBe(true);
    unproven(['a']);
    await settled();
    expect(log.slice(1)).toEqual(['hold two', 'allow a']);
    expect(disk.trying).toBe(true);
    unproven([]);
    await settled();
    expect(disk.trying).toBe(false);
    guard.runAgain(['two']);
    expect(guard.held.getState()).toEqual([]);
  });

  it('holds the open project’s shaders when the mark is read after it opened', async () => {
    const { guard, unproven, disk } = setUp(true, ['one']);
    await settled();
    expect(guard.held.getState()).toEqual(['one']);
    unproven([]);
    await settled();
    expect(disk.trying).toBe(true);
  });

  it('holds nothing in a project opened after the first', async () => {
    const { guard, project } = setUp(true);
    await settled();
    project.open(['one']);
    project.open(['two']);
    expect(guard.held.getState()).toEqual([]);
  });

  it('holds the shaders in the project when the graphics context is lost; a shader added later runs', async () => {
    const { guard, unproven, shaders, disk, worker, project } = setUp(false, [
      'one',
      'two',
    ]);
    await settled();
    guard.runAgain(['one']);
    expect(guard.held.getState()).toEqual([]);
    unproven(['a']);
    await settled();
    shaders.setState({ one: { state: 'ready' } }, true);
    expect(guard.held.getState()).toEqual([]);
    shaders.setState({ one: { state: 'lost' }, two: { state: 'lost' } }, true);
    unproven([]);
    await settled();
    expect(worker.held).toEqual(['one', 'two']);
    expect(disk.trying).toBe(true);

    project.add('three');
    expect(isHeld(guard.held.getState(), 'three')).toBe(false);
    guard.runAgain(['one']);
    shaders.setState({ one: { state: 'ready' }, two: { state: 'lost' } }, true);
    expect(isHeld(guard.held.getState(), 'one')).toBe(false);
    shaders.setState({ one: { state: 'lost' }, two: { state: 'lost' } }, true);
    expect(guard.held.getState()).toEqual(['one', 'two', 'three']);
  });

  it('holds the shaders when the first word of a source is a lost context', async () => {
    const { guard, shaders } = setUp(false, ['only']);
    await settled();
    shaders.setState({ only: { state: 'lost' } }, true);
    expect(guard.held.getState()).toEqual(['only']);
  });

  it('holds nothing on a lost context with no project open', async () => {
    const { guard, shaders } = setUp();
    await settled();
    shaders.setState({ only: { state: 'lost' } }, true);
    expect(guard.held.getState()).toEqual([]);
  });

  it('checks nothing and answers all valid without a compiler', async () => {
    const guard = createShaderGuard(
      {},
      {
        shadersTrying: () => Promise.resolve(false),
        saveShadersTrying: () => Promise.resolve(),
      },
      NO_PROJECT,
    );
    await expect(guard.check(['a', 'b'])).resolves.toEqual([
      undefined,
      undefined,
    ]);
    guard.runAgain(['x']);
    expect(guard.held.getState()).toEqual([]);
  });

  it('treats an unreadable mark as none', async () => {
    const guard = createShaderGuard(
      {},
      {
        shadersTrying: () => Promise.reject(new Error('No disk.')),
        saveShadersTrying: () => Promise.resolve(),
      },
      openedProject(['one']).shaders,
    );
    await settled();
    expect(guard.held.getState()).toEqual([]);
    expect(await guard.check(['x'])).toEqual([undefined]);
  });
});
