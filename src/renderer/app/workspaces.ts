import { opensOnAir, type Workspace } from '../../domain/workspaces';
import type { Place } from '../run/services';

export { WORKSPACES, type Workspace } from '../../domain/workspaces';

export function shownWorkspace(
  workspace: Workspace,
  onAir: boolean,
): Workspace {
  return onAir && !opensOnAir(workspace) ? 'run' : workspace;
}

export function placeOf(
  place: Place,
  onAir: boolean,
): Workspace | 'controllers' | undefined {
  if (place === 'controllers' || place === 'map') return place;
  return onAir ? undefined : place;
}

export function goTo(
  where: ReturnType<typeof placeOf>,
  openDialog: (open: boolean) => void,
  choose: (workspace: Workspace) => void,
): void {
  if (where === 'controllers') openDialog(true);
  else if (where) choose(where);
}
