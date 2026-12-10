import { describe, expect, it } from 'vitest';
import {
  ONSET_FLOOR,
  ONSET_GAP_MS,
  createOnsetPicker,
  offsetOf,
  restingEnvelope,
  stepEnvelope,
  sumOffsets,
  type Envelope,
} from './reactions';
import { settingKey } from '../../domain/setting-key';

const shape = { attack: 100, hold: 50, release: 200 };

describe('the envelope', () => {
  it('rises over Attack, never past its target', () => {
    let envelope = restingEnvelope(0);
    envelope = stepEnvelope(envelope, 1, 50, shape);
    expect(envelope.value).toBeCloseTo(0.5);
    envelope = stepEnvelope(envelope, 0.8, 100, shape);
    expect(envelope.value).toBeCloseTo(0.8);
    expect(envelope.peak).toBe(100);
  });

  it('is instant with zero Attack or Release', () => {
    const instant = { attack: 0, hold: 0, release: 0 };
    const up = stepEnvelope(restingEnvelope(0), 0.7, 1, instant);
    expect(up.value).toBe(0.7);
    expect(stepEnvelope(up, 0.1, 2, instant).value).toBe(0.1);
  });

  it('keeps a peak for Hold, then falls over Release, counted from the end of Hold', () => {
    const top: Envelope = { value: 1, peak: 0, time: 0 };
    expect(stepEnvelope(top, 0, 40, shape).value).toBe(1);
    const held = stepEnvelope(top, 0, 40, shape);
    expect(stepEnvelope(held, 0, 150, shape).value).toBeCloseTo(0.5);
    expect(stepEnvelope(held, 0, 250, shape).value).toBe(0);
    let often = top;
    for (let t = 10; t <= 150; t += 10)
      often = stepEnvelope(often, 0, t, shape);
    expect(often.value).toBeCloseTo(0.5);
  });

  it('falls no lower than its target', () => {
    const top: Envelope = { value: 1, peak: 0, time: 0 };
    expect(stepEnvelope(top, 0.6, 1000, shape).value).toBe(0.6);
  });
});

describe('onset picking', () => {
  it('picks a strong rise over quiet, and not the steady part', () => {
    const pick = createOnsetPicker();
    const picked: number[] = [];
    const flux = [0.001, 0.001, 0.001, 0.05, 0.002, 0.001, 0.001];
    flux.forEach((value, index) => {
      if (pick(value, index * 10)) picked.push(index);
    });
    expect(picked).toEqual([3]);
  });

  it('merges onsets closer than the gap, and ignores noise under the floor', () => {
    const pick = createOnsetPicker();
    expect(pick(0.05, 0)).toBe(true);
    expect(pick(0.2, ONSET_GAP_MS - 1)).toBe(false);
    expect(pick(0.4, ONSET_GAP_MS + 10)).toBe(true);
    const quiet = createOnsetPicker();
    expect(quiet(0.003, 0)).toBe(false);
  });

  it('needs a rise above the recent median', () => {
    const pick = createOnsetPicker();
    for (let i = 0; i < 20; i++) pick(0.05, i * 200);
    expect(pick(0.06, 5000)).toBe(false);
    expect(pick(0.2, 5200)).toBe(true);
  });
});

describe('offsets', () => {
  const opacity = { range: { min: 0, max: 1 } };
  const angle = { range: { min: 0, max: 360 } };

  it('moves by Depth of the range, up, down, or both ways', () => {
    expect(offsetOf({ depth: 0.5, direction: 'up' }, opacity, 1)).toBe(0.5);
    expect(offsetOf({ depth: 0.5, direction: 'down' }, opacity, 0.5)).toBe(
      -0.25,
    );
    expect(offsetOf({ depth: 1, direction: 'both' }, angle, 0)).toBe(-180);
    expect(offsetOf({ depth: 1, direction: 'both' }, angle, 1)).toBe(180);
    expect(offsetOf({ depth: 0.25, direction: 'up' }, angle, 0)).toBe(0);
  });

  it('adds up offsets of one setting, in any order', () => {
    const a = settingKey('layer', 'opacity');
    const b = settingKey('source', 'angle');
    expect(
      sumOffsets([
        { setting: a, offset: 0.25 },
        { setting: b, offset: 10 },
        { setting: a, offset: -0.1 },
      ]),
    ).toEqual({ [a]: 0.15, [b]: 10 });
    expect(sumOffsets([])).toEqual({});
  });
});

describe('reactions, closely', () => {
  it('rises over Attack from a time other than 0, and not again at the same time', () => {
    const half = stepEnvelope(restingEnvelope(1000), 1, 1050, shape);
    expect(half.value).toBeCloseTo(0.5);
    expect(stepEnvelope(restingEnvelope(1000), 1, 1000, shape).value).toBe(0);
  });

  it('keeps a held input’s peak fresh: Hold counts from its last step', () => {
    let top: Envelope = { value: 1, peak: 1000, time: 1000 };
    for (let t = 1100; t <= 1500; t += 100)
      top = stepEnvelope(top, 1, t, shape);
    expect(stepEnvelope(top, 0, 1540, shape).value).toBe(1);
  });

  it('holds from a peak at a time other than 0', () => {
    const top: Envelope = { value: 1, peak: 1000, time: 1000 };
    const instant = { attack: 0, hold: 50, release: 0 };
    expect(stepEnvelope(top, 0, 1040, instant).value).toBe(1);
  });

  it('drops at once with zero Release, stepped right at the end of Hold', () => {
    const top: Envelope = { value: 1, peak: 0, time: 0 };
    const instant = { attack: 0, hold: 50, release: 0 };
    expect(stepEnvelope(top, 0.2, 50, instant).value).toBe(0.2);
  });

  it('takes no onset at the floor itself', () => {
    expect(createOnsetPicker()(ONSET_FLOOR, 0)).toBe(false);
  });

  it('compares with the middle value of the recent strengths, in order', () => {
    const pick = createOnsetPicker();
    pick(0.01, 0);
    pick(0.1, 1000);
    pick(0.02, 2000);
    expect(pick(0.05, 3000)).toBe(true);
  });

  it('looks back 43 frames', () => {
    const pick = createOnsetPicker();
    let time = 0;
    for (let frame = 0; frame < 22; frame++) pick(0, (time += 1000));
    for (let frame = 0; frame < 21; frame++) pick(1, (time += 1000));
    expect(pick(0.5, time + 1000)).toBe(true);
  });

  it('moves by Depth of a range that does not start at 0', () => {
    const spec = { range: { min: 1, max: 3 } };
    expect(offsetOf({ depth: 1, direction: 'up' }, spec, 1)).toBe(2);
  });
});
