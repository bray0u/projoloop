import type { ReactNode } from 'react';
import type { Size } from '../../../domain/projection';
import type { MediaApi } from '../../../domain/bridge';
import type {
  Effect,
  EffectId,
  Layer,
  Project,
  Scene,
} from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import type { LaneKey } from '../../../domain/timeline';
import type { MediaRuntime } from '../../media/media-runtime';
import type { InspectorTab, Selection } from '../../app/session-store';

export type Target =
  | { kind: 'layer'; layer: Layer }
  | { kind: 'effect'; holder: Layer | Scene; effect: Effect };

export interface InspectorProps {
  runtime: MediaRuntime | undefined;
  project: Project;
  media: MediaApi;
  scene: Scene;
  selection: Selection | undefined;
  store: ProjectStore;
  onDuplicate: (effect: Effect) => void;
  onDuplicateLayer: (layer: Layer) => void;
  onDuplicateLinked: (layer: Layer) => void;
  onSelect: (selection: Selection) => void;
  newId?: () => string;
  renders: number;
  extent?: Size;
  onResetHistory?: (id: EffectId) => void;
  onOpenLane?: (lane: LaneKey) => void;
  tabs?: Tabs;
  cost?: ((selected: string) => ReactNode) | undefined;
  timeline?: (() => ReactNode) | undefined;
  order: OrderToggle;
  maskView?: MaskView | undefined;
}

export interface MaskView {
  on: boolean;
  toggle: () => void;
}

export interface OrderToggle {
  on: boolean;
  toggle: () => void;
}

export interface Tabs {
  open: InspectorTab | undefined;
  set: (tab: InspectorTab) => void;
}

export type Parts = Required<InspectorProps> & { order: OrderToggle };
