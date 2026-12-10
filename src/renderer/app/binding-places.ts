import { selectionOf } from '../bindings/binding-links';
import type { Project } from '../../domain/project';
import type { Shown } from './session-store';
import type { OpenProjectView } from './app-controller';
import { useMemo, useRef, useState } from 'react';
import {
  isAction,
  type ActionTarget,
  type BindingId,
} from '../../domain/definitions/controls';
import type { ControlsRuntime } from '../controls/controls-runtime';
import type { ControlsScope } from '../bindings/controls-scope';
import type { RunRuntime } from '../run/run-runtime';
import type { Workspace } from './workspaces';

interface BindingPlaces {
  setting: () => void;
  action: (target: ActionTarget) => void;
}

export function bindingPlaces(
  run: Pick<RunRuntime, 'showBindings'> | undefined,
  closeDialog: () => void,
  choose: (workspace: Workspace) => void,
): BindingPlaces {
  return {
    setting: () => {
      closeDialog();
      run?.showBindings(undefined);
      choose('prepare');
    },
    action: (target) => {
      if (!run) return;
      closeDialog();
      choose('run');
      run.showBindings(target);
    },
  };
}

export function goToBinding(
  project: Project,
  id: BindingId,
  to: BindingPlaces & { select: (selection: Shown) => void },
): BindingId | undefined {
  const binding = project.bindings.find((entry) => entry.id === id);
  if (binding && isAction(binding.target)) {
    to.action(binding.target);
    return undefined;
  }
  const selection = binding && selectionOf(project, binding.target);
  if (selection) to.select(selection);
  to.setting();
  return id;
}

export function useControlsScope(
  project: OpenProjectView,
  controls: ControlsRuntime | undefined,
  places: BindingPlaces,
): ControlsScope | undefined {
  const [shownBinding, setShownBinding] = useState<{ id: BindingId }>();
  const to = useRef(places);
  to.current = places;
  const { store, session } = project;
  return useMemo(
    () =>
      controls && {
        runtime: controls,
        store,
        newId: () => crypto.randomUUID(),
        shownBinding,
        showBinding: (id: BindingId) => {
          const shown = goToBinding(store.getState().project, id, {
            ...to.current,
            select: (selection) => {
              session.select(selection);
            },
          });
          if (shown) setShownBinding({ id: shown });
        },
      },
    [controls, store, session, shownBinding],
  );
}
