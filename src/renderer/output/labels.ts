import type { Display } from '../../domain/bridge';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import type {
  ActivationProblem,
  Activity,
  Connection,
} from './projection-state';

const ACTIVITY_SHAPES: Record<Activity, string> = {
  inactive: '○',
  starting: '◔',
  active: '●',
  disconnected: '✕',
  review: '◇',
  failed: '!',
  closed: '✕',
};

export function activityShape(activity: Activity): string {
  return ACTIVITY_SHAPES[activity];
}

export function activityLabel(activity: Activity): string {
  return text(`activity.${activity}`);
}

export function displayLabel(display: Display): string {
  return text('show.display', {
    name: display.label || display.id,
    width: String(display.width),
    height: String(display.height),
  });
}

export function displayOption(
  display: Display,
  usedBy: string | undefined,
): string {
  const name = displayLabel(display);
  if (usedBy !== undefined) {
    return text('map.display.used', { name, output: usedBy });
  }
  return display.editor ? text('map.display.editor', { name }) : name;
}

export function connectionLabel(
  connection: Connection,
  assignedName: string | undefined,
): string {
  switch (connection.state) {
    case 'unassigned':
      return text('connection.unassigned');
    case 'connected':
      return displayLabel(connection.display);
    case 'missing':
      return assignedName
        ? text('connection.missing', { name: assignedName })
        : text('problem.missing');
    case 'changed':
      return text('connection.changed', {
        name: connection.display.label || connection.display.id,
        width: String(connection.display.width),
        height: String(connection.display.height),
      });
  }
}

export function problemLabel(problem: ActivationProblem): string {
  return text(`problem.${problem}`);
}

export function outputNamed(project: Project, id: string): string | undefined {
  return project.projectionArrangement.outputDestinations.find(
    (entry) => entry.id === id,
  )?.name;
}
