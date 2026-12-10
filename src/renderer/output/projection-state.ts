import type { Display, DisplayAssignment } from '../../domain/bridge';

export type Activity =
  | 'inactive'
  | 'starting'
  | 'active'
  | 'disconnected'
  | 'review'
  | 'failed'
  | 'closed';

export type Connection =
  | { state: 'unassigned' }
  | { state: 'connected'; display: Display }
  | { state: 'missing' }
  | { state: 'changed'; display: Display };

export function connectionOf(
  assignment: DisplayAssignment | undefined,
  displays: readonly Display[],
): Connection {
  if (!assignment) return { state: 'unassigned' };
  const display = displays.find(
    (candidate) => candidate.id === assignment.displayId,
  );
  if (!display) return { state: 'missing' };
  const same =
    display.label === assignment.label &&
    display.width === assignment.width &&
    display.height === assignment.height;
  return same ? { state: 'connected', display } : { state: 'changed', display };
}

export function activityAfter(
  activity: Activity,
  connection: Connection,
): Activity {
  const connected = connection.state === 'connected';
  if (isProjecting(activity) && !connected) {
    return 'disconnected';
  }
  if (activity === 'disconnected' && connected) return 'review';
  if (activity === 'review' && !connected) return 'disconnected';
  return activity;
}

export function assignmentOf(display: Display): DisplayAssignment {
  return {
    displayId: display.id,
    label: display.label,
    width: display.width,
    height: display.height,
  };
}

export type ActivationProblem = 'unassigned' | 'missing' | 'changed' | 'in-use';

export function activationProblem(
  connection: Connection,
  displayInUse: boolean,
): ActivationProblem | undefined {
  if (connection.state !== 'connected') return connection.state;
  return displayInUse ? 'in-use' : undefined;
}

export function isProjecting(activity: Activity): boolean {
  return activity === 'active' || activity === 'starting';
}
