import { z } from 'zod';
import { MAX_SCENE_PICTURE_BYTES, type OpenResult } from './bridge';

export const START_STATE_CHANNEL = 'start:state';
export const RECENT_OPEN_CHANNEL = 'recent:open';
export const RECENT_LOCATE_CHANNEL = 'recent:locate';
export const RECENT_REMOVE_CHANNEL = 'recent:remove';
export const STOPPED_DISMISS_CHANNEL = 'start:dismiss-stopped';
export const STARTUP_SET_CHANNEL = 'startup:set';
export const SETTINGS_OPEN_CHANNEL = 'settings:open';
export const KEYS_OPEN_CHANNEL = 'keys:open';
export const RECENT_MENU_OPEN_CHANNEL = 'recent:menu-open';
export const RECENTS_CHANGED_CHANNEL = 'recents:changed';

export const STARTUP_CHOICES = ['start', 'reopen'] as const;
export const startupChoiceSchema = z.enum(STARTUP_CHOICES);
export type StartupChoice = z.infer<typeof startupChoiceSchema>;

export const MAX_RECENTS = 12;

export const recentCardSchema = z.strictObject({
  folder: z.string().min(1),
  name: z.string().min(1),
  openedAt: z.iso.datetime(),
  missing: z.boolean(),
  picture: z
    .instanceof(Uint8Array)
    .refine((bytes) => bytes.length <= MAX_SCENE_PICTURE_BYTES)
    .nullable(),
});
export type RecentCard = z.infer<typeof recentCardSchema>;

export const stoppedProjectSchema = z.strictObject({
  folder: z.string().min(1),
  name: z.string().min(1),
});
export type StoppedProject = z.infer<typeof stoppedProjectSchema>;

export const startStateSchema = z.strictObject({
  recents: z.array(recentCardSchema),
  stopped: stoppedProjectSchema.nullable(),
  startup: startupChoiceSchema,
});
export type StartState = z.infer<typeof startStateSchema>;

export const recentRequestSchema = z.strictObject({
  folder: z.string().min(1),
});

export const locateResultSchema = z.enum(['located', 'canceled', 'different']);
export type LocateResult = z.infer<typeof locateResultSchema>;

export interface StartApi {
  startState(): Promise<StartState>;
  openRecent(folder: string): Promise<OpenResult>;
  locateRecent(folder: string): Promise<LocateResult>;
  removeRecent(folder: string): Promise<void>;
  dismissStopped(): Promise<void>;
  setStartup(choice: StartupChoice): Promise<void>;
  onOpenSettings(listener: () => void): () => void;
  onOpenKeys(listener: () => void): () => void;
  onOpenRecent(listener: (folder: string) => void): () => void;
  onRecentsChanged(listener: () => void): () => void;
}

export function reopenTarget(state: StartState): string | undefined {
  if (state.startup !== 'reopen' || state.stopped) return undefined;
  const last = state.recents[0];
  return last && !last.missing ? last.folder : undefined;
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

export function openedWhen(
  openedAt: string,
  now: Date,
): { kind: 'today' | 'yesterday' } | { kind: 'date'; date: string } {
  const opened = new Date(openedAt);
  if (sameDay(opened, now)) return { kind: 'today' };
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  );
  if (sameDay(opened, yesterday)) {
    return { kind: 'yesterday' };
  }
  const date = opened.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(opened.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return { kind: 'date', date };
}
