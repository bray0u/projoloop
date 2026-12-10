import type { MenuItemConstructorOptions } from 'electron';
import { accelerator, type AppKeyId } from '../domain/app-keys';
import type {
  FileCommand,
  HistoryCommand,
  HistoryMenuState,
} from '../domain/bridge';
import { editText } from '../domain/edit-text';
import type { EditLabel } from '../domain/edits';
import { text } from '../domain/strings';
import { opensOnAir, WORKSPACES, type Workspace } from '../domain/workspaces';

export type MenuCommand =
  HistoryCommand | FileCommand | 'settings' | 'clearRecents' | 'keys';

const VIEW_KEYS: Record<Workspace, AppKeyId> = {
  prepare: 'app.prepare',
  map: 'app.map',
  run: 'app.run',
};

export interface MenuRecents {
  list: readonly { folder: string; name: string }[];
  missing: ReadonlySet<string>;
  open: string | undefined;
}

export interface MenuState {
  history: HistoryMenuState;
  projectOpen: boolean;
  onAir: boolean;
  recents: MenuRecents;
}

function historyItem(
  command: HistoryCommand,
  edit: EditLabel | null,
  accelerator: string,
  run: (command: MenuCommand) => void,
): MenuItemConstructorOptions {
  return {
    id: command,
    label:
      edit === null
        ? text(`history.${command}`)
        : text(`history.${command}.edit`, { edit: editText(edit) }),
    enabled: edit !== null,
    accelerator,
    registerAccelerator: false,
    click: () => {
      run(command);
    },
  };
}

function fileItem(
  command: Exclude<MenuCommand, HistoryCommand | 'keys'>,
  enabled: boolean,
  run: (command: MenuCommand) => void,
  accelerator?: string,
): MenuItemConstructorOptions {
  return {
    id: command,
    label: text(`file.${command}`),
    enabled,
    ...(accelerator === undefined ? {} : { accelerator }),
    click: () => {
      run(command);
    },
  };
}

function menuName(name: string, platform: NodeJS.Platform): string {
  return platform === 'darwin' ? name : name.replaceAll('&', '&&');
}

function recentMenu(
  { list, missing, open }: MenuRecents,
  run: (command: MenuCommand) => void,
  openRecent: (folder: string) => void,
  platform: NodeJS.Platform,
): MenuItemConstructorOptions {
  const lines: MenuItemConstructorOptions[] = list.map(
    ({ folder, name }, index) => {
      const shown = menuName(name, platform);
      const gone = missing.has(folder);
      return {
        id: `recent.${String(index)}`,
        label: gone ? text('file.recentMissing', { name: shown }) : shown,
        enabled: !gone && folder !== open,
        click: () => {
          openRecent(folder);
        },
      };
    },
  );
  return {
    id: 'openRecent',
    label: text('file.openRecent'),
    submenu:
      lines.length === 0
        ? [{ id: 'noRecents', label: text('file.noRecents'), enabled: false }]
        : [
            ...lines,
            { type: 'separator' },
            fileItem('clearRecents', true, run),
          ],
  };
}

function viewItems(
  { projectOpen, onAir }: Pick<MenuState, 'projectOpen' | 'onAir'>,
  show: (workspace: Workspace) => void,
): MenuItemConstructorOptions[] {
  return WORKSPACES.map((workspace) => ({
    id: `view.${workspace}`,
    label: text(`workspace.${workspace}`),
    enabled: projectOpen && (!onAir || opensOnAir(workspace)),
    accelerator: accelerator(VIEW_KEYS[workspace]),
    click: () => {
      show(workspace);
    },
  }));
}

function macAppMenu(settings: MenuItemConstructorOptions) {
  const submenu: MenuItemConstructorOptions[] = [
    { role: 'about' },
    { type: 'separator' },
    settings,
    { type: 'separator' },
    { role: 'services' },
    { type: 'separator' },
    { role: 'hide' },
    { role: 'hideOthers' },
    { role: 'unhide' },
    { type: 'separator' },
    { role: 'quit' },
  ];
  return { role: 'appMenu', submenu } as const;
}

export function appMenuTemplate(
  { history, projectOpen, onAir, recents }: MenuState,
  run: (command: MenuCommand) => void,
  options: {
    platform: NodeJS.Platform;
    dev: boolean;
    showWorkspace: (workspace: Workspace) => void;
    openRecent: (folder: string) => void;
  },
): MenuItemConstructorOptions[] {
  const mac = options.platform === 'darwin';
  const settings = fileItem('settings', true, run, accelerator('app.settings'));
  const inFile: MenuItemConstructorOptions[] = [
    { type: 'separator' },
    settings,
    { type: 'separator' },
    fileItem('quit', true, run),
  ];
  const devItems: MenuItemConstructorOptions[] = [
    { type: 'separator' },
    { role: 'reload' },
    { role: 'toggleDevTools' },
  ];
  return [
    ...(mac ? [macAppMenu(settings)] : []),
    {
      label: text('menu.file'),
      submenu: [
        fileItem('new', true, run, accelerator('app.new')),
        fileItem('open', true, run, accelerator('app.open')),
        recentMenu(recents, run, options.openRecent, options.platform),
        { type: 'separator' },
        fileItem('save', projectOpen, run, accelerator('app.save')),
        fileItem('restore', projectOpen && !onAir, run),
        fileItem('close', projectOpen, run),
        ...(mac ? [] : inFile),
      ],
    },
    {
      label: text('menu.edit'),
      submenu: [
        historyItem('undo', history.undo, accelerator('app.undo'), run),
        historyItem(
          'redo',
          history.redo,
          accelerator('app.redo', mac ? 1 : 0),
          run,
        ),
      ],
    },
    {
      label: text('menu.view'),
      submenu: [
        ...viewItems({ projectOpen, onAir }, options.showWorkspace),
        ...(options.dev ? devItems : []),
      ],
    },
    {
      label: text('menu.help'),
      submenu: [
        {
          id: 'keys',
          label: text('keys.title'),
          enabled: true,
          accelerator: accelerator('help.keys'),
          registerAccelerator: false,
          click: () => {
            run('keys');
          },
        },
      ],
    },
  ];
}
