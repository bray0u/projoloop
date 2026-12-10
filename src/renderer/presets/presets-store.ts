import { createContext, useContext } from 'react';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { PresetsApi } from '../../domain/bridge';
import { BUILT_IN_PRESETS } from '../../domain/built-in-presets';
import {
  parsePreset,
  presetFile,
  presetFileName,
  presetTarget,
  type Preset,
} from '../../domain/presets';
import { SHOW_PRESETS_DEFAULT } from '../../domain/show-presets';
import { createKeptStore, inOrder, type KeptStore } from '../app/kept-store';
import {
  createShaderPresetServices,
  type ShaderPresetServices,
} from './shader-presets-store';

export interface PresetsServices {
  all: StoreApi<readonly Preset[]>;
  shown: KeptStore<boolean>;
  save(preset: Preset): void;
  rename(preset: Preset, from: string): void;
  remove(target: string, name: string): void;
  shaders: ShaderPresetServices;
}

const fileOf = (name: string) => presetFileName(name).toLowerCase();

const sameFile = (target: string, name: string) => (preset: Preset) =>
  preset.mine &&
  presetTarget(preset) === target &&
  fileOf(preset.name) === fileOf(name);

export function createPresetsServices(api?: PresetsApi): PresetsServices {
  const all = createStore<readonly Preset[]>(() => BUILT_IN_PRESETS);
  let changed = false;
  void api?.myPresets().then((files) => {
    if (changed) return;
    const mine = files.flatMap((file) => {
      const preset = parsePreset(file, true);
      return preset ? [preset] : [];
    });
    all.setState([...BUILT_IN_PRESETS, ...mine], true);
  });
  const send = inOrder();
  const without = (target: string, name: string) =>
    all.getState().filter((preset) => !sameFile(target, name)(preset));
  return {
    all,
    shaders: createShaderPresetServices(api),
    shown: createKeptStore(
      SHOW_PRESETS_DEFAULT,
      api && {
        load: () => api.showPresets(),
        save: (on) => api.saveShowPresets(on),
      },
    ),
    save(preset) {
      changed = true;
      const kept = { ...preset, mine: true };
      all.setState([...without(presetTarget(preset), preset.name), kept], true);
      if (api) send(() => api.savePreset(presetFile(kept)));
    },
    rename(preset, from) {
      changed = true;
      const kept = { ...preset, mine: true };
      const target = presetTarget(preset);
      const rest = without(target, from).filter(
        (other) => !sameFile(target, preset.name)(other),
      );
      all.setState([...rest, kept], true);
      if (api) send(() => api.renamePreset(presetFile(kept), from));
    },
    remove(target, name) {
      changed = true;
      all.setState(without(target, name), true);
      if (api) send(() => api.deletePreset(target, name));
    },
  };
}

const PresetsContext = createContext<PresetsServices | undefined>(undefined);

export const PresetsProvider = PresetsContext.Provider;

const FALLBACK = createPresetsServices();

export function usePresets(): PresetsServices {
  return useContext(PresetsContext) ?? FALLBACK;
}
