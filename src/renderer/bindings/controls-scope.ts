import { createContext, useContext } from 'react';
import type { BindingId } from '../../domain/definitions/controls';
import type { ProjectStore } from '../../domain/project-store';
import type { ControlsRuntime } from '../controls/controls-runtime';

export interface ControlsScope {
  runtime: ControlsRuntime;
  store: ProjectStore;
  newId: () => string;
  shownBinding: { id: BindingId } | undefined;
  showBinding: (id: BindingId) => void;
}

const Controls = createContext<ControlsScope | undefined>(undefined);

export const ControlsProvider = Controls.Provider;

export function useControls(): ControlsScope | undefined {
  return useContext(Controls);
}
