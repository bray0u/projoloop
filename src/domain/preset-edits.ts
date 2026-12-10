import { current, type Draft } from 'immer';
import {
  append,
  removeEntry,
  uniqueName,
  type Edit,
  type EditLabel,
} from './edits';
import type { Project } from './project';
import {
  AUTO_KINDS,
  type AutoKind,
  type AutoSetup,
  type PresetValue,
  type ShowPreset,
  type ShowPresetId,
} from './show';

export function nextPresetName(project: Pick<Project, 'showPresets'>): string {
  const names = project.showPresets.map((preset) => preset.name);
  let number = names.length + 1;
  while (names.includes(`Preset ${String(number)}`)) number++;
  return `Preset ${String(number)}`;
}

function onPreset(
  label: EditLabel,
  id: string,
  change: (preset: Draft<ShowPreset>, project: Draft<Project>) => void,
): Edit {
  return {
    label,
    change(project) {
      const preset = project.showPresets.find((entry) => entry.id === id);
      if (preset) change(preset, project);
    },
  };
}

export function createPreset(preset: ShowPreset): Edit {
  return append('preset.add', 'showPresets', preset);
}

export function updatePreset(
  id: ShowPresetId,
  captured: {
    destinations: string[];
    surfaces: ShowPreset['surfaces'];
    values: PresetValue[] | undefined;
  },
): Edit {
  return onPreset('preset.update', id, (preset) => {
    preset.destinations = captured.destinations;
    preset.surfaces = captured.surfaces;
    if (captured.values) preset.values = captured.values;
  });
}

export function setPresetScene(
  id: ShowPresetId,
  surface: string,
  scene: string | null,
): Edit {
  return onPreset('preset.scene', id, (preset) => {
    const entry = preset.surfaces.find((other) => other.id === surface);
    if (entry) entry.scene = scene;
    else preset.surfaces.push({ id: surface, scene });
  });
}

export function setPresetOutput(
  id: ShowPresetId,
  output: string,
  included: boolean,
): Edit {
  return onPreset('preset.output', id, (preset, project) => {
    const { outputDestinations, mappingSurfaces } =
      project.projectionArrangement;
    const own = mappingSurfaces
      .filter((surface) => surface.outputDestinationId === output)
      .map((surface) => surface.id as string);
    const others = preset.destinations.filter((entry) => entry !== output);
    const has = others.length < preset.destinations.length;
    if (has === included) return;
    if (!included) {
      if (others.length === 0) return;
      preset.destinations = others;
      preset.surfaces = preset.surfaces.filter(
        (entry) => !own.includes(entry.id),
      );
      return;
    }
    const order = outputDestinations.map((entry) => entry.id as string);
    preset.destinations = [...others, output].sort(
      (a, b) => order.indexOf(a) - order.indexOf(b),
    );
    for (const surface of own) {
      if (!preset.surfaces.some((entry) => entry.id === surface)) {
        preset.surfaces.push({ id: surface, scene: null });
      }
    }
  });
}

export function clearPresetValues(id: ShowPresetId): Edit {
  return onPreset('preset.values', id, (preset) => {
    preset.values = [];
  });
}

export function renamePreset(id: ShowPresetId, name: string): Edit {
  return onPreset('preset.name', id, (preset) => {
    preset.name = name;
  });
}

export function duplicatePreset(id: ShowPresetId, copyId: ShowPresetId): Edit {
  return {
    label: 'preset.duplicate',
    change(project) {
      const index = project.showPresets.findIndex((entry) => entry.id === id);
      const original = project.showPresets[index];
      if (!original) return;
      const copy = current(original);
      project.showPresets.splice(index + 1, 0, {
        ...copy,
        id: copyId,
        name: uniqueName(
          `${original.name} copy`,
          project.showPresets.map((entry) => entry.name),
        ),
      });
    },
  };
}

export function deletePreset(id: ShowPresetId): Edit {
  return removeEntry('preset.delete', 'showPresets', { kind: 'preset', id });
}

export type AutoSetting = Exclude<keyof AutoSetup, 'leftOut' | 'kinds'>;

export function setAutoKind(kind: AutoKind, on: boolean): Edit {
  return {
    label: 'auto.setup',
    change(project) {
      const kinds = new Set(project.auto.kinds);
      if (on) kinds.add(kind);
      else if (kinds.size > 1) kinds.delete(kind);
      project.auto.kinds = AUTO_KINDS.filter((entry) => kinds.has(entry));
    },
  };
}

export function setAuto<Key extends AutoSetting>(
  key: Key,
  value: AutoSetup[Key],
): Edit {
  return {
    label: 'auto.setup',
    change(project) {
      Object.assign(project.auto, { [key]: value });
    },
  };
}

export function setAutoIncluded(id: string, included: boolean): Edit {
  return {
    label: 'auto.includes',
    change(project) {
      const { leftOut } = project.auto;
      const at = leftOut.indexOf(id);
      if (included && at >= 0) leftOut.splice(at, 1);
      if (!included && at < 0) leftOut.push(id);
    },
  };
}
