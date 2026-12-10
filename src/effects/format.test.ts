import { describe, expect, it } from 'vitest';
import {
  defaultSettings,
  historyEffect,
  plainEffect,
  sameValue,
  settingFloats,
  settingsSchema,
  shaderFields,
  shaderName,
  shaderNumbers,
  undoName,
  type PlainEffect,
  type Setting,
} from './format';
import tint from './test-tint';

const SETTINGS = tint.settings;
const accepts = (values: object) =>
  settingsSchema(SETTINGS).safeParse(values).success;
const defaults = defaultSettings(SETTINGS);

describe('an effect file', () => {
  it('declares a plain or a history effect', () => {
    expect(tint.kind).toBe('plain');
    expect(
      historyEffect({
        id: 'time.hold',
        version: 1,
        family: 'time',
        name: 'Hold',
        about: 'Holds the picture',
        picture: '#15171b',
        settings: [{ kind: 'switch', key: 'on', label: 'On', default: false }],
        frames: 1,
        step: ({ on }) => ({
          read: 0,
          after: undefined,
          uniforms: new Float32Array([Number(on)]),
        }),
      }).kind,
    ).toBe('history');
    expect(plainEffect({ ...(tint as PlainEffect) }).kind).toBe('plain');
  });

  it('has every setting at its default, in order', () => {
    expect(defaults).toEqual({
      strength: 0.5,
      'hue-angle': 180,
      'keep-luma': true,
      mode: 'screen',
    });
    expect(Object.keys(defaults)).toEqual(SETTINGS.map(({ key }) => key));
  });
});

describe('the check of saved settings', () => {
  it('accepts the defaults and the ends of each range', () => {
    expect(accepts(defaults)).toBe(true);
    expect(accepts({ ...defaults, strength: 0 })).toBe(true);
    expect(accepts({ ...defaults, strength: 1 })).toBe(true);
    expect(accepts({ ...defaults, 'hue-angle': 360, mode: 'multiply' })).toBe(
      true,
    );
  });

  it.each([
    ['a number past its range', { strength: 1.01 }],
    ['a number under its range', { strength: -0.01 }],
    ['a fraction for a whole number', { 'hue-angle': 0.5 }],
    ['a number for a switch', { 'keep-luma': 1 }],
    ['a text for a number', { strength: '1' }],
    ['an unknown choice', { mode: 'add' }],
    ['an unknown key', { extra: 1 }],
  ])('refuses %s', (_name, change) => {
    expect(accepts({ ...defaults, ...change })).toBe(false);
  });

  it('refuses a missing setting', () => {
    const rest: Partial<typeof defaults> = { ...defaults };
    delete rest.mode;
    expect(accepts(rest)).toBe(false);
  });

  it('keeps a fraction where the number is not whole', () => {
    expect(accepts({ ...defaults, strength: 0.333 })).toBe(true);
  });
});

describe('a color setting', () => {
  const COLORED: readonly Setting[] = [
    { kind: 'color', key: 'key', label: 'Key', default: [0, 1, 0] },
  ];
  const takes = (key: unknown) =>
    settingsSchema(COLORED).safeParse({ key }).success;

  it('starts on a copy of its default', () => {
    const [setting] = COLORED;
    const start = defaultSettings(COLORED);
    expect(start).toEqual({ key: [0, 1, 0] });
    expect(start.key).not.toBe(setting?.default);
  });

  it('is the same value as another color with the same parts', () => {
    expect(sameValue([0, 1, 0], [0, 1, 0])).toBe(true);
    expect(sameValue([0, 1, 0], [0, 1, 0.5])).toBe(false);
    expect(sameValue([0, 1, 0], 1)).toBe(false);
    expect(sameValue(1, [0, 1, 0])).toBe(false);
    expect(sameValue(0.5, 0.5)).toBe(true);
    expect(sameValue('a', 'b')).toBe(false);
  });

  it('takes three parts from 0 to 1', () => {
    expect(takes([0, 0.5, 1])).toBe(true);
  });

  it.each([
    ['a part over 1', [1.01, 0, 0]],
    ['a part under 0', [0, -0.01, 0]],
    ['two parts', [0, 0]],
    ['four parts', [0, 0, 0, 1]],
    ['a number', 1],
  ])('refuses %s', (_name, value) => {
    expect(takes(value)).toBe(false);
  });
});

describe('the Undo name of a setting', () => {
  const named = (label: string, undo?: string): Setting => ({
    kind: 'switch',
    key: 'k',
    label,
    default: false,
    ...(undo === undefined ? {} : { undo }),
  });

  it.each([
    ['Brightness (%)', 'Change brightness'],
    ['Position X per second (%)', 'Change position X per second'],
    ['Gamma', 'Change gamma'],
    ['Mix (dry) level (%)', 'Change mix (dry) level'],
  ])('of "%s" is "%s"', (label, name) => {
    expect(undoName(named(label))).toBe(name);
  });

  it('is the one the file gives, when it gives one', () => {
    expect(undoName(named('Frozen', 'Freeze or release'))).toBe(
      'Freeze or release',
    );
  });
});

describe('the numbers a plain effect gives its shader', () => {
  const plain = tint as PlainEffect;

  it('names a setting with underscores for dashes', () => {
    expect(shaderName('drift-x-rate')).toBe('drift_x_rate');
    expect(shaderName('amount')).toBe('amount');
  });

  it('are its settings in order: a switch as 0 or 1, a choice as its index', () => {
    const unpacked: PlainEffect = { ...plain };
    delete unpacked.pack;
    expect(
      shaderNumbers(unpacked, {
        strength: 0.25,
        'hue-angle': 90,
        'keep-luma': false,
        mode: 'multiply',
      }),
    ).toEqual([0.25, 90, 0, 0]);
    expect(shaderNumbers(unpacked, defaults)).toEqual([0.5, 180, 1, 1]);
  });

  it("takes its pack's numbers in place of the saved ones", () => {
    expect(shaderNumbers(plain, { ...defaults, 'hue-angle': 90 })).toEqual([
      0.5,
      Math.PI / 2,
      1,
      1,
    ]);
    const choice: PlainEffect = { ...plain, pack: () => ({ mode: 7 }) };
    expect(shaderNumbers(choice, defaults)).toEqual([0.5, 180, 1, 7]);
    const zero: PlainEffect = { ...plain, pack: () => ({ mode: 0 }) };
    expect(shaderNumbers(zero, defaults)).toEqual([0.5, 180, 1, 0]);
  });

  it('puts each color first, as four numbers, then the other settings', () => {
    const keyed: PlainEffect = {
      ...plain,
      settings: [
        ...plain.settings,
        { kind: 'color', key: 'key-color', label: 'Key', default: [0, 1, 0] },
        { kind: 'color', key: 'edge', label: 'Edge', default: [1, 1, 1] },
      ],
    };
    delete keyed.pack;
    expect(
      shaderNumbers(keyed, {
        ...defaults,
        'key-color': [0.25, 0.5, 0.75],
        edge: [1, 0, 0],
      }),
    ).toEqual([0.25, 0.5, 0.75, 1, 1, 0, 0, 1, 0.5, 180, 1, 1]);
    expect(shaderFields(keyed)).toEqual([
      'key_color: vec4f,',
      'edge: vec4f,',
      'strength: f32,',
      'hue_angle: f32,',
      'keep_luma: f32,',
      'mode: f32,',
    ]);
    expect(settingFloats(keyed)).toBe(12);
  });

  it('rounds the numbers after the colors up to whole groups of four', () => {
    expect(settingFloats(plain)).toBe(4);
    expect(settingFloats({ ...plain, derived: ['spare'] })).toBe(8);
  });

  it('adds its derived numbers after the settings, from its pack', () => {
    const derived: PlainEffect = {
      ...plain,
      derived: ['turn-cos', 'turn-sin'],
      pack: (values) => ({
        'turn-cos': Number(values['hue-angle']) / 100,
        'turn-sin': -1,
      }),
    };
    expect(shaderNumbers(derived, { ...defaults, 'hue-angle': 90 })).toEqual([
      0.5, 90, 1, 1, 0.9, -1,
    ]);
    const missing: PlainEffect = { ...derived, pack: () => ({}) };
    expect(shaderNumbers(missing, defaults)).toEqual([0.5, 180, 1, 1, 0, 0]);
  });
});
