import { describe, expect, it } from 'vitest';
import { contractProblems, idOfPath, whenProblems } from './contract';
import { FILES } from './files';
import {
  defaultSettings,
  shownWith,
  type EffectFile,
  type ShownWhen,
  type PlainEffect,
  type Setting,
  type SettingValue,
} from './format';
import { EFFECTS, effectsIn } from './index';
import { IDLE_CASES, shownFields } from './test-idle-cases';
import tint from './test-tint';
import { maskFile } from '../masks/format/registry';

describe('every effect file', () => {
  it('is picked up: each family folder file, tests aside', () => {
    const paths = Object.keys(FILES);
    expect(paths).toEqual(
      expect.arrayContaining([
        './color/adjustment.ts',
        './time/echo.ts',
        './time/feedback.ts',
        './time/freeze.ts',
        './time/trails.ts',
      ]),
    );
    for (const path of paths) {
      expect(path).toMatch(/^\.\/[a-z]+\/[a-z0-9-]+\.ts$/);
    }
  });

  it.each(Object.keys(FILES))('%s keeps the contract', (path) => {
    const [effect] = effectsIn({ [path]: FILES[path] });
    expect(contractProblems(path, effect!)).toEqual([]);
  });

  it('starts with mask kinds this version has', () => {
    const kinds = EFFECTS.flatMap((effect) => effect.startMasks ?? []);
    expect(kinds).toContain('shape');
    for (const kind of kinds) expect(maskFile(kind), kind).toBeDefined();
  });

  it('has an ID no other effect has', () => {
    const ids = EFFECTS.map((effect) => effect.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('changes nothing at its defaults only where its file says so', () => {
    const idleAtDefaults = EFFECTS.filter(
      (effect) =>
        effect.kind === 'plain' &&
        effect.idle?.(defaultSettings(effect.settings)) === true,
    ).map((effect) => effect.id);
    expect(idleAtDefaults).toEqual([
      'transform.transform',
      'color.adjustment',
      'color.hue-shift',
    ]);
  });

  it.each(IDLE_CASES.map((one) => [one.effect.id, one.values, one] as const))(
    '%s changes nothing at %j, on the GPU too',
    (id, values, one) => {
      const effect = EFFECTS.find((file) => file.id === id);
      if (effect?.kind !== 'plain') throw new Error(`${id} is not plain.`);
      const all = { ...defaultSettings(effect.settings), ...values };
      expect(effect.idle?.(all)).toBe(true);
      expect(shownFields(one)).toHaveLength(Object.keys(values).length);
    },
  );

  it('has a case to prove on the GPU for each effect that can change nothing', () => {
    const idling = EFFECTS.filter(
      (effect) => effect.kind === 'plain' && effect.idle,
    ).map((effect) => effect.id);
    const proven = new Set(IDLE_CASES.map((one) => one.effect.id));
    expect(idling.filter((id) => !proven.has(id))).toEqual([]);
  });

  it('gives e2e each idle value as a field label and the text to type: percent ×100, no float noise', () => {
    const [anchor] = IDLE_CASES.filter(
      (one) =>
        one.effect.id === 'transform.transform' && 'anchor-x' in one.values,
    );
    if (!anchor) throw new Error('No anchor case.');
    expect(shownFields(anchor)).toEqual([
      ['Anchor X (%)', '20'],
      ['Anchor Y (%)', '90'],
    ]);
    const [turned] = IDLE_CASES.filter(
      (one) => one.effect.id === 'color.hue-shift' && 'hue' in one.values,
    );
    if (!turned) throw new Error('No hue case.');
    expect(shownFields(turned)).toEqual([
      ['Hue (°)', '90'],
      ['Amount (%)', '0'],
    ]);
    expect(() =>
      shownFields({ effect: tint, values: { 'keep-luma': 0 } }),
    ).toThrow('color.tint has no number setting keep-luma.');
    expect(() => shownFields({ effect: tint, values: { missing: 0 } })).toThrow(
      'color.tint has no number setting missing.',
    );
  });

  it('draws again as soon as one value moves off neutral', () => {
    const moved: [string, Record<string, SettingValue>][] = [
      ['color.adjustment', { gamma: 1.2 }],
      ['color.adjustment', { saturation: 0.1 }],
      ['color.adjustment', { contrast: 0.1 }],
      ['color.levels', { 'input-black': 0.1 }],
      ['color.levels', { 'input-white': 0.9 }],
      ['color.levels', { 'output-black': 0.1 }],
      ['color.levels', { 'output-white': 0.9 }],
      ['color.invert', { amount: 0, 'invert-alpha': true }],
      ['distort.glow', { intensity: 0, original: 0.5 }],
      ['transform.crop-pad', { left: 0, right: 0, top: 0, bottom: 0.1 }],
      ['transform.crop-pad', { left: 0, right: 0, top: 0.1, bottom: 0 }],
      ['transform.crop-pad', { left: 0, right: 0.1, top: 0, bottom: 0 }],
      ['transform.transform', { 'position-x': 0.1 }],
      ['transform.transform', { 'position-y': 0.1 }],
      ['transform.transform', { scale: 0.5 }],
      ['transform.transform', { width: 0.5 }],
      ['transform.transform', { height: 0.5 }],
      ['transform.transform', { rotation: 10 }],
      ['transform.perspective', { 'top-left-x': 0.1 }],
      ['transform.perspective', { 'top-left-y': 0.1 }],
      ['transform.perspective', { 'top-right-x': 0.9 }],
      ['transform.perspective', { 'top-right-y': 0.1 }],
      ['transform.perspective', { 'bottom-right-x': 0.9 }],
      ['transform.perspective', { 'bottom-right-y': 0.9 }],
      ['transform.perspective', { 'bottom-left-x': 0.1 }],
      ['transform.perspective', { 'bottom-left-y': 0.9 }],
    ];
    for (const [id, values] of moved) {
      const effect = EFFECTS.find((one) => one.id === id);
      if (effect?.kind !== 'plain') throw new Error(`${id} is not plain.`);
      const all = { ...defaultSettings(effect.settings), ...values };
      expect(effect.idle?.(all), `${id} ${JSON.stringify(values)}`).toBe(false);
    }
  });
});

describe('the contract', () => {
  const plain = tint as PlainEffect;
  const problems = (change: Partial<PlainEffect>, path = './color/tint.ts') =>
    contractProblems(path, { ...plain, ...change });
  const withSetting = (setting: Setting) =>
    problems({ settings: [...plain.settings, setting] });
  const number: Setting = {
    kind: 'number',
    key: 'extra',
    label: 'Extra',
    range: { min: 0, max: 1 },
    default: 0,
  };

  it('takes file extensions as lowercase letters and digits only', () => {
    const file = (extensions: string[]) =>
      problems({ file: { label: 'LUT', extensions } });
    expect(file(['cube', 'mp4'])).toEqual([]);
    expect(file(['.cube', 'CUBE', 'c|b', ''])).toEqual([
      'Its file extension ".cube" is not lowercase letters and digits.',
      'Its file extension "CUBE" is not lowercase letters and digits.',
      'Its file extension "c|b" is not lowercase letters and digits.',
      'Its file extension "" is not lowercase letters and digits.',
    ]);
  });

  it('reads an ID from a folder and a file name', () => {
    expect(idOfPath('./color/adjustment.ts')).toBe('color.adjustment');
  });

  it('accepts a well-formed effect, with one more setting too', () => {
    expect(problems({})).toEqual([]);
    expect(withSetting(number)).toEqual([]);
    expect(problems({ version: 2 })).toEqual([]);
  });

  it.each([
    [
      { id: 'color.other' },
      'Its ID is "color.other"; its folder and file name make it "color.tint".',
    ],
    [{ family: 'time' }, 'Its family "time" is not the folder it is in.'],
    [{ family: 'glitch' }, 'Its family "glitch" is not the folder it is in.'],
    [{ version: 0 }, 'Its version is not a whole number from 1.'],
    [{ version: 1.5 }, 'Its version is not a whole number from 1.'],
    [{ name: ' ' }, 'It has no name.'],
    [{ about: ' ' }, 'It has no one-line description (`about`).'],
    [
      { about: 'The effect tints' },
      'Its description opens with "The effect": the card already says what it is.',
    ],
    [
      { about: 'Tints.' },
      'Its description ends with a period: write a fragment.',
    ],
    [
      { about: 'Tints the picture with one warm color, then more' },
      'Its description has 9 words: 8 at most.',
    ],
    [{ picture: ' ' }, 'It has no `picture`: a CSS background for its card.'],
    [{ settings: [] }, 'It has no setting.'],
    [
      { fragment: 'fn main() { previous; settings.x; }' },
      'Its WGSL has no `@fragment fn fragment(` entry.',
    ],
    [
      { fragment: '@fragment fn fragment() { settings.x; }' },
      'Its WGSL never reads the input, `previous`.',
    ],
    [
      { fragment: '@fragment fn fragment() { previous; }' },
      'Its WGSL never reads a setting, `settings.<key>`.',
    ],
    [
      { soft: { radius: 'x', combine: 'fn combine() { settings.x; }' } },
      'It has a `fragment` and `soft`: one or the other.',
    ],
    [{ fragment: undefined }, 'It has no `fragment` and no `soft`.'],
    [
      {
        fragment: undefined,
        soft: { radius: 'x', combine: 'fn mix() { settings.x; }' },
      },
      'Its `combine` has no `fn combine(`.',
    ],
    [
      {
        fragment: undefined,
        soft: { radius: 'x', combine: 'fn combine() { }' },
      },
      'Its `combine` never reads a setting, `settings.<key>`.',
    ],
    [
      {
        fragment: undefined,
        soft: {
          radius: 'x',
          spread: 'fn light() { settings.x; }',
          combine: 'fn combine() { settings.x; }',
        },
      },
      'Its `spread` has no `fn spread(`.',
    ],
    [
      {
        fragment: undefined,
        soft: {
          radius: 'x',
          spread: 'fn spread() { }',
          combine: 'fn combine() { settings.x; }',
        },
      },
      'Its `spread` never reads a setting, `settings.<key>`.',
    ],
  ] as [Partial<PlainEffect>, string][])('refuses %j', (change, problem) => {
    expect(problems(change)).toEqual([problem]);
  });

  it('refuses a family that is not the folder, whatever the ID says', () => {
    expect(
      contractProblems('./other/tint.ts', {
        ...plain,
        id: 'other.tint',
        family: 'other' as PlainEffect['family'],
      }),
    ).toEqual(['Its family "other" is not the folder it is in.']);
    expect(
      contractProblems('./time/tint.ts', {
        ...plain,
        id: 'time.tint',
      }),
    ).toEqual(['Its family "color" is not the folder it is in.']);
  });

  it.each([
    [
      { ...number, key: 'Extra' },
      'The key "Extra" is not lowercase words joined by dashes.',
    ],
    [
      { ...number, key: 'extra_one' },
      'The key "extra_one" is not lowercase words joined by dashes.',
    ],
    [
      { ...number, key: '-extra' },
      'The key "-extra" is not lowercase words joined by dashes.',
    ],
    [{ ...number, key: 'bypassed' }, 'The key "bypassed" is kept for the app.'],
    [{ ...number, label: ' ' }, 'The setting "extra" has no label.'],
    [
      { ...number, range: { min: 0, max: 0 } },
      'The range of "extra" is empty.',
    ],
    [
      { ...number, key: 'strength' },
      'The key "strength" is used more than once.',
    ],
    [
      { ...number, default: 2 },
      'The default of "extra" is not a value it takes: Too big: expected number to be <=1',
    ],
    [
      { ...number, whole: true, default: 0.5 },
      'The default of "extra" is not a value it takes: Invalid input: expected int, received number',
    ],
  ] as [Setting, string][])('refuses the setting %j', (setting, problem) => {
    expect(withSetting(setting)).toEqual([problem]);
  });

  it('accepts a soft effect, with or without its spread', () => {
    const soft = {
      radius: 'strength',
      combine: 'fn combine(i: vec4f, r: vec4f) -> vec4f { settings.strength; }',
    };
    const withoutFragment: PlainEffect = { ...plain };
    delete withoutFragment.fragment;
    const softly = (given: NonNullable<PlainEffect['soft']>) =>
      contractProblems('./color/tint.ts', { ...withoutFragment, soft: given });
    expect(softly(soft)).toEqual([]);
    expect(
      softly({
        ...soft,
        spread: 'fn spread(c: vec4f) -> vec4f { settings.x; }',
      }),
    ).toEqual([]);
  });

  it('accepts keys of words and digits joined by dashes', () => {
    expect(withSetting({ ...number, key: 'band-2-gain' })).toEqual([]);
    expect(withSetting({ ...number, key: 'x' })).toEqual([]);
  });

  it('accepts derived numbers its pack gives, named apart from its settings', () => {
    expect(
      problems({
        derived: ['turn-cos', 'turn-sin'],
        pack: () => ({ 'turn-cos': 1, 'turn-sin': 0 }),
      }),
    ).toEqual([]);
  });

  it.each([
    [
      ['Turn'],
      () => ({ Turn: 1 }),
      'The derived number "Turn" is not lowercase words joined by dashes.',
    ],
    [
      ['hue-angle'],
      () => ({ 'hue-angle': 1 }),
      'The key "hue_angle" is used more than once.',
    ],
    [
      ['turn-cos'],
      () => ({}),
      'Its pack gives no number for the derived "turn-cos".',
    ],
  ])('refuses the derived numbers %j', (derived, pack, problem) => {
    expect(problems({ derived, pack })).toEqual([problem]);
  });

  it('refuses two keys the shader would see as one name', () => {
    expect(
      problems({
        settings: [
          { ...number, key: 'hue-angle' },
          { ...number, key: 'hue-angle' },
        ],
      }),
    ).toEqual(['The key "hue_angle" is used more than once.']);
  });

  it.each([
    [
      [{ value: 'a', label: 'A' }],
      '"extra" needs at least two different choices.',
    ],
    [
      [
        { value: 'a', label: 'A' },
        { value: 'a', label: 'B' },
      ],
      '"extra" needs at least two different choices.',
    ],
    [
      [
        { value: 'a', label: 'A' },
        { value: 'b', label: ' ' },
      ],
      'A choice of "extra" has no label.',
    ],
  ])('refuses the choices %j', (choices, problem) => {
    expect(
      withSetting({
        kind: 'choice',
        key: 'extra',
        label: 'Extra',
        choices,
        default: 'a',
      }),
    ).toEqual([problem]);
  });

  it('refuses a choice default that is not a choice', () => {
    const [problem] = withSetting({
      kind: 'choice',
      key: 'extra',
      label: 'Extra',
      choices: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ],
      default: 'c',
    });
    expect(problem).toContain('The default of "extra" is not a value it takes');
  });

  it.each([0, 1.5, -1])(
    'refuses a history effect keeping %s frames',
    (frames) => {
      const history = EFFECTS.find((effect) => effect.id === 'time.echo')!;
      expect(
        contractProblems('./time/echo.ts', {
          ...history,
          frames,
        } as EffectFile),
      ).toEqual(['A history effect keeps at least one frame.']);
    },
  );
});

describe('the picked-up effects', () => {
  it('fails on a file with no default export', () => {
    expect(() => effectsIn({ './color/empty.ts': {} })).toThrow(
      './color/empty.ts has no default export.',
    );
  });

  it('lists effects by family, then by name', () => {
    const named = (family: string, name: string) => ({
      default: { ...tint, family, name } as EffectFile,
    });
    expect(
      effectsIn({
        a: named('time', 'Echo'),
        b: named('color', 'Tint'),
        c: named('time', 'Blur'),
        d: named('transform', 'Zoom'),
        e: named('color', 'Levels'),
      }).map((effect) => effect.name),
    ).toEqual(['Zoom', 'Levels', 'Tint', 'Blur', 'Echo']);
  });
});

describe('show conditions', () => {
  const blend: Setting = {
    kind: 'choice',
    key: 'blend',
    label: 'Blend',
    choices: [
      { value: 'add', label: 'Add' },
      { value: 'over', label: 'Over' },
    ],
    default: 'add',
  };
  const amount = (when: readonly ShownWhen[]): Setting => ({
    kind: 'number',
    key: 'amount',
    label: 'Amount',
    range: { min: 0, max: 1 },
    default: 0,
    when,
  });

  it('accepts a condition on another setting’s choices', () => {
    expect(
      whenProblems([blend, amount([{ key: 'blend', values: ['over'] }])]),
    ).toEqual([]);
  });

  it.each([
    [
      [{ key: 'nothing', values: ['over'] }],
      '"amount" shows by "nothing", which is not a choice.',
    ],
    [
      [{ key: 'amount', values: ['over'] }],
      '"amount" shows by "amount", which is not a choice.',
    ],
    [
      [{ key: 'blend', values: ['screen'] }],
      '"amount" shows by "blend" = "screen", which is not one of its choices.',
    ],
  ] as [ShownWhen[], string][])('refuses %j', (when, problem) => {
    expect(whenProblems([blend, amount(when)])).toEqual([problem]);
  });

  it('shows a setting while every condition holds; one without any always', () => {
    const on = amount([{ key: 'blend', values: ['over'] }]);
    expect(shownWith(on, { blend: 'over' })).toBe(true);
    expect(shownWith(on, { blend: 'add' })).toBe(false);
    expect(shownWith(blend, {})).toBe(true);
  });
});
