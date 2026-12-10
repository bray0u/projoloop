import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultShaderParameters } from '../domain/definitions/shader';
import {
  shaderPresetBody,
  shaderPresetFile,
  type ShaderPreset,
} from '../domain/shader-presets';
import {
  deleteMyShaderPreset,
  readMyShaderPresets,
  readShaderStills,
  renameMyShaderPreset,
  saveMyShaderPreset,
  stillIn,
} from './presets';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'projoloop-shader-presets-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const preset = (name: string, speed = 1): ShaderPreset => ({
  name,
  shader: { ...shaderPresetBody(defaultShaderParameters()), speed },
});
const shaders = () => path.join(folder, 'Presets', 'Mine', 'generated.shader');
const webp = (fill = 1) =>
  new Uint8Array([
    ...[0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0],
    ...[0x57, 0x45, 0x42, 0x50],
    fill,
  ]);

describe('the user’s Custom shader presets', () => {
  it('saves one as readable JSON with its still beside it, and reads it back', async () => {
    await saveMyShaderPreset(folder, preset('Neon grid', 2), webp());
    expect((await readdir(shaders())).sort()).toEqual([
      'Neon grid.json',
      'Neon grid.webp',
    ]);
    expect(await readMyShaderPresets(folder)).toEqual([preset('Neon grid', 2)]);
    expect(await readShaderStills(folder)).toEqual([
      { name: 'Neon grid', picture: webp() },
    ]);
  });

  it('saves one without a still, and drops the old still when replaced so', async () => {
    await saveMyShaderPreset(folder, preset('Plasma'), webp());
    await saveMyShaderPreset(folder, preset('plasma'), undefined);
    expect(await readdir(shaders())).toEqual(['plasma.json']);
    expect(await readMyShaderPresets(folder)).toEqual([preset('plasma')]);
    expect(await readShaderStills(folder)).toEqual([]);
  });

  it('renames one with its still, and deletes both', async () => {
    await saveMyShaderPreset(folder, preset('Stripes'), webp(7));
    await renameMyShaderPreset(folder, preset('Bands'), 'Stripes');
    expect((await readdir(shaders())).sort()).toEqual([
      'Bands.json',
      'Bands.webp',
    ]);
    expect(await readShaderStills(folder)).toEqual([
      { name: 'Bands', picture: webp(7) },
    ]);
    await deleteMyShaderPreset(folder, 'bands');
    expect(await readdir(shaders())).toEqual([]);
  });

  it('leaves a file that is not a usable preset where it is, unlisted', async () => {
    await saveMyShaderPreset(folder, preset('Good'), undefined);
    await writeFile(path.join(shaders(), 'Bad.json'), '{ "nope": 1 }');
    const wrong = { ...shaderPresetFile(preset('Wrong')), source: 'x' };
    await writeFile(path.join(shaders(), 'Wrong.json'), JSON.stringify(wrong));
    expect(await readMyShaderPresets(folder)).toEqual([preset('Good')]);
    expect((await readdir(shaders())).length).toBe(3);
  });

  it('takes a still that is a small WebP picture only', () => {
    expect(stillIn(webp())).toEqual(webp());
    expect(stillIn(undefined)).toBeUndefined();
    expect(() => stillIn(new Uint8Array([1, 2, 3]))).toThrow();
    expect(() => stillIn('picture')).toThrow();
    const huge = new Uint8Array(600_000);
    huge.set(webp());
    expect(() => stillIn(huge)).toThrow();
    const largest = new Uint8Array(512 * 1024);
    largest.set(webp());
    expect(stillIn(largest)).toBe(largest);
    expect(() => stillIn(webp().subarray(0, 12))).toThrow();
    const wave = webp();
    wave.set([0x57, 0x41, 0x56, 0x45], 8);
    expect(() => stillIn(wave)).toThrow();
    expect(() => stillIn(new Uint8Array(20).fill(7))).toThrow();
  });
});
