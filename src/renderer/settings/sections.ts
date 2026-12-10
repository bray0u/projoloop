export const PROJECT_SECTIONS = ['controllers', 'beat'] as const;
export const COMPUTER_SECTIONS = [
  'startup',
  'appearance',
  'render',
  'remote',
] as const;

export type Section =
  (typeof PROJECT_SECTIONS)[number] | (typeof COMPUTER_SECTIONS)[number];

export const FIRST_SECTION: Section = 'controllers';

export function needsProject(section: Section): boolean {
  return (PROJECT_SECTIONS as readonly Section[]).includes(section);
}

export function shownSection(wanted: Section, hasProject: boolean): Section {
  return needsProject(wanted) && !hasProject ? 'appearance' : wanted;
}
