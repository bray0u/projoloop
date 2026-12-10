import { describe, expect, it } from 'vitest';
import { defaultSettings, type SettingValue } from '../format';
import type { HistoryFrame, HistoryState, HistoryWork } from '../history';
import remap from './remap';
import repeat, { looped } from './repeat';
import reverse, { rewound } from './reverse';

const NEW: HistoryState = {
  seeded: false,
  written: 0,
  frozen: false,
  releasedAt: undefined,
  last: undefined,
  carry: 0,
  anchor: undefined,
  since: undefined,
};

type Effect = typeof repeat;

function run(
  effect: Effect,
  values: (index: number) => Record<string, SettingValue>,
  frames: number,
): HistoryWork[] {
  if (effect.kind !== 'history') throw new Error('Not a history effect.');
  let state = NEW;
  const works: HistoryWork[] = [];
  for (let index = 0; index < frames; index++) {
    const now = index * (1000 / 60);
    const frame: HistoryFrame = {
      state,
      now,
      seconds: 1 / 60,
      aspect: 16 / 9,
      perBeat: 0.5,
      held: false,
    };
    const work = effect.step(
      { ...defaultSettings(effect.settings), ...values(index) },
      frame,
    );
    works.push(work);
    state = { ...state, seeded: true, last: now, ...work.state };
  }
  return works;
}

const at = (shown: ReturnType<typeof looped>) =>
  shown.live === true ? undefined : shown.at;
const alsoOf = (shown: ReturnType<typeof looped>) =>
  shown.live === true ? undefined : shown.also;

describe('Repeat', () => {
  const loop = { anchor: 30, frames: 15 };

  it('plays the last Length forward from its start, again and again', () => {
    expect(at(looped({ ...loop, seconds: 0 }, 'forward', 0))).toBe(15);
    expect(at(looped({ ...loop, seconds: 0.25 }, 'forward', 0))).toBeCloseTo(
      22.5,
    );
    expect(at(looped({ ...loop, seconds: 0.5 }, 'forward', 0))).toBeCloseTo(15);
  });

  it('plays it backward from its end', () => {
    expect(at(looped({ ...loop, seconds: 0 }, 'backward', 0))).toBe(30);
    expect(at(looped({ ...loop, seconds: 0.25 }, 'backward', 0))).toBeCloseTo(
      22.5,
    );
  });

  it('goes there and back in Ping-pong', () => {
    expect(at(looped({ ...loop, seconds: 0.5 }, 'ping-pong', 0))).toBeCloseTo(
      30,
    );
    expect(at(looped({ ...loop, seconds: 0.75 }, 'ping-pong', 0))).toBeCloseTo(
      22.5,
    );
  });

  it('fades its end into its start, with no jump at the seam', () => {
    const fade = 0.4;
    const end = looped({ ...loop, seconds: 8.999 / 30 }, 'forward', fade);
    expect(alsoOf(end)?.weight).toBeCloseTo(1, 2);
    const after = looped({ ...loop, seconds: 9.001 / 30 }, 'forward', fade);
    expect(at(after)).toBeCloseTo(21, 1);
    expect(alsoOf(end)?.at).toBeCloseTo(21, 1);
  });

  it('blends only inside the seam, however short', () => {
    const early = looped({ ...loop, seconds: 5 / 30 }, 'forward', 0.05);
    expect(alsoOf(early)).toBeUndefined();
    const late = looped({ ...loop, seconds: 13.9 / 30 }, 'forward', 0.05);
    expect(alsoOf(late)?.weight).toBeCloseTo(0.4 / 0.75);
  });

  it('plays live and keeps filling while Looping is off', () => {
    const works = run(repeat, () => ({ looping: false }), 4);
    expect(works.map((work) => work.uniforms[3])).toEqual([1, 1, 1, 1]);
    expect(works.map((work) => work.before)).toEqual([[0], [], [1], []]);
  });

  it('keeps nothing while it loops, and starts at the newest frame kept', () => {
    const works = run(repeat, (index) => ({ looping: index >= 30 }), 40);
    const looping = works.slice(30);
    expect(looping.every((work) => work.before?.length === 0)).toBe(true);
    expect(looping.every((work) => work.uniforms[3] === 0)).toBe(true);
    expect(looping[0]?.state?.anchor).toBe(14);
  });
});

describe('Reverse', () => {
  const rewind = { anchor: 60, frames: 15 };

  it('plays back from where Rewinding turned on, at its Speed', () => {
    expect(at(rewound({ ...rewind, seconds: 0.25 }, 1, 'hold'))).toBeCloseTo(
      52.5,
    );
    expect(at(rewound({ ...rewind, seconds: 0.25 }, 2, 'hold'))).toBeCloseTo(
      45,
    );
  });

  it('holds at the end of Length, or bounces forward again', () => {
    expect(at(rewound({ ...rewind, seconds: 2 }, 1, 'hold'))).toBe(45);
    expect(at(rewound({ ...rewind, seconds: 0.75 }, 1, 'bounce'))).toBeCloseTo(
      52.5,
    );
  });

  it('starts at the newest kept frame and keeps nothing while it rewinds', () => {
    const works = run(reverse, (index) => ({ rewinding: index >= 10 }), 12);
    expect(works[10]?.state?.anchor).toBe(4);
    expect(works.slice(10).every((work) => work.before?.length === 0)).toBe(
      true,
    );
  });
});

describe('Time remap', () => {
  it('is live at a Look back of 0', () => {
    const works = run(remap, () => ({ 'look-back': 0 }), 2);
    expect(works.every((work) => work.uniforms[3] === 1)).toBe(true);
  });

  it('shows the picture Look back ago, and keeps filling', () => {
    const works = run(remap, () => ({ 'look-back': 1, length: 4 }), 61);
    const last = works.at(-1);
    expect(last?.before).toEqual([30]);
    expect(last?.window?.slice(0, 2)).toEqual([15, 16]);
  });

  it('never looks back past Length', () => {
    const works = run(remap, () => ({ 'look-back': 4, length: 1 }), 61);
    expect(works.at(-1)?.window?.slice(0, 2)).toEqual([15, 16]);
  });
});
