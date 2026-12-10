import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it } from 'vitest';
import {
  historyMenuStateSchema,
  type HistoryMenuState,
} from '../domain/bridge';
import type { Workspace } from '../domain/workspaces';
import {
  appMenuTemplate,
  type MenuCommand,
  type MenuRecents,
} from './app-menu';

const windows = { platform: 'win32', dev: false } as const;
const mac = { platform: 'darwin', dev: false } as const;
const noRecents: MenuRecents = {
  list: [],
  missing: new Set(),
  open: undefined,
};
const nothingToUndo: HistoryMenuState = { undo: null, redo: null };

function build({
  history = nothingToUndo,
  options = windows,
  projectOpen = true,
  recents = noRecents,
  onAir = false,
}: {
  history?: HistoryMenuState;
  options?: { platform: NodeJS.Platform; dev: boolean };
  projectOpen?: boolean;
  recents?: MenuRecents;
  onAir?: boolean;
} = {}) {
  const ran: MenuCommand[] = [];
  const shown: Workspace[] = [];
  const opened: string[] = [];
  const template = appMenuTemplate(
    { history, projectOpen, onAir, recents },
    (command) => ran.push(command),
    {
      ...options,
      showWorkspace: (workspace) => shown.push(workspace),
      openRecent: (folder) => opened.push(folder),
    },
  );
  const menu = (label: string) =>
    (template.find((entry) => entry.label === label)?.submenu ??
      []) as MenuItemConstructorOptions[];
  const item = (id: string) => {
    const found = [
      ...menu('File'),
      ...menu('Edit'),
      ...menu('View'),
      ...menu('Help'),
    ].find((entry) => entry.id === id);
    if (!found) throw new Error(`No ${id} item.`);
    return found;
  };
  const click = (id: string) => {
    (item(id).click as () => void)();
  };
  const recentLines = () =>
    item('openRecent').submenu as MenuItemConstructorOptions[];
  return { template, menu, item, click, ran, shown, opened, recentLines };
}

function withRecents(
  recents: Partial<MenuRecents>,
  options: { platform: NodeJS.Platform; dev: boolean } = windows,
) {
  return build({ options, recents: { ...noRecents, ...recents } });
}

const views = ['view.prepare', 'view.map', 'view.run'];

describe('the application menu', () => {
  it('has the File, Edit, View and Help menus in a packaged Windows build', () => {
    const { template, menu } = build();
    expect(template.map((entry) => entry.label)).toEqual([
      'File',
      'Edit',
      'View',
      'Help',
    ]);
    expect(menu('Help').map((entry) => entry.id)).toEqual(['keys']);
    expect(menu('View').map((entry) => entry.id)).toEqual(views);
    expect(menu('File').map((entry) => entry.id ?? entry.type)).toEqual([
      'new',
      'open',
      'openRecent',
      'separator',
      'save',
      'restore',
      'close',
      'separator',
      'settings',
      'separator',
      'quit',
    ]);
    expect(menu('Edit').map((entry) => entry.id)).toEqual(['undo', 'redo']);
  });

  it('turns Undo and Redo off when there is nothing to undo or redo', () => {
    const { item } = build();
    expect(item('undo')).toMatchObject({ label: 'Undo', enabled: false });
    expect(item('redo')).toMatchObject({ label: 'Redo', enabled: false });
  });

  it('names the edit Undo and Redo would act on', () => {
    const { item } = build({
      history: { undo: 'gradient.angle', redo: 'layer.opacity' },
    });
    expect(item('undo')).toMatchObject({
      label: 'Undo Change angle',
      enabled: true,
    });
    expect(item('redo')).toMatchObject({
      label: 'Redo Change opacity',
      enabled: true,
    });
  });

  it('names a change of an effect setting, as the interface sends it', () => {
    const state = historyMenuStateSchema.parse({
      undo: 'effect.setting/time.freeze/frozen',
      redo: 'effect.setting/color.adjustment/gamma',
    });
    const { item } = build({ history: state });
    expect(item('undo').label).toBe('Undo Freeze or release');
    expect(item('redo').label).toBe('Redo Change gamma');
  });

  it('refuses a history state naming no edit', () => {
    const accepts = (undo: unknown) =>
      historyMenuStateSchema.safeParse({ undo, redo: null }).success;
    expect(accepts('layer.add')).toBe(true);
    expect(accepts('effect.setting/')).toBe(true);
    expect(accepts('effect.settings/x/y')).toBe(false);
    expect(accepts('layer.explode')).toBe(false);
    expect(accepts(7)).toBe(false);
  });

  it('runs the matching command when an item is clicked', () => {
    const { click, ran } = build({
      history: { undo: 'gradient.angle', redo: null },
    });
    click('undo');
    click('redo');
    expect(ran).toEqual(['undo', 'redo']);
  });

  it('shows the keys without taking them from the window', () => {
    const { item } = build();
    expect(item('undo')).toMatchObject({
      accelerator: 'CmdOrCtrl+Z',
      registerAccelerator: false,
    });
    expect(item('redo')).toMatchObject({
      accelerator: 'CmdOrCtrl+Y',
      registerAccelerator: false,
    });
  });

  it('uses the macOS Redo key and leads with the application menu on macOS', () => {
    const { template, item } = build({ options: mac });
    expect(item('redo').accelerator).toBe('CmdOrCtrl+Shift+Z');
    expect(template[0]?.role).toBe('appMenu');
    expect(template).toHaveLength(5);
  });

  it('opens Keys and bindings from Help on F1, with or without a project, On Air too', () => {
    for (const state of [
      { projectOpen: true },
      { projectOpen: false },
      { onAir: true },
    ]) {
      const { item, click, ran } = build(state);
      expect(item('keys')).toMatchObject({
        label: 'Keys and bindings',
        enabled: true,
        accelerator: 'F1',
        registerAccelerator: false,
      });
      click('keys');
      expect(ran).toEqual(['keys']);
    }
  });

  it('offers Settings… with its key, with or without a project: in File on Windows', () => {
    for (const projectOpen of [true, false]) {
      const { item, click, ran } = build({ projectOpen });
      expect(item('settings')).toMatchObject({
        label: 'Settings…',
        enabled: true,
        accelerator: 'CmdOrCtrl+,',
      });
      click('settings');
      expect(ran).toEqual(['settings']);
    }
  });

  it('puts Settings… in the application menu on macOS, not in File', () => {
    const { template, menu, ran } = build({ options: mac });
    expect(menu('File').map((entry) => entry.id ?? entry.type)).toEqual([
      'new',
      'open',
      'openRecent',
      'separator',
      'save',
      'restore',
      'close',
    ]);
    const app = template[0]?.submenu as MenuItemConstructorOptions[];
    expect(app.map((entry) => entry.id ?? entry.role ?? entry.type)).toEqual([
      'about',
      'separator',
      'settings',
      'separator',
      'services',
      'separator',
      'hide',
      'hideOthers',
      'unhide',
      'separator',
      'quit',
    ]);
    (app[2]?.click as () => void)();
    expect(ran).toEqual(['settings']);
  });

  it('adds reload and developer tools in dev only', () => {
    const { template, menu } = build({
      options: { platform: 'win32', dev: true },
    });
    expect(template.map((entry) => entry.label)).toEqual([
      'File',
      'Edit',
      'View',
      'Help',
    ]);
    expect(menu('View').slice(3)).toEqual([
      { type: 'separator' },
      { role: 'reload' },
      { role: 'toggleDevTools' },
    ]);
  });

  it('lists the three views under View, with their keys, and shows the one clicked', () => {
    const { menu, click, shown, ran } = build();
    expect(
      menu('View').map((entry) => [entry.label, entry.accelerator]),
    ).toEqual([
      ['Prepare', 'CmdOrCtrl+1'],
      ['Map', 'CmdOrCtrl+2'],
      ['Run', 'CmdOrCtrl+3'],
    ]);
    for (const id of views) click(id);
    expect(shown).toEqual(['prepare', 'map', 'run']);
    expect(ran).toEqual([]);
  });

  it('keeps the views in View, turned off, without a project', () => {
    const { menu } = build({ projectOpen: false });
    expect(menu('View').map((entry) => [entry.id, entry.enabled])).toEqual([
      ['view.prepare', false],
      ['view.map', false],
      ['view.run', false],
    ]);
  });

  it('turns Prepare off On Air, and keeps Map and Run', () => {
    const { menu } = build({ onAir: true });
    expect(menu('View').map((entry) => [entry.id, entry.enabled])).toEqual([
      ['view.prepare', false],
      ['view.map', true],
      ['view.run', true],
    ]);
  });

  it('has no theme in the menus: the theme is chosen in Settings', () => {
    const dev = { platform: 'win32', dev: true } as const;
    for (const options of [windows, mac, dev]) {
      const ids = build({ options })
        .template.flatMap(
          (entry) => (entry.submenu ?? []) as MenuItemConstructorOptions[],
        )
        .map((entry) => entry.id ?? entry.label);
      expect(ids.filter((id) => id?.startsWith('theme'))).toEqual([]);
      expect(ids).not.toContain('Theme');
    }
  });

  it('offers New project and Open… with their keys, also without a project', () => {
    const { item } = build({ projectOpen: false });
    expect(item('new')).toMatchObject({
      label: 'New project',
      enabled: true,
      accelerator: 'CmdOrCtrl+N',
    });
    expect(item('open')).toMatchObject({
      label: 'Open…',
      enabled: true,
      accelerator: 'CmdOrCtrl+O',
    });
  });

  it('turns Save and Close project off without a project', () => {
    const { item } = build({ projectOpen: false });
    expect(item('save')).toMatchObject({ label: 'Save', enabled: false });
    expect(item('close')).toMatchObject({
      label: 'Close project',
      enabled: false,
    });
  });

  it('turns Save (with its key) and Close project on with a project', () => {
    const { item } = build();
    expect(item('save')).toMatchObject({
      enabled: true,
      accelerator: 'CmdOrCtrl+S',
    });
    expect(item('close')).toMatchObject({ enabled: true });
    expect(item('close')).not.toHaveProperty('accelerator');
  });

  it('offers Restore a backup… with a project open and not On Air', () => {
    expect(build().item('restore')).toMatchObject({
      label: 'Restore a backup…',
      enabled: true,
    });
    expect(build({ projectOpen: false }).item('restore')).toMatchObject({
      enabled: false,
    });
    expect(build({ onAir: true }).item('restore')).toMatchObject({
      enabled: false,
    });
  });

  it('runs the File command that was clicked', () => {
    const { click, ran } = build();
    for (const id of ['new', 'open', 'save', 'restore', 'close']) click(id);
    expect(ran).toEqual(['new', 'open', 'save', 'restore', 'close']);
  });

  it('offers Quit Projoloop at the end of File on Windows, with no key', () => {
    for (const projectOpen of [true, false]) {
      const { item, click, ran } = build({ projectOpen });
      expect(item('quit')).toMatchObject({
        label: 'Quit Projoloop',
        enabled: true,
      });
      expect(item('quit')).not.toHaveProperty('accelerator');
      click('quit');
      expect(ran).toEqual(['quit']);
    }
  });

  it('lists the recent projects under Open recent, newest first, by name', () => {
    const { item, recentLines } = withRecents({
      list: [
        { folder: 'D:\\Shows\\Warehouse', name: 'Warehouse' },
        { folder: 'D:\\Shows\\Club', name: 'Club' },
      ],
    });
    expect(item('openRecent')).toMatchObject({ label: 'Open recent' });
    expect(
      recentLines().map((entry) => [entry.label ?? entry.type, entry.enabled]),
    ).toEqual([
      ['Warehouse', true],
      ['Club', true],
      ['separator', undefined],
      ['Clear list', true],
    ]);
  });

  it('opens the recent project clicked, and clears the list', () => {
    const { recentLines, opened, ran } = withRecents({
      list: [
        { folder: 'D:\\A', name: 'A' },
        { folder: 'D:\\B', name: 'B' },
      ],
    });
    for (const entry of recentLines()) {
      (entry.click as (() => void) | undefined)?.();
    }
    expect(opened).toEqual(['D:\\A', 'D:\\B']);
    expect(ran).toEqual(['clearRecents']);
  });

  it('turns off the open project and a missing folder, which says so', () => {
    const { recentLines } = withRecents({
      list: [
        { folder: 'D:\\Open', name: 'Open' },
        { folder: 'D:\\Gone', name: 'Gone' },
        { folder: 'D:\\Here', name: 'Here' },
      ],
      missing: new Set(['D:\\Gone']),
      open: 'D:\\Open',
    });
    expect(
      recentLines()
        .slice(0, 3)
        .map((entry) => [entry.label, entry.enabled]),
    ).toEqual([
      ['Open', false],
      ['Gone (folder not found)', false],
      ['Here', true],
    ]);
  });

  it('says there are no projects yet when the list is empty', () => {
    const { recentLines } = withRecents({});
    expect(recentLines()).toEqual([
      { id: 'noRecents', label: 'No projects yet', enabled: false },
    ]);
  });

  it('shows an ampersand in a project name, not a Windows access key', () => {
    const list = [{ folder: 'D:\\R', name: 'Rock & Roll' }];
    const label = (platform: NodeJS.Platform) =>
      withRecents({ list }, { platform, dev: false }).recentLines()[0]?.label;
    expect(label('win32')).toBe('Rock && Roll');
    expect(label('darwin')).toBe('Rock & Roll');
  });
});
