import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { BUILT_IN_PRESETS } from '../domain/built-in-presets';
import { SHADER_DEFINITION_ID } from '../domain/definitions/shader';
import {
  parsePreset,
  presetFile,
  presetFileName,
  presetTarget,
  type Preset,
} from '../domain/presets';
import {
  parseShaderPreset,
  shaderPresetFile,
  type ShaderPreset,
} from '../domain/shader-presets';
import { filesIn } from './folder-files';
import { writeFileSafely } from './safe-write';

export const PRESETS_FOLDER = 'Presets';
const BUILT_IN = 'Built-in';
const MINE = 'Mine';

const targetFolder = (target: string) => presetFileName(target).slice(0, -5);

async function writePreset(folder: string, preset: Preset): Promise<void> {
  const into = path.join(folder, targetFolder(presetTarget(preset)));
  await mkdir(into, { recursive: true });
  await writeFileSafely(
    into,
    presetFileName(preset.name),
    `${JSON.stringify(presetFile(preset), null, 2)}\n`,
  );
}

export async function writeBuiltInPresets(dataFolder: string): Promise<void> {
  const folder = path.join(dataFolder, PRESETS_FOLDER, BUILT_IN);
  await rm(folder, { recursive: true, force: true });
  for (const preset of BUILT_IN_PRESETS) await writePreset(folder, preset);
}

async function readPreset(file: string): Promise<Preset | undefined> {
  try {
    return parsePreset(JSON.parse(await readFile(file, 'utf8')), true);
  } catch {
    return undefined;
  }
}

export async function readMyPresets(dataFolder: string): Promise<Preset[]> {
  const mine = path.join(dataFolder, PRESETS_FOLDER, MINE);
  const found: Preset[] = [];
  for (const target of await filesIn(mine)) {
    const folder = path.join(mine, target);
    for (const name of await filesIn(folder)) {
      if (!name.toLowerCase().endsWith('.json')) continue;
      const preset = await readPreset(path.join(folder, name));
      if (preset) found.push(preset);
    }
  }
  return found;
}

const mineOf = (dataFolder: string, target: string) =>
  path.join(dataFolder, PRESETS_FOLDER, MINE, targetFolder(target));

const baseName = (name: string) => presetFileName(name).slice(0, -5);

const oneFile = (a: string, b: string) =>
  baseName(a).toLowerCase() === baseName(b).toLowerCase();

async function removeMine(
  dataFolder: string,
  target: string,
  name: string,
): Promise<void> {
  const folder = mineOf(dataFolder, target);
  const base = baseName(name).toLowerCase();
  const files = new Set([`${base}.json`, `${base}.webp`]);
  for (const found of await filesIn(folder)) {
    if (files.has(found.toLowerCase())) {
      await rm(path.join(folder, found), { force: true });
    }
  }
}

export async function saveMyPreset(
  dataFolder: string,
  preset: Preset,
): Promise<void> {
  await removeMine(dataFolder, presetTarget(preset), preset.name);
  await writePreset(path.join(dataFolder, PRESETS_FOLDER, MINE), preset);
}

export async function deleteMyPreset(
  dataFolder: string,
  target: string,
  name: string,
): Promise<void> {
  await removeMine(dataFolder, target, name);
}

export async function renameMyPreset(
  dataFolder: string,
  preset: Preset,
  from: string,
): Promise<void> {
  await saveMyPreset(dataFolder, preset);
  if (!oneFile(from, preset.name))
    await removeMine(dataFolder, presetTarget(preset), from);
}

const STILL_MAX = 512 * 1024;

const isWebp = (bytes: Uint8Array) =>
  bytes.length > 12 &&
  String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
  String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP';

export function stillIn(payload: unknown): Uint8Array | undefined {
  if (payload === undefined) return undefined;
  if (
    !(payload instanceof Uint8Array) ||
    payload.length > STILL_MAX ||
    !isWebp(payload)
  ) {
    throw new Error('Not a still of a preset.');
  }
  return payload;
}

const shadersOf = (dataFolder: string) =>
  mineOf(dataFolder, SHADER_DEFINITION_ID);

async function readShaderPreset(
  file: string,
): Promise<ShaderPreset | undefined> {
  try {
    return parseShaderPreset(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return undefined;
  }
}

export async function readMyShaderPresets(
  dataFolder: string,
): Promise<ShaderPreset[]> {
  const folder = shadersOf(dataFolder);
  const found: ShaderPreset[] = [];
  for (const name of await filesIn(folder)) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const preset = await readShaderPreset(path.join(folder, name));
    if (preset) found.push(preset);
  }
  return found;
}

export async function readShaderStills(
  dataFolder: string,
): Promise<{ name: string; picture: Uint8Array }[]> {
  const folder = shadersOf(dataFolder);
  const stills: { name: string; picture: Uint8Array }[] = [];
  for (const preset of await readMyShaderPresets(dataFolder)) {
    try {
      const file = path.join(folder, `${baseName(preset.name)}.webp`);
      stills.push({
        name: preset.name,
        picture: new Uint8Array(await readFile(file)),
      });
    } catch {}
  }
  return stills;
}

export async function saveMyShaderPreset(
  dataFolder: string,
  preset: ShaderPreset,
  still: Uint8Array | undefined,
): Promise<void> {
  await removeMine(dataFolder, SHADER_DEFINITION_ID, preset.name);
  const folder = shadersOf(dataFolder);
  await mkdir(folder, { recursive: true });
  await writeFileSafely(
    folder,
    presetFileName(preset.name),
    `${JSON.stringify(shaderPresetFile(preset), null, 2)}
`,
  );
  if (still) {
    await writeFileSafely(folder, `${baseName(preset.name)}.webp`, still);
  }
}

async function stillOf(
  dataFolder: string,
  name: string,
): Promise<Uint8Array | undefined> {
  const wanted = `${baseName(name)}.webp`.toLowerCase();
  const folder = shadersOf(dataFolder);
  const found = (await filesIn(folder)).find(
    (file) => file.toLowerCase() === wanted,
  );
  return found === undefined
    ? undefined
    : new Uint8Array(await readFile(path.join(folder, found)));
}

export async function renameMyShaderPreset(
  dataFolder: string,
  preset: ShaderPreset,
  from: string,
): Promise<void> {
  const still = await stillOf(dataFolder, from);
  await saveMyShaderPreset(dataFolder, preset, still);
  if (!oneFile(from, preset.name))
    await removeMine(dataFolder, SHADER_DEFINITION_ID, from);
}

export const deleteMyShaderPreset = (dataFolder: string, name: string) =>
  deleteMyPreset(dataFolder, SHADER_DEFINITION_ID, name);
