import { describe, expect, it } from 'vitest';
import { contractProblems } from './contract';
import {
  births,
  EMITTER_BYTES,
  EMITTER_SETTING_FLOATS,
  emitterStep,
  ENGINE_SETTINGS,
  FIELD_CELLS,
  FLOCK_MOST,
  freshEmitter,
  MOTIONS,
  packEmitterSettings,
  POOL,
  STEP_FLOATS,
  type EmitterState,
} from './emitter';
import particles from './emit/particles';
import {
  defaultSettings,
  emitterEffect,
  settingsSchema,
  shownWith,
  type SettingValue,
} from './format';

const defaults = (): Record<string, SettingValue> =>
  defaultSettings(particles.settings);

const values = (changes: Record<string, SettingValue> = {}) => ({
  ...defaults(),
  ...changes,
});

const running = (changes: Partial<EmitterState> = {}): EmitterState => ({
  ...freshEmitter(),
  lastDrawnMs: 0,
  beat: 4,
  ...changes,
});

const frame = { seconds: 0.5, beat: 4.2, aspect: 16 / 9, levels: undefined };

describe('the Emit effects', () => {
  it('Particles holds to the effect contract', () => {
    expect(contractProblems('./emit/particles.ts', particles)).toEqual([]);
  });

  it('Particles add light: glowing dots born on the bright parts', () => {
    const p = defaults();
    expect([p.blend, p.shape, p.born]).toEqual(['add', 'dot', 'bright']);
  });

  it('refuses an emitter whose settings are not the engine’s', () => {
    const broken = emitterEffect({
      ...particles,
      settings: particles.settings.slice(1),
    });
    expect(contractProblems('./emit/particles.ts', broken)).toContain(
      "Its settings are not the emitter engine's: use `emitterSettings`.",
    );
  });

  it('keeps about 6.6 MB per render: two pools, the deaths, the birth map, the flock, its two pictures', () => {
    expect(POOL).toBe(128 * 128);
    expect(FIELD_CELLS).toBe(87_381);
    expect(FLOCK_MOST).toBe(3072);
    expect(EMITTER_BYTES).toBe(
      2 * 16_384 * 64 +
        16 +
        16_384 * 32 +
        87_381 * 32 +
        3072 * 32 +
        2 * 256 * 256 * 8,
    );
  });
});

describe('births', () => {
  it('owes Amount per second; a fraction carries to the next frame', () => {
    const born = births(values({ amount: 3 }), running(), {
      seconds: 0.5,
      beat: 4.2,
    });
    expect(born).toEqual({ count: 1, carry: 0.5, prewarm: false });
    const next = births(values({ amount: 3 }), running({ carry: 0.5 }), {
      seconds: 0.5,
      beat: 4.4,
    });
    expect(next.count).toBe(2);
    expect(next.carry).toBeCloseTo(0);
  });

  it('adds Burst once on a new beat, never on the first frame', () => {
    const v = values({ amount: 0, burst: 50 });
    expect(
      births(v, running({ beat: 4 }), { seconds: 0.1, beat: 5.01 }).count,
    ).toBe(50);
    expect(
      births(v, running({ beat: 5 }), { seconds: 0.1, beat: 5.5 }).count,
    ).toBe(0);
    expect(births(v, freshEmitter(), { seconds: 0.1, beat: 5.01 }).count).toBe(
      0,
    );
    expect(births(v, running(), { seconds: 0.1, beat: undefined }).count).toBe(
      0,
    );
  });

  it('Prewarm: the first frame brings the crowd a steady stream keeps alive', () => {
    const v = values({ amount: 300, life: 2, prewarm: true });
    expect(births(v, freshEmitter(), { seconds: 0, beat: undefined })).toEqual({
      count: 600,
      carry: 0,
      prewarm: true,
    });
    const cold = values({ amount: 300, life: 2, prewarm: false });
    expect(
      births(cold, freshEmitter(), { seconds: 0, beat: undefined }),
    ).toEqual({
      count: 0,
      carry: 0,
      prewarm: false,
    });
  });

  it('never asks for more than the pool', () => {
    const v = values({ amount: 2000, burst: 2000, life: 8, prewarm: true });
    expect(births(v, freshEmitter(), { seconds: 0.2, beat: 1 }).count).toBe(
      POOL,
    );
  });
});

describe('one frame of an emitter', () => {
  it('packs this frame’s numbers for the shaders', () => {
    const { numbers } = emitterStep(
      values({ amount: 4 }),
      running({ cursor: 10, time: 2, frames: 7 }),
      1000,
      { ...frame, levels: { invert: 1, strength: 0.5 } },
    );
    expect(numbers).toHaveLength(STEP_FLOATS);
    expect([...numbers]).toEqual([
      0.5,
      2.5,
      expect.closeTo(16 / 9, 5),
      7,
      10,
      2,
      0,
      POOL,
      1,
      1,
      0.5,
      0,
    ]);
  });

  it('moves the cursor past the newborns, round the pool, and keeps the beat', () => {
    const { state } = emitterStep(
      values({ amount: 10 }),
      running({ cursor: POOL - 2 }),
      1500,
      frame,
    );
    expect(state).toEqual({
      cursor: 3,
      carry: 0,
      beat: 4,
      lastDrawnMs: 1500,
      time: 0.5,
      frames: 1,
    });
  });

  it('Flock: births go round its own ring, never past it', () => {
    const { numbers, state } = emitterStep(
      values({ amount: 10, motion: 'flock' }),
      running({ cursor: FLOCK_MOST - 2 }),
      1500,
      frame,
    );
    expect([numbers[4], numbers[5], numbers[7]]).toEqual([
      FLOCK_MOST - 2,
      5,
      FLOCK_MOST,
    ]);
    expect(state.cursor).toBe(3);
  });

  it('Flock: a cursor left past its ring by another motion comes back inside', () => {
    const { numbers, state } = emitterStep(
      values({ amount: 10, motion: 'flock' }),
      running({ cursor: FLOCK_MOST + 7 }),
      1500,
      frame,
    );
    expect(numbers[4]).toBe(7);
    expect(state.cursor).toBe(12);
  });

  it('Flock: never asks for more than its ring', () => {
    const { numbers } = emitterStep(
      values({
        amount: 2000,
        burst: 2000,
        life: 8,
        prewarm: true,
        motion: 'flock',
      }),
      freshEmitter(),
      0,
      { ...frame, beat: undefined, seconds: 0 },
    );
    expect(numbers[5]).toBe(FLOCK_MOST);
  });

  it('says no mask when the effect has none: born wherever the picture says', () => {
    const { numbers } = emitterStep(values(), running(), 0, frame);
    expect([...numbers.slice(8, 11)]).toEqual([0, 0, 1]);
  });
});

describe('the settings, packed', () => {
  it('in engine order: hues in turns, angles in radians, choices by place', () => {
    const packed = packEmitterSettings(
      values({ hue: 90, angle: 180, motion: 'fall', blend: 'over' }),
    );
    expect(packed).toHaveLength(EMITTER_SETTING_FLOATS);
    const at = (key: string) =>
      packed[ENGINE_SETTINGS.findIndex((setting) => setting.key === key)];
    expect(at('hue')).toBeCloseTo(0.25);
    expect(at('angle')).toBeCloseTo(Math.PI);
    expect(at('motion')).toBe(3);
    expect(at('blend')).toBe(1);
    expect(at('prewarm')).toBe(1);
    expect(at('amount')).toBe(300);
  });
});

describe('a project saved before a setting was added', () => {
  const schema = settingsSchema(ENGINE_SETTINGS);
  const saved = (without: string) =>
    Object.fromEntries(
      Object.entries(values()).filter(([key]) => key !== without),
    );

  it('opens with the added setting at its default', () => {
    const read = schema.safeParse(saved('depth'));
    expect(read.success && read.data.depth).toBe(0.6);
    expect(schema.safeParse(saved('collide')).success).toBe(true);
  });

  it('opens with every added setting missing, each at its default', () => {
    const added = ENGINE_SETTINGS.filter(
      (setting) => 'added' in setting && setting.added,
    );
    const keys = added.map((setting) => setting.key);
    expect(keys).toEqual([
      'depth',
      'center-x',
      'center-y',
      'reach-heights',
      'keep-apart',
      'align',
      'together',
      'collide',
      'threshold',
      'bounce',
      'end',
      'pieces',
      'pieces-speed-heights-per-second',
      'pieces-life',
      'pieces-size',
    ]);
    const old = Object.fromEntries(
      Object.entries(values()).filter(([key]) => !keys.includes(key)),
    );
    const read = schema.safeParse(old);
    expect(read.success).toBe(true);
    for (const setting of added) {
      expect(read.success && read.data[setting.key]).toBe(setting.default);
    }
  });

  it('still needs every setting the effect had', () => {
    expect(schema.safeParse(saved('speed-heights-per-second')).success).toBe(
      false,
    );
  });
});

describe('Toward you', () => {
  const shown = (motion: string) =>
    ENGINE_SETTINGS.filter((setting) => shownWith(setting, { motion })).map(
      (setting) => setting.key,
    );

  it('keeps every motion at the number the shader’s motion() switches on', () => {
    expect(MOTIONS.map(({ value }) => value)).toEqual([
      'burst',
      'outward',
      'rise',
      'fall',
      'drift',
      'angle',
      'follow',
      'slide',
      'edges-out',
      'movement',
      'toward',
      'flock',
    ]);
  });

  it('packs Toward you as motion 10, as the shader reads it', () => {
    const packed = packEmitterSettings(values({ motion: 'toward' }));
    const motion = ENGINE_SETTINGS.findIndex(({ key }) => key === 'motion');
    expect(packed[motion]).toBe(10);
  });

  it('shows Depth, Center X and Y, and Spread only with it', () => {
    expect(shown('toward')).toEqual(
      expect.arrayContaining(['depth', 'center-x', 'center-y', 'spread']),
    );
    expect(shown('burst')).not.toContain('depth');
    expect(shown('burst')).not.toContain('center-x');
  });
});

describe('When it dies', () => {
  it('shows the pieces’ rows only when it bursts', () => {
    const shown = (end: string) =>
      ENGINE_SETTINGS.filter((setting) => shownWith(setting, { end }))
        .map((setting) => setting.key)
        .filter((key) => key.startsWith('pieces'));
    expect(shown('fades')).toEqual([]);
    expect(shown('bursts')).toEqual([
      'pieces',
      'pieces-speed-heights-per-second',
      'pieces-life',
      'pieces-size',
    ]);
  });
});

describe('Shape Layer', () => {
  it('hides Glow, Streak, Color from, Hue and Saturation: a sprite keeps its own colors', () => {
    const looks = [
      'glow-core-sizes',
      'streak',
      'color',
      'hue',
      'saturation',
      'opacity',
    ];
    const shown = (shape: string) =>
      ENGINE_SETTINGS.filter((setting) =>
        shownWith(setting, { shape, color: 'hue' }),
      )
        .map((setting) => setting.key)
        .filter((key) => looks.includes(key));
    expect(shown('layer')).toEqual(['opacity']);
    for (const shape of ['dot', 'spark', 'ring', 'puff']) {
      expect(shown(shape)).toEqual(looks);
    }
  });

  it('says whether it has its layer’s picture: the draw falls back to dots', () => {
    const at = (sprite?: boolean) =>
      emitterStep(values(), running(), 0, {
        ...frame,
        ...(sprite !== undefined && { sprite }),
      }).numbers[11];
    expect(at(true)).toBe(1);
    expect(at(false)).toBe(0);
    expect(at()).toBe(0);
  });
});

describe('Bounce on', () => {
  it('shows Threshold and Bounce only when it bounces on something', () => {
    const shown = (collide: string) =>
      ENGINE_SETTINGS.filter((setting) => shownWith(setting, { collide }))
        .map((setting) => setting.key)
        .filter((key) => key === 'threshold' || key === 'bounce');
    expect(shown('nothing')).toEqual([]);
    expect(shown('bright')).toEqual(['threshold', 'bounce']);
    expect(shown('dark')).toEqual(['threshold', 'bounce']);
  });

  it('packs its choice by place: Nothing 0, Bright parts 1, Dark parts 2', () => {
    const collide = ENGINE_SETTINGS.findIndex(({ key }) => key === 'collide');
    expect(packEmitterSettings(values({ collide: 'dark' }))[collide]).toBe(2);
  });
});

describe('the engine’s settings', () => {
  it('pins every setting: its range, its default, whole numbers', () => {
    const table = ENGINE_SETTINGS.map((setting) => {
      if (setting.kind !== 'number') {
        return `${setting.key}: ${setting.kind} ${String(setting.default)}`;
      }
      const { min, max } = setting.range;
      const whole = setting.whole ? ' whole' : '';
      return `${setting.key}: ${String(min)}..${String(max)} ${String(setting.default)}${whole}`;
    });
    expect(table).toEqual([
      'amount: 0..2000 0 whole',
      'burst: 0..2000 0 whole',
      'born: choice everywhere',
      'prewarm: switch true',
      'motion: choice burst',
      'angle: 0..360 90',
      'spread: 0..180 0',
      'follow: choice point',
      'target-x: 0..1 0.5',
      'target-y: 0..1 0.5',
      'pull: 0..10 2',
      'spin: -10..10 0',
      'depth: 0..1 0.6',
      'center-x: 0..1 0.5',
      'center-y: 0..1 0.5',
      'reach-heights: 0.01..0.2 0.05',
      'keep-apart: 0..2 1',
      'align: 0..2 1',
      'together: 0..2 1',
      'speed-heights-per-second: 0..2 0',
      'drag: 0..5 0',
      'turbulence: 0..2 0',
      'gravity-heights-per-second-squared: 0..2 0',
      'gravity-angle: 0..360 270',
      'edge: choice leave',
      'collide: choice nothing',
      'threshold: 0..1 0.5',
      'bounce: 0..1 0.7',
      'shape: choice dot',
      'core-radius-heights: 0.0005..0.2 0.01',
      'glow-core-sizes: 0..8 0',
      'brightness: 0..3 1',
      'streak: 0..1 0',
      'color: choice pixel',
      'hue: 0..360 40',
      'saturation: 0..1 0.6',
      'opacity: 0..1 1',
      'blend: choice add',
      'life: 0.1..8 1',
      'variation: 0..1 0',
      'end-size: 0..4 1',
      'color-change: 0..1 0',
      'end-hue: 0..360 0',
      'end: choice fades',
      'pieces: 1..64 12 whole',
      'pieces-speed-heights-per-second: 0..2 0.4',
      'pieces-life: 0.1..4 0.8',
      'pieces-size: 0.05..1 0.5',
    ]);
  });

  it('packs every hue as turns and every angle as radians', () => {
    const packed = packEmitterSettings(
      values({ 'end-hue': 180, spread: 90, 'gravity-angle': 270 }),
    );
    const at = (key: string) =>
      packed[ENGINE_SETTINGS.findIndex((setting) => setting.key === key)];
    expect(at('end-hue')).toBeCloseTo(0.5);
    expect(at('spread')).toBeCloseTo(Math.PI / 2);
    expect(at('gravity-angle')).toBeCloseTo((3 * Math.PI) / 2);
  });

  it('starts a fresh pool at its first slot; a mask at Strength 0 keeps 0', () => {
    const { numbers } = emitterStep(values({ amount: 0 }), freshEmitter(), 0, {
      ...frame,
      levels: { invert: 0, strength: 0 },
    });
    expect(numbers[4]).toBe(0);
    expect([...numbers.slice(8, 11)]).toEqual([1, 0, 0]);
  });
});
