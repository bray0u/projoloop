import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILT_IN_PRESETS } from '../domain/built-in-presets';
import { parsePreset, presetFileName, type Preset } from '../domain/presets';
import {
  deleteMyPreset,
  readMyPresets,
  renameMyPreset,
  saveMyPreset,
  writeBuiltInPresets,
} from './presets';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'projoloop-presets-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const mine = (name: string, radius = 0.05): Preset => ({
  effect: 'distort.blur',
  name,
  values: { radius, amount: 1 },
  mine: true,
});
const mineFolder = () => path.join(folder, 'Presets', 'Mine', 'distort.blur');

describe('presetFileName', () => {
  it('is the name, with what Windows forbids made safe', () => {
    expect(presetFileName('Soft Focus')).toBe('Soft Focus.json');
    expect(presetFileName('a/b:c*d?')).toBe('a_b_c_d_.json');
    expect(presetFileName('Ends with dots...')).toBe('Ends with dots.json');
    expect(presetFileName('..')).toBe('_.json');
    expect(presetFileName('..\\up')).toBe('__up.json');
    expect(presetFileName('CON')).toBe('_CON.json');
    expect(presetFileName('lpt1')).toBe('_lpt1.json');
    expect(presetFileName('Console')).toBe('Console.json');
  });

  it('keeps a device name away even with an extension after it', () => {
    expect(presetFileName('CON.txt')).toBe('_CON.txt.json');
    expect(presetFileName('nul.tar.gz')).toBe('_nul.tar.gz.json');
    expect(presetFileName('Com1.')).toBe('_Com1.json');
    expect(presetFileName('CONsole.txt')).toBe('CONsole.txt.json');
  });
});

describe('the built-in presets folder', () => {
  it('holds each built-in preset as readable JSON, by effect', async () => {
    await writeBuiltInPresets(folder);
    const built = path.join(folder, 'Presets', 'Built-in');
    const file = path.join(built, 'distort.blur', 'Soft Focus.json');
    const read = parsePreset(JSON.parse(await readFile(file, 'utf8')), false);
    expect(read).toEqual(
      BUILT_IN_PRESETS.find(({ name }) => name === 'Soft Focus'),
    );
    const effects = await readdir(built);
    expect(effects).toContain('glitch.vhs');
  });

  it('is written again on each start: a file added by hand goes', async () => {
    await writeBuiltInPresets(folder);
    const added = path.join(
      folder,
      'Presets',
      'Built-in',
      'distort.blur',
      'Mine.json',
    );
    await writeFile(added, '{}');
    await writeBuiltInPresets(folder);
    await expect(readFile(added, 'utf8')).rejects.toThrow();
  });
});

describe('the user’s presets', () => {
  it('reads nothing while there is no folder', async () => {
    expect(await readMyPresets(folder)).toEqual([]);
  });

  it('saves, reads back, replaces a same name in any case, and deletes', async () => {
    await saveMyPreset(folder, mine('Wide'));
    expect(await readMyPresets(folder)).toEqual([mine('Wide')]);
    await saveMyPreset(folder, mine('WIDE', 0.08));
    expect(await readMyPresets(folder)).toEqual([mine('WIDE', 0.08)]);
    await deleteMyPreset(folder, 'distort.blur', 'wide');
    expect(await readMyPresets(folder)).toEqual([]);
    await deleteMyPreset(folder, 'distort.blur', 'wide');
  });

  it('renames: the new name is saved and the old file goes', async () => {
    await saveMyPreset(folder, mine('Wide'));
    await renameMyPreset(folder, mine('Wider'), 'Wide');
    expect(await readMyPresets(folder)).toEqual([mine('Wider')]);
    await renameMyPreset(folder, mine('wider'), 'Wider');
    expect(await readMyPresets(folder)).toEqual([mine('wider')]);
    expect(await readdir(mineFolder())).toHaveLength(1);
  });

  it('leaves out a file that is no preset, and anything not JSON', async () => {
    await saveMyPreset(folder, mine('Wide'));
    await writeFile(path.join(mineFolder(), 'Broken.json'), '{ not json');
    await writeFile(path.join(mineFolder(), 'notes.txt'), 'hello');
    await mkdir(path.join(folder, 'Presets', 'Mine', 'nothing.here'));
    await writeFile(
      path.join(mineFolder(), 'Too wide.json'),
      JSON.stringify({
        effect: 'distort.blur',
        version: 1,
        name: 'Too wide',
        values: { radius: 9 },
      }),
    );
    expect(await readMyPresets(folder)).toEqual([mine('Wide')]);
  });

  it('keeps a mask kind’s presets in its own folder, beside an effect’s', async () => {
    const oval = parsePreset(
      {
        mask: 'shape',
        version: 1,
        name: 'Oval',
        values: { width: 0.8 },
        shared: { feather: 0.2 },
      },
      true,
    )!;
    await saveMyPreset(folder, mine('Wide'));
    await saveMyPreset(folder, oval);
    const file = path.join(folder, 'Presets', 'Mine', 'shape', 'Oval.json');
    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({
      mask: 'shape',
      shared: { feather: 0.2 },
    });
    expect(await readMyPresets(folder)).toEqual(
      expect.arrayContaining([mine('Wide'), oval]),
    );
    await renameMyPreset(folder, { ...oval, name: 'Egg' }, 'Oval');
    await deleteMyPreset(folder, 'distort.blur', 'Wide');
    expect(await readMyPresets(folder)).toEqual([{ ...oval, name: 'Egg' }]);
    await deleteMyPreset(folder, 'shape', 'Egg');
    expect(await readMyPresets(folder)).toEqual([]);
  });
});
