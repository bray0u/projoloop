export const WORKSPACES = ['prepare', 'map', 'run'] as const;
export type Workspace = (typeof WORKSPACES)[number];

export function opensOnAir(workspace: Workspace): boolean {
  return workspace !== 'prepare';
}
