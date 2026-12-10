export type Spec = string;

interface Rule {
  path: RegExp;
  specs: readonly Spec[];
}

const PREPARE = ['app', 'effects', 'column-borders'];
const KIT = [...PREPARE, 'color-picker', 'text-selection', 'theme'];

const RULES: readonly Rule[] = [
  { path: /^(tasks|docs|scripts|\.claude|\.codex)\/|\.md$/, specs: [] },
  { path: /^src\/web\//, specs: [] },
  {
    path: /^src\/domain\/(project|schema|persist|migrat)/,
    specs: ['projects'],
  },
  { path: /^src\/domain\//, specs: [] },
  {
    path: /^src\/(renderer\/presets\/|main\/presets|domain\/(presets|built-in-presets|show-presets))|^src\/renderer\/styles\/views\/presets/,
    specs: ['presets'],
  },
  { path: /^src\/masks\/|^src\/renderer\/.*[Mm]ask/, specs: ['masks'] },
  {
    path: /^src\/effects\//,
    specs: ['effects', 'effects-catalog', 'effect-look', 'time-effects'],
  },
  {
    path: /^src\/runtime\/|^src\/renderer\/render-client/,
    specs: [
      'app',
      'effects-catalog',
      'effect-look',
      'time-effects',
      'preview-status',
    ],
  },
  {
    path: /^src\/(runtime\/shader-(pictures|plan|runner|noise|frame)|domain\/(shader-(code|declarations|variables|edits|box-edits|mouse)|mouse-layers|definitions\/shader)|renderer\/(shader-guard|controls\/move-mouse|scene\/(MouseOverlay|PreviewMouse)|scene\/shader-|scene\/inspector\/Shader(Settings|Variables)|ui\/CodeBox))/,
    specs: ['shader'],
  },
  { path: /^src\/renderer\/worker-canvas/, specs: ['app', 'map', 'run'] },
  {
    path: /^src\/renderer\/display-frames/,
    specs: ['output-pace', 'app', 'timeline', 'run', 'media', 'controls'],
  },
  {
    path: /^src\/renderer\/(output\/projection-window|media\/(players|live-capture))/,
    specs: ['output-pace'],
  },
  {
    path: /^src\/renderer\/(timeline\/|styles\/views\/timeline)/,
    specs: ['timeline', 'effects'],
  },
  {
    path: /^src\/renderer\/(scene|app\/session-store|ui\/(SettingRow|live-))|^src\/renderer\/styles\/(kit\/setting-row|views\/(prepare|scene-view|layers))/,
    specs: PREPARE,
  },
  { path: /^src\/renderer\/scene\/inspector\//, specs: ['timeline'] },
  { path: /^src\/renderer\/color\//, specs: ['color-picker'] },
  {
    path: /^src\/renderer\/(controls|controllers|bindings)\//,
    specs: ['controls'],
  },
  {
    path: /^src\/renderer\/audio\/|^src\/main\/audio/,
    specs: ['audio', 'system-audio'],
  },
  {
    path: /^src\/renderer\/media\/|^src\/main\/media/,
    specs: ['media', 'linked-layers', 'change-source', 'text'],
  },
  {
    path: /^src\/renderer\/(map|output)\/|^src\/renderer\/styles\/views\/map/,
    specs: ['map', 'map-run-columns'],
  },
  {
    path: /^src\/renderer\/run\/|^src\/renderer\/styles\/views\/run/,
    specs: ['run', 'playlist-next-up', 'map-run-columns'],
  },
  {
    path: /^src\/renderer\/arrange\/|^src\/renderer\/styles\/views\/arrange/,
    specs: ['arrange', 'run'],
  },
  {
    path: /^src\/(remote\/|main\/remote|renderer\/(run\/(use-remote|remote-show|remote-mouse)|app\/remote-store|settings\/RemoteSection|styles\/views\/remote))|^vite\.remote\.config/,
    specs: ['remote'],
  },
  {
    path: /^src\/renderer\/(settings\/RemoteSection|controllers\/OscPanel)/,
    specs: ['controls', 'shader'],
  },
  {
    path: /^src\/(renderer\/backups\/|main\/backup|domain\/(backups|project-changes))|^src\/renderer\/styles\/views\/backups/,
    specs: ['backups'],
  },
  { path: /^src\/renderer\/cost\//, specs: ['diagnostics'] },
  { path: /^src\/renderer\/perf\//, specs: ['perf-strip'] },
  {
    path: /^src\/renderer\/settings\//,
    specs: ['projects', 'render-quality', 'theme', 'controls'],
  },
  {
    path: /^src\/renderer\/(app\/(?!session-store)|main\.tsx|index\.html)/,
    specs: ['app', 'projects', 'theme'],
  },
  { path: /^src\/(main|preload)\//, specs: ['app', 'projects', 'map'] },
  {
    path: /^src\/renderer\/(help\/|styles\/views\/(beat-bar|on-air|shell|keys-sheet))/,
    specs: ['app'],
  },
  {
    path: /^src\/renderer\/styles\/views\/(bindings|controllers)/,
    specs: ['controls'],
  },
  {
    path: /^src\/renderer\/styles\/views\/(color|gradient)/,
    specs: ['color-picker'],
  },
  { path: /^src\/renderer\/styles\/views\/cost/, specs: ['diagnostics'] },
  { path: /^src\/renderer\/styles\/views\/perf/, specs: ['perf-strip'] },
  {
    path: /^src\/renderer\/styles\/views\/(media|pickers)/,
    specs: ['media'],
  },
  {
    path: /^src\/renderer\/styles\/views\/playlist/,
    specs: ['run', 'playlist-next-up'],
  },
  {
    path: /^src\/renderer\/styles\/views\/settings/,
    specs: ['projects', 'render-quality', 'theme'],
  },
  { path: /^src\/renderer\/styles\/views\/show-on-display/, specs: ['map'] },
  {
    path: /^src\/renderer\/styles\/views\/(start-screen|new-project)/,
    specs: ['projects'],
  },
  { path: /^src\/renderer\/styles\/views\/theme-popup/, specs: ['theme'] },
  {
    path: /^src\/renderer\/(ui\/(?!SettingRow|live-)|styles\/(index|tokens)\.css|styles\/kit\/(?!setting-row)|fonts\.css)/,
    specs: KIT,
  },
];

export interface Picked {
  specs: Spec[];
  unknown: string[];
}

function specsFor(
  file: string,
  all: readonly Spec[],
): readonly Spec[] | undefined {
  const spec = /^e2e\/(.+)\.spec\.ts$/.exec(file)?.[1];
  if (spec !== undefined) return [spec];
  if (/\.test\.tsx?$|\/test-[\w-]+\.tsx?$/.test(file)) return [];
  if (/^e2e\/(launch|fixtures|fidelity|reference)\.ts$/.test(file)) return all;
  const rules = RULES.filter((rule) => rule.path.test(file));
  if (rules.length === 0 && file.startsWith('src/')) return undefined;
  return rules.flatMap((rule) => rule.specs);
}

export function pickSpecs(
  files: readonly string[],
  all: readonly Spec[],
): Picked {
  const specs = new Set<Spec>();
  const unknown: string[] = [];
  for (const raw of files) {
    const file = raw.replaceAll('\\', '/');
    const found = specsFor(file, all);
    if (found === undefined) unknown.push(file);
    for (const each of found ?? []) specs.add(each);
  }
  return {
    specs: [...specs].filter((spec) => all.includes(spec)).sort(),
    unknown,
  };
}
