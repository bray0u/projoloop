import { useStore } from 'zustand';
import type { ProjectStore } from '../../../domain/project-store';
import {
  applyShaderPreset,
  presetLoss,
  shaderPresetBody,
  type ShaderPreset,
} from '../../../domain/shader-presets';
import { text } from '../../../domain/strings';
import { newName } from '../../presets/preset-names';
import { usePresets } from '../../presets/presets-store';
import { PresetRowFor, type PresetSubject } from '../../presets/PresetRow';
import { useTrialRoom } from '../trial-preview';
import type { ShaderSource } from './ShaderSettings';
import { lossText } from './ShaderVariables';

export const SHADER_STILL_WIDTH = 480;

export const shaderPresetKey = (preset: Pick<ShaderPreset, 'name'>): string =>
  `shader-preset:${preset.name}`;

type Services = ReturnType<typeof usePresets>['shaders'];

function saveWithStill(
  services: Services,
  preset: ShaderPreset,
  still: Promise<Blob | undefined> | undefined,
): void {
  if (!still) {
    services.save(preset, undefined);
    return;
  }
  void still
    .catch(() => undefined)
    .then((picture) => {
      services.save(preset, picture);
    });
}

function shaderSubject(
  source: ShaderSource,
  store: ProjectStore,
  presets: readonly ShaderPreset[],
  services: Services,
  takeStill: (() => Promise<Blob | undefined> | undefined) | undefined,
): PresetSubject {
  const withPreset = <Out,>(
    key: string,
    run: (preset: ShaderPreset) => Out,
  ) => {
    const preset = presets.find((entry) => shaderPresetKey(entry) === key);
    return preset && run(preset);
  };
  const listed = presets.map((preset) => ({
    key: shaderPresetKey(preset),
    name: preset.name,
    mine: true,
  }));
  return {
    presets: listed,
    trialOf: (key) =>
      withPreset(key, (preset) => applyShaderPreset(source.id, preset.shader)),
    apply: (key) => {
      withPreset(key, (preset) => {
        store.commit(applyShaderPreset(source.id, preset.shader));
      });
    },
    lossOf: (key) =>
      withPreset(key, (preset) => {
        const { project } = store.getState();
        return lossText(
          project,
          source.id,
          presetLoss(project, source.id, preset.shader),
        );
      }),
    newName: () => newName(text('shader.preset.new'), listed),
    save: (name) => {
      const preset = { name, shader: shaderPresetBody(source.parameters) };
      saveWithStill(services, preset, takeStill?.());
    },
    rename: (key, name) => {
      withPreset(key, (preset) => {
        services.rename({ ...preset, name }, preset.name);
      });
    },
    remove: (key) => {
      withPreset(key, (preset) => {
        services.remove(preset.name);
      });
    },
    takenText: text('preset.taken', { effect: text('shader.preset.new') }),
  };
}

export function ShaderPresetRow({
  source,
  store,
  drafting,
}: {
  source: ShaderSource;
  store: ProjectStore;
  drafting: boolean;
}) {
  const services = usePresets().shaders;
  const presets = useStore(services.all);
  useStore(store, (state) => state.project);
  const client = useTrialRoom()?.client;
  const takeStill =
    client && (() => client.shaderStill?.(source.id, SHADER_STILL_WIDTH));
  const subject = shaderSubject(source, store, presets, services, takeStill);
  return (
    <PresetRowFor
      subject={{
        ...subject,
        off: drafting ? text('shader.preset.draft') : undefined,
      }}
    />
  );
}
