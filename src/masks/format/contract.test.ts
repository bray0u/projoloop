import { describe, expect, it } from 'vitest';
import { contractProblems, familyOfPath, idOfPath } from './contract';
import { FILES } from './files';
import type { MaskFile, MaskSetting } from './index';
import { MASKS, maskFile, maskName, masksIn, maskSettingsOf } from './registry';
import stripes from './test-stripes';

describe('every mask file', () => {
  it('is picked up: each file in a family folder, tests and the format aside', () => {
    const paths = Object.keys(FILES);
    expect(paths).toEqual(
      expect.arrayContaining([
        '../picture/brightness.ts',
        '../picture/color-range.ts',
        '../picture/contour.ts',
        '../drawn/gradient.ts',
        '../drawn/shape.ts',
      ]),
    );
    for (const path of paths) {
      expect(path).toMatch(/^\.\.\/(picture|drawn)\/[a-z0-9-]+\.ts$/);
    }
  });

  it.each(Object.keys(FILES))('%s keeps the contract', (path) => {
    const [mask] = masksIn({ [path]: FILES[path] });
    expect(contractProblems(path, mask!)).toEqual([]);
  });

  it('has an ID no other mask has, saved in projects so never renamed, and is listed by name', () => {
    const ids = MASKS.map((mask) => mask.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.toSorted()).toEqual([
      'bars',
      'brightness',
      'checkerboard',
      'color-range',
      'contour',
      'gradient',
      'layer',
      'movement',
      'noise',
      'polygon',
      'saturation',
      'shape',
      'wedge',
    ]);
    const names = MASKS.map((mask) => mask.name);
    expect(names).toEqual(names.toSorted());
  });

  it('is found by its ID, with its name and settings', () => {
    expect(maskFile('shape')?.name).toBe('Shape');
    expect(maskName('shape')).toBe('Shape');
    expect(maskSettingsOf('brightness').map((setting) => setting.key)).toEqual([
      'threshold',
      'softness',
    ]);
  });

  it('is unknown under another ID', () => {
    expect(maskFile('missing')).toBeUndefined();
    expect(maskName('missing')).toBe('missing');
    expect(maskSettingsOf('missing')).toEqual([]);
  });

  it('must have a default export', () => {
    expect(() => masksIn({ '../empty.ts': {} })).toThrow(
      '../empty.ts has no default export.',
    );
  });
});

describe('the mask contract', () => {
  const problems = (change: Partial<MaskFile>, path = '../drawn/stripes.ts') =>
    contractProblems(path, { ...stripes, ...change });
  const withSetting = (setting: MaskSetting) =>
    problems({ settings: [...stripes.settings, setting] });
  const color: MaskSetting = {
    kind: 'color',
    key: 'extra',
    label: 'Extra',
    default: [0, 0.5, 1],
  };

  it('reads an ID from a file name, and a family from its folder', () => {
    expect(idOfPath('../picture/color-range.ts')).toBe('color-range');
    expect(idOfPath('./drawn/shape.ts')).toBe('shape');
    expect(familyOfPath('../picture/color-range.ts')).toBe('picture');
    expect(familyOfPath('../shape.ts')).toBe('');
  });

  it('accepts a well-formed mask, with one more color too', () => {
    expect(problems({})).toEqual([]);
    expect(withSetting(color)).toEqual([]);
    expect(problems({ version: 2, feather: 'blur' })).toEqual([]);
  });

  it('lets a kind that remembers read `past`, and no other', () => {
    const remembers = { holdSeconds: () => 1 };
    const reading =
      'fn mask(point: Point) -> f32 { return textureLoad(past, point.pixel, 0).a * settings.keep; }';
    expect(problems({ remembers, mask: reading })).toEqual([]);
    expect(
      problems({ remembers, mask: reading.replace('past', 'previous') }),
    ).toEqual([
      'It remembers the frame before, but its WGSL never reads `past`.',
    ]);
    expect(problems({ mask: reading })).toEqual([
      'Its WGSL reads `past`, but it does not say `remembers`.',
    ]);
  });

  it('makes a kind that remembers fade by the share kept for the frame’s length', () => {
    const remembers = { holdSeconds: () => 1 };
    const counting =
      'fn mask(point: Point) -> f32 { return textureLoad(past, point.pixel, 0).a * settings.count; }';
    expect(problems({ remembers, mask: counting })).toEqual([
      'It remembers the frame before, but its WGSL never reads `settings.keep`, the share kept for this frame’s length.',
    ]);
  });

  it.each<[Partial<MaskFile>, string]>([
    [{ id: 'bars' }, 'Its ID is "bars"; its file name makes it "stripes".'],
    [{ version: 0 }, 'Its version is not a whole number from 1.'],
    [{ version: 1.5 }, 'Its version is not a whole number from 1.'],
    [{ name: ' ' }, 'It has no name.'],
    [{ about: ' ' }, 'It has no `about`: where the effect applies.'],
    [
      { about: 'The mask is in stripes' },
      'Its description opens with "The mask": the card already says what it is.',
    ],
    [
      { about: 'In stripes.' },
      'Its description ends with a period: write a fragment.',
    ],
    [
      { about: 'In stripes across the frame, wide and narrow, always' },
      'Its description has 9 words: 8 at most.',
    ],
    [
      { feather: 'free' as MaskFile['feather'] },
      'Its `feather` is neither "own" nor "blur".',
    ],
    [
      { family: 'other' as MaskFile['family'] },
      'Its family "other" is not the folder it is in.',
    ],
    [{ family: 'picture' }, 'Its family "picture" is not the folder it is in.'],
    [{ picture: ' ' }, 'It has no `picture`: a CSS background for its card.'],
    [{ settings: [] }, 'It has no setting.'],
    [
      { mask: 'fn other(point: Point) -> f32 { return settings.count; }' },
      'Its WGSL has no `fn mask(point: Point) -> f32`.',
    ],
    [
      { mask: 'fn mask(point: Point) -> f32 { return 1; }' },
      'Its WGSL never reads a setting, `settings.<key>`.',
    ],
    [
      {
        mask: `${stripes.mask}\n@fragment fn fragment() -> @location(0) vec4f { return vec4f(settings.count); }`,
      },
      'Its WGSL declares a shader entry: the app adds its own.',
    ],
  ])('refuses %j', (change, problem) => {
    expect(problems(change)).toEqual([problem]);
  });

  it('refuses a file name that is not lowercase words and dashes', () => {
    expect(
      contractProblems('../drawn/Stripes.ts', { ...stripes, id: 'Stripes' }),
    ).toEqual([
      'Its file name "Stripes" is not lowercase words joined by dashes.',
    ]);
  });

  it.each<[MaskSetting, string]>([
    [
      { ...color, key: 'Extra' },
      'The key "Extra" is not lowercase words joined by dashes.',
    ],
    [{ ...color, key: 'feather' }, 'The key "feather" is kept for the app.'],
    [{ ...color, label: '' }, 'The setting "extra" has no label.'],
    [
      { ...color, default: [0, 0, 2] },
      'The default of "extra" is not a color: three numbers, 0 to 1.',
    ],
    [{ ...color, key: 'tint' }, 'The key "tint" is used more than once.'],
    [
      {
        kind: 'number',
        key: 'strength',
        label: 'Strength',
        range: { min: 0, max: 1 },
        default: 0,
      },
      'The key "strength" is kept for the app.',
    ],
    [
      { kind: 'switch', key: 'invert', label: 'Invert', default: false },
      'The key "invert" is kept for the app.',
    ],
    [
      { kind: 'switch', key: 'moving', label: 'Again', default: false },
      'The key "moving" is used more than once.',
    ],
  ])('refuses the setting %j', (setting, problem) => {
    expect(withSetting(setting)).toEqual([problem]);
  });

  it('accepts a mask whose only setting is a color', () => {
    expect(
      problems({
        settings: [color],
        mask: 'fn mask(point: Point) -> f32 { return settings.extra.r; }',
      }),
    ).toEqual([]);
  });
});

describe('a mask file, closely', () => {
  it('refuses a family no mask has, even in a folder of that name', () => {
    expect(
      contractProblems('../other/stripes.ts', {
        ...stripes,
        family: 'other' as MaskFile['family'],
      }),
    ).toEqual(['Its family "other" is not the folder it is in.']);
  });

  it('checks a lone plain setting too', () => {
    const [plain] = stripes.settings.filter(
      (setting) => setting.kind === 'number',
    );
    const problems = contractProblems('../drawn/stripes.ts', {
      ...stripes,
      settings: [{ ...plain!, key: 'Bad Key' }],
    });
    expect(problems.some((problem) => problem.includes('Bad Key'))).toBe(true);
  });
});
