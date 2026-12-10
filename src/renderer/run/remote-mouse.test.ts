import { describe, expect, it } from 'vitest';
import type { RemoteMove } from '../../domain/remote';
import type { MouseAt } from '../controls/move-mouse';
import { createRemoteMouse, MOUSE_SILENCE_MS } from './remote-mouse';

function setup(listed: string[] = ['s1', 's2']) {
  const moves: [string, MouseAt][] = [];
  const waits: { run: () => void; ms: number; stopped: boolean }[] = [];
  const mouse = createRemoteMouse({
    move: (source, at) => moves.push([source, at]),
    listed: (source) => listed.includes(source),
    later: (run, ms) => {
      const wait = { run, ms, stopped: false };
      waits.push(wait);
      return () => {
        wait.stopped = true;
      };
    },
  });
  const silence = () => {
    for (const wait of waits.splice(0)) if (!wait.stopped) wait.run();
  };
  const at = (source: string, x: number, down: boolean): RemoteMove => ({
    kind: 'mouse',
    source,
    x,
    y: 0.5,
    down,
  });
  return { mouse, moves, waits, silence, at, listed };
}

describe('a phone’s finger on a shader mouse', () => {
  it('moves the mouse of a listed shader, and of no other', () => {
    const { mouse, moves, at } = setup();
    mouse.hear(at('s1', 0.25, true));
    mouse.hear(at('gone', 0.9, true));
    expect(moves).toEqual([['s1', { x: 0.25, y: 0.5, down: true }]]);
  });

  it('lifts a finger that says nothing for two seconds, where it was', () => {
    const { mouse, moves, waits, silence, at } = setup();
    mouse.hear(at('s1', 0.25, true));
    expect(waits.map(({ ms }) => ms)).toEqual([MOUSE_SILENCE_MS]);
    expect(MOUSE_SILENCE_MS).toBe(2000);
    silence();
    expect(moves.at(-1)).toEqual(['s1', { x: 0.25, y: 0.5, down: false }]);
    silence();
    expect(moves).toHaveLength(2);
  });

  it('keeps a finger that goes on speaking: each word starts the wait again', () => {
    const { mouse, moves, waits, silence, at } = setup();
    mouse.hear(at('s1', 0.25, true));
    mouse.hear(at('s1', 0.3, true));
    expect(waits.map(({ stopped }) => stopped)).toEqual([true, false]);
    silence();
    expect(moves.map(([, { x, down }]) => [x, down])).toEqual([
      [0.25, true],
      [0.3, true],
      [0.3, false],
    ]);
  });

  it('waits for nothing after a finger that let go by itself', () => {
    const { mouse, moves, waits, silence, at } = setup();
    mouse.hear(at('s1', 0.25, true));
    mouse.hear(at('s1', 0.4, false));
    expect(waits.at(-1)!.stopped).toBe(true);
    silence();
    expect(moves).toHaveLength(2);
    mouse.stop();
    expect(moves).toHaveLength(2);
  });

  it('lifts the finger of a shader that leaves the list, the others kept', () => {
    const { mouse, moves, at, listed } = setup();
    mouse.hear(at('s1', 0.25, true));
    mouse.hear(at('s2', 0.75, true));
    listed.splice(listed.indexOf('s1'), 1);
    mouse.keep();
    expect(moves.at(-1)).toEqual(['s1', { x: 0.25, y: 0.5, down: false }]);
    mouse.keep();
    expect(moves).toHaveLength(3);
  });

  it('lifts every finger when it stops', () => {
    const { mouse, moves, at, silence } = setup();
    mouse.hear(at('s1', 0.25, true));
    mouse.hear(at('s2', 0.75, true));
    mouse.stop();
    expect(moves.slice(2).map(([source, { down }]) => [source, down])).toEqual([
      ['s1', false],
      ['s2', false],
    ]);
    silence();
    expect(moves).toHaveLength(4);
  });
});
