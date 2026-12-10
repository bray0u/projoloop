import { describe, expect, it } from 'vitest';
import { defaultSettings, settingsSchema, type SettingValue } from '../format';
import { MODE, type HistoryFrame, type HistoryState } from '../history';
import datamosh from './datamosh';

const schema = settingsSchema(datamosh.settings);
const defaults = () => defaultSettings(datamosh.settings);
const withChange = (change: Record<string, SettingValue>) => ({
  ...defaults(),
  ...change,
});
const accepts = (change: Record<string, SettingValue>) =>
  schema.safeParse(withChange(change)).success;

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

function step(
  change: Record<string, SettingValue>,
  state: Partial<HistoryState> = {},
  seconds = 1 / 60,
) {
  if (datamosh.kind !== 'history') throw new Error('Not a history effect.');
  const frame: HistoryFrame = {
    state: { ...NEW, ...state },
    now: 1000,
    seconds,
    aspect: 16 / 9,
    perBeat: 0.5,
    held: false,
  };
  return datamosh.step(withChange(change), frame);
}

function run(change: Record<string, SettingValue>, frames: number) {
  let state: HistoryState = NEW;
  return Array.from({ length: frames }, () => {
    const work = step(change, state);
    state = { ...state, seeded: true, ...work.state };
    return work;
  });
}

const rounded = (values: Float32Array) =>
  [...values].map((value) => Math.round(value * 1e4) / 1e4);

describe('Datamosh', () => {
  it('has its saved ID and version, in the Glitch family, and keeps two frames', () => {
    expect(datamosh.id).toBe('glitch.datamosh');
    expect(datamosh.version).toBe(1);
    expect(datamosh.family).toBe('glitch');
    expect(datamosh.kind).toBe('history');
    expect(datamosh.kind === 'history' && datamosh.frames).toBe(2);
  });

  it('moshes at once by default, in small blocks, with no refresh', () => {
    expect(defaults()).toEqual({
      mosh: true,
      push: 1,
      blocks: 0.03,
      refresh: 0,
    });
    expect(schema.parse(defaults())).toEqual(defaults());
  });

  it.each([
    ['mosh', false],
    ['push', 0],
    ['push', 4],
    ['blocks', 0],
    ['blocks', 0.2],
    ['refresh', 0],
    ['refresh', 1],
  ] as [string, SettingValue][])(
    'accepts %s at %s, an end of its range',
    (key, value) => {
      expect(accepts({ [key]: value })).toBe(true);
    },
  );

  it.each([
    ['mosh', 1],
    ['push', -0.01],
    ['push', 4.01],
    ['blocks', -0.01],
    ['blocks', 0.21],
    ['refresh', 1.01],
  ] as [string, SettingValue][])('refuses %s at %s', (key, value) => {
    expect(accepts({ [key]: value })).toBe(false);
  });

  it('refuses a missing or an unknown setting', () => {
    const missing = Object.fromEntries(Object.entries(defaults()).slice(1));
    expect(schema.safeParse(missing).success).toBe(false);
    expect(accepts({ extra: 0 })).toBe(false);
  });

  it('shows the input and keeps both frames on it while Mosh is off', () => {
    const work = step({ mosh: false }, { seeded: true, written: 5 });
    expect(work.before).toEqual([0, 1]);
    expect(work.after).toBeUndefined();
    expect(rounded(work.uniforms).slice(0, 4)).toEqual([MODE.hold, 1, 1, 0]);
    expect(work.state).toEqual({ frozen: false, written: 0 });
  });

  it('takes the picture on its first frame, and pushes nothing yet', () => {
    const [first] = run({}, 1);
    expect(first?.before).toEqual([0, 1]);
    expect(first?.read).toBe(0);
    expect(rounded(first!.uniforms).slice(0, 4)).toEqual([MODE.mosh, 0, 1, 0]);
  });

  it('pushes nothing on the first frame after Mosh turns on either', () => {
    const work = step({}, { seeded: true, frozen: false, written: 0 });
    expect(work.before).toEqual([]);
    expect(rounded(work.uniforms)[1]).toBe(0);
    expect(work.state).toEqual({ frozen: true, written: 1 });
  });

  it('reads the frame written last and writes the other, in turn', () => {
    const frames = run({}, 4);
    expect(frames.map((work) => work.read)).toEqual([0, 1, 0, 1]);
    expect(frames.map((work) => work.after?.to)).toEqual([1, 0, 1, 0]);
    for (const work of frames) {
      expect(work.after?.from).toBe('draw');
      expect(work.after?.to).not.toBe(work.read);
    }
    expect(frames.slice(1).every((work) => work.before?.length === 0)).toBe(
      true,
    );
  });

  it('gives the shader Push, what stays, and the block size; the kept frame says it is one', () => {
    const [, second] = run({ push: 2, blocks: 0.1 }, 2);
    expect(rounded(second!.uniforms).slice(0, 5)).toEqual([
      MODE.mosh,
      2,
      1,
      0,
      0.1,
    ]);
    const kept = second?.after?.from === 'draw' ? second.after.uniforms : null;
    expect(rounded(kept!).slice(0, 5)).toEqual([MODE.mosh, 2, 1, 1, 0.1]);
  });

  it('lets the new picture back by the second, at any display rate', () => {
    const stays = (seconds: number) =>
      rounded(
        step({ refresh: 0.75 }, { seeded: true, frozen: true }, seconds)
          .uniforms,
      )[2];
    expect(stays(1)).toBe(0.25);
    expect(stays(0.5)).toBe(0.5);
    expect(stays(0.5)! * stays(0.5)!).toBeCloseTo(stays(1)!, 6);
    expect(
      rounded(step({ refresh: 1 }, { seeded: true, frozen: true }).uniforms)[2],
    ).toBe(0);
  });
});
