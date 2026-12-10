import type { EditLabel } from './edits';
import type { EditGuard } from './project-store';
import { text } from './strings';

const ALWAYS: readonly EditLabel[] = [
  'beat.tap',
  'beat.bpm',
  'live.revert',
  'arrangement.revert',
];

const RUN_AUTHORING: readonly EditLabel[] = [
  'preset.add',
  'preset.update',
  'preset.scene',
  'preset.output',
  'preset.values',
  'preset.name',
  'preset.duplicate',
  'preset.delete',
  'auto.setup',
  'auto.includes',
];

export const LIVE_EDIT: readonly EditLabel[] = [
  'surface.corners',
  'surface.reset',
  'surface.mesh',
  'surface.shape',
  'outputMask.points',
  'outputMask.feather',
  'outputMask.invert',
  'output.blend',
  'surface.scene',
  'surface.opacity',
  'live.revert',
];

export const ARRANGE_LIVE: readonly EditLabel[] = [
  'clip.add',
  'clip.move',
  'clip.length',
  'clip.duplicate',
  'clip.delete',
  'clip.transition',
  'arrangement.end',
  'stage.place',
  'stage.reset',
];

const ARRANGE_SETUP: readonly EditLabel[] = [
  'arrangement.add',
  'arrangement.name',
  'arrangement.duplicate',
  'arrangement.delete',
  'arrangement.unit',
  'arrangement.length',
];

export function lockedGuard(): EditGuard {
  const locked = new Set<EditLabel>([
    ...RUN_AUTHORING,
    ...ARRANGE_SETUP,
    ...ARRANGE_LIVE,
  ]);
  return (label) =>
    locked.has(label) ? text('run.locked.blocked') : undefined;
}

export function onAirGuard(state: {
  editing: 'locked' | 'enabled';
  liveEdit: readonly string[];
  liveArrange?: string | undefined;
}): EditGuard {
  const allowed = new Set<EditLabel>([
    ...ALWAYS,
    ...(state.editing === 'enabled' ? RUN_AUTHORING : []),
    ...(state.liveEdit.length > 0 ? LIVE_EDIT : []),
    ...(state.liveArrange === undefined ? [] : ARRANGE_LIVE),
  ]);
  return (label) => (allowed.has(label) ? undefined : text('onair.blocked'));
}
