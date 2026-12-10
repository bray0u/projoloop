import { readFileSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  controllerPairingSchema,
  displayAssignmentSchema,
} from '../domain/bridge';
import {
  startupChoiceSchema,
  stoppedProjectSchema,
  type StoppedProject,
} from '../domain/start';
import { columnWidthsSchema } from '../domain/columns';
import { renderQualitySchema } from '../domain/render-quality';
import { frameRateSchema } from '../domain/frame-rate';
import {
  VIDEO_DECODING_DEFAULT,
  videoDecodingSchema,
} from '../domain/video-decoding';
import { drivenFirstSchema } from '../domain/row-order';
import { perfGraphSchema } from '../domain/perf-graph';
import { outputsClosableSchema } from '../domain/output-close';
import { showPresetsSchema } from '../domain/show-presets';
import { tooltipDelaySchema } from '../domain/tooltips';
import { oscSettingsSchema } from '../domain/osc';
import { padRateSchema, remoteSwitchSchema } from '../domain/remote';
import { shadersPerSceneSchema } from '../domain/definitions/shader';
import { themeChoiceSchema } from '../domain/theme';
import { recentProjectSchema } from './recent-projects';
import { writeFileSafely } from './safe-write';

const cameraPairingSchema = z.strictObject({
  deviceId: z.string().min(1),
  label: z.string(),
});
export type CameraPairing = z.infer<typeof cameraPairingSchema>;

const audioPairingSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('device'),
    deviceId: z.string().min(1),
    label: z.string(),
  }),
  z.strictObject({ kind: z.literal('system') }),
]);

const byProject = <Value extends z.ZodType>(value: Value) =>
  z.record(z.string(), z.record(z.string(), value));

const machineSettingsSchema = z.strictObject({
  version: z.literal(1),
  linkedMedia: byProject(z.string().min(1)).default({}),
  pickFolders: byProject(z.string().min(1)).default({}),
  cameras: byProject(cameraPairingSchema).default({}),
  audio: byProject(audioPairingSchema).default({}),
  controllers: byProject(controllerPairingSchema.nullable()).default({}),
  displays: byProject(displayAssignmentSchema.nullable()).default({}),
  theme: themeChoiceSchema.optional(),
  recents: z.array(recentProjectSchema).default([]),
  startup: startupChoiceSchema.default('start'),
  columns: columnWidthsSchema.optional().catch(undefined),
  tooltipDelay: tooltipDelaySchema.optional().catch(undefined),
  renderQuality: renderQualitySchema.optional().catch(undefined),
  frameRate: frameRateSchema.optional().catch(undefined),
  videoDecoding: videoDecodingSchema.optional().catch(undefined),
  drivenFirst: drivenFirstSchema.optional().catch(undefined),
  shadersTrying: z.boolean().optional().catch(undefined),
  perfGraph: perfGraphSchema.optional().catch(undefined),
  outputsClosable: outputsClosableSchema.optional().catch(undefined),
  showPresets: showPresetsSchema.optional().catch(undefined),
  remote: remoteSwitchSchema.optional().catch(undefined),
  padRate: padRateSchema.optional().catch(undefined),
  shadersPerScene: shadersPerSceneSchema.optional().catch(undefined),
  osc: oscSettingsSchema.optional().catch(undefined),
  recordFolder: z.string().min(1).optional().catch(undefined),
  openProject: stoppedProjectSchema.optional(),
});
export type MachineSettings = z.infer<typeof machineSettingsSchema>;

export const MACHINE_SETTINGS_FILE = 'machine-settings.json';

export function emptyMachineSettings(): MachineSettings {
  return {
    version: 1,
    linkedMedia: {},
    pickFolders: {},
    cameras: {},
    audio: {},
    controllers: {},
    displays: {},
    recents: [],
    startup: 'start',
  };
}

export function withOpenProject(
  settings: MachineSettings,
  open: StoppedProject | undefined,
): MachineSettings {
  const next = { ...settings };
  delete next.openProject;
  return open ? { ...next, openProject: open } : next;
}

function parseMachineSettings(text: string): MachineSettings {
  const parsed = machineSettingsSchema.safeParse(JSON.parse(text));
  return parsed.success ? parsed.data : emptyMachineSettings();
}

export async function readMachineSettings(
  folder: string,
): Promise<MachineSettings> {
  try {
    return parseMachineSettings(
      await readFile(path.join(folder, MACHINE_SETTINGS_FILE), 'utf8'),
    );
  } catch {
    return emptyMachineSettings();
  }
}

export function readMachineSettingsSync(folder: string): MachineSettings {
  try {
    return parseMachineSettings(
      readFileSync(path.join(folder, MACHINE_SETTINGS_FILE), 'utf8'),
    );
  } catch {
    return emptyMachineSettings();
  }
}

export function startSwitches(settings: MachineSettings): string[] {
  const decoding = settings.videoDecoding ?? VIDEO_DECODING_DEFAULT;
  return decoding === 'cpu' ? ['disable-accelerated-video-decode'] : [];
}

export async function writeMachineSettings(
  folder: string,
  settings: MachineSettings,
): Promise<void> {
  await mkdir(folder, { recursive: true });
  await writeFileSafely(
    folder,
    MACHINE_SETTINGS_FILE,
    `${JSON.stringify(settings, null, 2)}
`,
  );
}

export type EntryKey =
  | 'linkedMedia'
  | 'pickFolders'
  | 'cameras'
  | 'audio'
  | 'controllers'
  | 'displays';
export type EntryValue<Key extends EntryKey> =
  MachineSettings[Key][string][string];

export function entriesFor<Key extends EntryKey>(
  settings: MachineSettings | undefined,
  key: Key,
  projectId: string | undefined,
  ids: readonly string[],
): Record<string, NonNullable<EntryValue<Key>>> {
  const saved = ((projectId && settings?.[key][projectId]) || {}) as Partial<
    Record<string, EntryValue<Key>>
  >;
  const found: Record<string, NonNullable<EntryValue<Key>>> = {};
  for (const id of ids) {
    const value = saved[id];
    if (value) found[id] = value;
  }
  return found;
}

export function withEntry<Key extends EntryKey>(
  settings: MachineSettings,
  key: Key,
  projectId: string,
  id: string,
  value: EntryValue<Key>,
): MachineSettings {
  return {
    ...settings,
    [key]: {
      ...settings[key],
      [projectId]: { ...settings[key][projectId], [id]: value },
    },
  };
}

export function machineDataFolder(options: {
  isPackaged: boolean;
  exePath: string;
  userDataPath: string;
  override: string | undefined;
}): string {
  if (options.override) return options.override;
  return options.isPackaged
    ? path.join(path.dirname(options.exePath), 'Projoloop Data')
    : path.join(options.userDataPath, 'Projoloop Data');
}
