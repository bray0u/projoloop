import {
  presetPicks,
  presetProblems,
  type Picks,
  type PresetProblem,
  type Request,
  type SurfacePick,
} from '../../domain/launch';
import type { Project } from '../../domain/project';
import type { ShowPreset } from '../../domain/show';

export interface PadShow {
  picks: Picks;
  pending: readonly Request[];
  lastPreset: string | undefined;
}

export type PadState =
  | { kind: 'invalid'; problems: PresetProblem[] }
  | { kind: 'waiting'; request: Request }
  | { kind: 'current' }
  | { kind: 'idle' };

function stillShown(preset: ShowPreset, picks: Picks): boolean {
  return presetPicks(preset).every(
    (pick) => (picks.get(pick.surface) ?? null) === pick.scene,
  );
}

export function padState(
  project: Project,
  preset: ShowPreset,
  show: PadShow,
): PadState {
  const problems = presetProblems(project, preset);
  if (problems.length > 0) return { kind: 'invalid', problems };
  const request = show.pending.find(
    (other) => other.kind === 'recall' && other.presetId === preset.id,
  );
  if (request) return { kind: 'waiting', request };
  return show.lastPreset === preset.id && stillShown(preset, show.picks)
    ? { kind: 'current' }
    : { kind: 'idle' };
}

export function editedPicks(
  was: Project,
  is: Project,
  show: Pick<PadShow, 'picks' | 'lastPreset'>,
): SurfacePick[] {
  const find = (project: Project) =>
    project.showPresets.find((preset) => preset.id === show.lastPreset);
  const before = find(was);
  const after = find(is);
  if (!before || !after || before === after) return [];
  if (!stillShown(before, show.picks)) return [];
  if (presetProblems(is, after).length > 0) return [];
  return presetPicks(after).filter(
    (pick) => (show.picks.get(pick.surface) ?? null) !== pick.scene,
  );
}

export type PadClick =
  | { kind: 'recall' }
  | { kind: 'cancel'; requestId: string }
  | { kind: 'nothing' };

export function padClick(state: PadState): PadClick {
  switch (state.kind) {
    case 'invalid':
      return { kind: 'nothing' };
    case 'waiting':
      return { kind: 'cancel', requestId: state.request.id };
    case 'current':
    case 'idle':
      return { kind: 'recall' };
  }
}

export function waitingBeats(boundary: number, position: number): number {
  return Math.max(0, Math.ceil(boundary - position));
}
