import { targetSpec, type TargetSpec } from '../../domain/bindings';
import {
  KEYBOARD,
  OSC,
  type Binding,
  type BindingTarget,
  type ControllerRef,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { labelText, text } from '../../domain/strings';
import {
  availability,
  type ControlsRuntime,
} from '../controls/controls-runtime';
import { controlName } from '../controls/readings';

export function controllerName(project: Project, ref: ControllerRef): string {
  if (ref === KEYBOARD) return text('controller.keyboard');
  if (ref === OSC) return text('controller.osc');
  return (
    project.controllers.find((controller) => controller.id === ref)?.name ??
    text('controller.missing')
  );
}

export function standardOf(
  runtime: ControlsRuntime,
  ref: ControllerRef,
): boolean {
  const found = availability(runtime.state.getState(), ref);
  return found.state === 'connected' ? found.standard : true;
}

export function controlText(
  project: Project,
  runtime: ControlsRuntime,
  binding: Pick<Binding, 'control' | 'controller'>,
): string {
  return text('bindings.row', {
    control: controlName(
      binding.control,
      standardOf(runtime, binding.controller),
    ),
    controller: controllerName(project, binding.controller),
  });
}

export function behaviorWord(binding: Pick<Binding, 'behavior' | 'mode'>) {
  return binding.mode === null
    ? text(`binding.behavior.${binding.behavior}`)
    : text(`binding.mode.short.${binding.mode}`);
}

export function summaryRest(project: Project, binding: Binding): string {
  return text('binding.summary.rest', {
    controller: controllerName(project, binding.controller),
    behavior: behaviorWord(binding),
  });
}

export function specText(spec: TargetSpec): string {
  const setting = labelText(spec.label);
  return text('binding.target', {
    layer: spec.layerName,
    setting:
      spec.part === undefined
        ? setting
        : text('binding.part', { part: spec.part, setting }),
  });
}

export function targetText(project: Project, target: BindingTarget): string {
  const spec = targetSpec(project, target);
  return spec ? specText(spec) : text('binding.target.missing');
}

export function valueText(spec: TargetSpec, value: number): string {
  if (spec.target.kind === 'visibility') {
    return text(value >= 0.5 ? 'binding.shown' : 'binding.hidden');
  }
  if (spec.target.kind === 'switch') {
    return text(value >= 0.5 ? 'binding.switch.on' : 'binding.switch.off');
  }
  const shown = Math.round(value * spec.scale * 10) / 10;
  return spec.scale === 100 ? `${String(shown)}%` : String(shown);
}

export function bindingText(
  project: Project,
  binding: Binding,
  standard = true,
): string {
  return text('binding.summary', {
    control: controlName(binding.control, standard),
    controller: controllerName(project, binding.controller),
    behavior: behaviorWord(binding),
  });
}
