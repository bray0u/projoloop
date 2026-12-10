import {
  setBindingSetting,
  type BindingSetting,
} from '../../domain/binding-edits';
import type { TargetSpec } from '../../domain/bindings';
import type { Binding } from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { ControlsRuntime } from '../controls/controls-runtime';

export interface BindingPart {
  project: Project;
  binding: Binding;
  spec: TargetSpec | undefined;
  store: ProjectStore;
  runtime: ControlsRuntime;
}

export function setter(store: ProjectStore, binding: Binding) {
  return <Key extends BindingSetting>(key: Key, value: Binding[Key]) =>
    store.commit(setBindingSetting(binding.id, key, value));
}
