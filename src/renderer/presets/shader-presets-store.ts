import { createStore, type StoreApi } from 'zustand/vanilla';
import type { PresetsApi } from '../../domain/bridge';
import { presetFileName } from '../../domain/presets';
import { inOrder } from '../app/kept-store';
import {
  parseShaderPreset,
  shaderPresetFile,
  type ShaderPreset,
} from '../../domain/shader-presets';

export interface ShaderPresetServices {
  all: StoreApi<readonly ShaderPreset[]>;
  stills: StoreApi<ReadonlyMap<string, string>>;
  loadStills(): void;
  save(preset: ShaderPreset, still: Blob | undefined): void;
  rename(preset: ShaderPreset, from: string): void;
  remove(name: string): void;
}

type Api = Pick<
  PresetsApi,
  | 'myShaderPresets'
  | 'saveShaderPreset'
  | 'renameShaderPreset'
  | 'deleteShaderPreset'
  | 'shaderStills'
>;

const fileOf = (name: string) => presetFileName(name).toLowerCase();

const byName = (a: ShaderPreset, b: ShaderPreset) =>
  a.name.localeCompare(b.name, 'en');

type Stills = StoreApi<ReadonlyMap<string, string>>;

function setStill(
  stills: Stills,
  name: string,
  address: string | undefined,
  from: string = name,
): void {
  const next = new Map<string, string>();
  for (const [key, held] of stills.getState()) {
    const gone = fileOf(key) === fileOf(from) || fileOf(key) === fileOf(name);
    if (!gone) next.set(key, held);
    else if (held !== address) URL.revokeObjectURL(held);
  }
  if (address !== undefined) next.set(name, address);
  stills.setState(next, true);
}

function addStills(
  stills: Stills,
  found: readonly { name: string; picture: Uint8Array }[],
): void {
  const next = new Map(stills.getState());
  for (const { name, picture } of found) {
    if (next.has(name)) continue;
    const blob = new Blob([picture as BlobPart], { type: 'image/webp' });
    next.set(name, URL.createObjectURL(blob));
  }
  stills.setState(next, true);
}

const parsedAll = (files: readonly unknown[]) =>
  files
    .flatMap((file) => {
      const preset = parseShaderPreset(file);
      return preset ? [preset] : [];
    })
    .toSorted(byName);

export function createShaderPresetServices(api?: Api): ShaderPresetServices {
  const all = createStore<readonly ShaderPreset[]>(() => []);
  const stills = createStore<ReadonlyMap<string, string>>(() => new Map());
  let changed = false;
  let asked = false;
  void api?.myShaderPresets().then((files) => {
    if (!changed) all.setState(parsedAll(files), true);
  });
  const queue = inOrder();
  const send = (call: (main: Api) => Promise<void>) => {
    if (api) queue(() => call(api));
  };
  const without = (name: string) =>
    all.getState().filter((preset) => fileOf(preset.name) !== fileOf(name));
  return {
    all,
    stills,
    loadStills() {
      if (asked || !api) return;
      asked = true;
      void api.shaderStills().then((found) => {
        addStills(stills, found);
      });
    },
    save(preset, still) {
      changed = true;
      all.setState([...without(preset.name), preset].toSorted(byName), true);
      setStill(stills, preset.name, still && URL.createObjectURL(still));
      send(async (main) => {
        const bytes = still && new Uint8Array(await still.arrayBuffer());
        await main.saveShaderPreset(shaderPresetFile(preset), bytes);
      });
    },
    rename(preset, from) {
      changed = true;
      const rest = without(from).filter(
        (other) => fileOf(other.name) !== fileOf(preset.name),
      );
      all.setState([...rest, preset].toSorted(byName), true);
      const still = [...stills.getState()].find(
        ([key]) => fileOf(key) === fileOf(from),
      )?.[1];
      setStill(stills, preset.name, still, from);
      send((main) => main.renameShaderPreset(shaderPresetFile(preset), from));
    },
    remove(name) {
      changed = true;
      all.setState(without(name), true);
      setStill(stills, name, undefined);
      send((main) => main.deleteShaderPreset(name));
    },
  };
}
