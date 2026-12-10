import {
  behaviorsFor,
  INPUTS_OF,
  targetKind,
  type Binding,
  type BindingId,
  type Control,
  type Controller,
  type ControllerId,
  type ControllerRef,
  type Input,
} from './definitions/controls';
import { newBinding, type TargetSpec } from './bindings';
import { dropLostBindings } from './delete-losses';
import { append, onEntry, removeEntries, uniqueName, type Edit } from './edits';

export function addBinding(binding: Binding): Edit {
  return append('binding.add', 'bindings', binding);
}

export function replaceBinding(id: BindingId, binding: Binding): Edit {
  return replaceBindings([id], binding);
}

export function replaceBindings(
  ids: readonly BindingId[],
  binding: Binding,
): Edit {
  return {
    label: 'binding.replace',
    change(project) {
      const index = project.bindings.findIndex((entry) =>
        ids.includes(entry.id),
      );
      if (index < 0) return;
      const kept = project.bindings.filter((entry) => !ids.includes(entry.id));
      kept.splice(index, 0, binding);
      project.bindings = kept;
    },
  };
}

export function removeBinding(id: BindingId): Edit {
  return removeEntries('binding.remove', 'bindings', [id]);
}

export function removeBindings(ids: readonly BindingId[]): Edit {
  return removeEntries('binding.remove', 'bindings', ids);
}

const SETTING_LABELS = {
  behavior: 'binding.behavior',
  min: 'binding.range',
  max: 'binding.range',
  invert: 'binding.invert',
  step: 'binding.step',
  stepEnd: 'binding.step',
  stepUp: 'binding.step',
  fixed: 'binding.fixed',
  feedback: 'binding.feedback',
  mode: 'binding.mode',
  encoding: 'binding.encoding',
} as const satisfies Partial<Record<keyof Binding, Edit['label']>>;
export type BindingSetting = keyof typeof SETTING_LABELS;

export function setBindingSetting<Key extends BindingSetting>(
  id: BindingId,
  key: Key,
  value: Binding[Key],
): Edit {
  return onEntry(SETTING_LABELS[key], 'bindings', id, (binding) => {
    (binding as Binding)[key] = value;
  });
}

export function resetRange(
  id: BindingId,
  spec: Pick<TargetSpec, 'range'>,
): Edit {
  return onEntry('binding.range', 'bindings', id, (binding) => {
    binding.min = spec.range.min;
    binding.max = spec.range.max;
  });
}

export function reassignControl(
  id: BindingId,
  controller: ControllerRef,
  control: Control,
  input: Input,
  spec: TargetSpec,
): Edit {
  return onEntry('binding.reassign.control', 'bindings', id, (binding) => {
    const fresh = newBinding({ id, controller, control, input, spec });
    const keep = behaviorsFor(input, targetKind(binding.target)).includes(
      binding.behavior,
    );
    Object.assign(binding, {
      controller,
      control,
      input,
      encoding: fresh.encoding,
      mode: fresh.mode,
      behavior: keep ? binding.behavior : fresh.behavior,
    });
  });
}

export function reassignTarget(id: BindingId, spec: TargetSpec): Edit {
  return onEntry('binding.reassign.target', 'bindings', id, (binding) => {
    const fresh = newBinding({
      id,
      controller: binding.controller,
      control: binding.control,
      input: binding.input,
      spec,
    });
    const keep = behaviorsFor(binding.input, targetKind(spec.target)).includes(
      binding.behavior,
    );
    Object.assign(binding, {
      target: spec.target,
      behavior: keep ? binding.behavior : fresh.behavior,
      min: fresh.min,
      max: fresh.max,
      step: fresh.step,
      fixed: fresh.fixed,
    });
  });
}

export function setBindingInput(id: BindingId, input: Input): Edit {
  return onEntry('binding.input', 'bindings', id, (binding) => {
    if (!INPUTS_OF[binding.control.type].includes(input)) return;
    const fresh = newBinding({
      id,
      controller: binding.controller,
      control: binding.control,
      input,
      spec: {
        target: binding.target,
        range: { min: binding.min, max: binding.max },
        scale: 1,
      },
    });
    const behaviors = behaviorsFor(input, targetKind(binding.target));
    binding.input = input;
    binding.encoding = fresh.encoding;
    binding.mode = fresh.mode;
    if (!behaviors.includes(binding.behavior))
      binding.behavior = fresh.behavior;
  });
}

export function setOscAddress(id: BindingId, address: string): Edit {
  return onEntry('binding.address', 'bindings', id, (binding) => {
    if (binding.control.type === 'osc') binding.control.address = address;
  });
}

const KIND_NAMES: Record<Controller['kind'], string> = {
  midi: 'MIDI controller',
  gamepad: 'Game controller',
};

export function addController(
  id: ControllerId,
  kind: Controller['kind'],
  name?: string,
): Edit {
  return {
    label: 'controller.add',
    change(project) {
      project.controllers.push({
        id,
        kind,
        deadZones: [],
        name: uniqueName(
          name?.trim() || KIND_NAMES[kind],
          project.controllers.map((controller) => controller.name),
        ),
      });
    },
  };
}

export function renameController(id: ControllerId, name: string): Edit {
  return onEntry('controller.name', 'controllers', id, (controller) => {
    controller.name = name;
  });
}

export function deleteController(id: ControllerId): Edit {
  const remove = removeEntries('controller.delete', 'controllers', [id]);
  return {
    label: remove.label,
    change(project) {
      dropLostBindings(project, { kind: 'controller', id });
      remove.change(project);
    },
  };
}

export function addControllerWithBinding(
  controller: { id: ControllerId; kind: Controller['kind']; name: string },
  binding: Binding,
  replacing?: BindingId,
): Edit {
  const add = addController(controller.id, controller.kind, controller.name);
  const placed = { ...binding, controller: controller.id };
  const bind = replacing
    ? replaceBinding(replacing, placed)
    : addBinding(placed);
  return {
    label: bind.label,
    change(project) {
      add.change(project);
      bind.change(project);
    },
  };
}
