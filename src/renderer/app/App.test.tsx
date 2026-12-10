import { OSC_OFF } from '../../domain/osc';
import { REMOTE_OFF } from '../../domain/remote';
import { fakeDevices } from '../controls/test-devices';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  SAVE_PAUSE,
  type CloseChoice,
  type WriteResult,
} from '../../domain/autosave';
import type {
  BackupEntry,
  BackupRead,
  BackupStatus,
} from '../../domain/backups';
import type {
  FileCommand,
  HistoryMenuState,
  OpenResult,
  ProjoloopApi,
} from '../../domain/bridge';
import type { LayerId, Project, SourceId } from '../../domain/project';
import { addLayer } from '../../domain/edits';
import { newGeneratedSource } from '../../domain/sources';
import { SHADER_DEFINITION_ID } from '../../domain/definitions/shader';
import { newBinding } from '../../domain/bindings';
import {
  KEYBOARD,
  type Binding,
  type BindingId,
  type BindingTarget,
} from '../../domain/definitions/controls';
import { createNewProject } from '../../domain/new-project';
import { sequentialIds } from '../../domain/test-ids';
import type { ChangeCount } from '../../domain/project-changes';
import { onAirGuard } from '../../domain/on-air';
import { App } from './App';
import { bindingPlaces, goToBinding } from './binding-places';
import { goTo, placeOf, shownWorkspace, type Workspace } from './workspaces';
import { createAppController } from './app-controller';
import {
  enter,
  fakeClient,
  field,
  newProject,
  fakeCapturer,
  quietPairingApi,
  quietDisplayApi,
  quietLutApi,
  quietRecordApi,
  quietMediaApi,
  fakeThemeApi,
  fakeStartApi,
  openTab,
  quietPicturesApi,
  recentCard,
} from '../test-kit';
import { createColumnsStore } from './columns-store';
import { createTooltipsStore } from './tooltips-store';
import { createRenderQualityStore } from './render-quality-store';
import { createStartStore } from './start-store';
import { createThemeStore } from './theme-store';
import type { StartState } from '../../domain/start';
import type { ThemeState } from '../../domain/theme';
import { laptop, projector } from '../output/test-projection';

class QuietResizeObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietResizeObserver);
});

function fakeApi(themeState?: ThemeState, startState?: Partial<StartState>) {
  const theme = fakeThemeApi(themeState);
  const start = fakeStartApi(startState);
  const calls: string[] = [];
  const saved: Project[] = [];
  const menus: HistoryMenuState[] = [];
  const answers = {
    newProject: [] as OpenResult[],
    openProject: [] as OpenResult[],
    save: [] as WriteResult[],
    confirm: [] as CloseChoice[],
  };
  const backups = {
    list: [] as BackupEntry[],
    reads: new Map<string, BackupRead | Promise<BackupRead>>(),
    before: [] as WriteResult[],
    status: { kind: 'ok' } as BackupStatus,
    tell: undefined as ((status: BackupStatus) => void) | undefined,
  };
  const menu = {
    onAir: [] as boolean[],
    show: new Set<(workspace: Workspace) => void>(),
  };
  const api: ProjoloopApi = {
    ...quietMediaApi(),
    ...quietLutApi(),
    ...quietRecordApi(),
    ...quietPairingApi(),
    ...quietDisplayApi(),
    ...theme.api,
    ...quietPicturesApi(),
    ...start.api,
    getAppInfo: () => Promise.resolve({ name: 'Projoloop', version: '0.1.0' }),
    showHistory: (state) => menus.push(state),
    onHistoryCommand: () => () => undefined,
    placeStart: () =>
      Promise.resolve({ name: 'My project', location: 'D:\\Shows' }),
    checkPlace: (place) =>
      Promise.resolve({
        ok: true,
        folder: `${place.location}\\${place.name}`,
        makesLocation: false,
      }),
    chooseLocation: () => Promise.resolve(null),
    newProject(place) {
      calls.push(`new ${place.location}\\${place.name}`);
      return Promise.resolve(
        answers.newProject.shift() ?? { kind: 'canceled' },
      );
    },
    openProject() {
      calls.push('open');
      return Promise.resolve(
        answers.openProject.shift() ?? { kind: 'canceled' },
      );
    },
    saveProject(project) {
      calls.push('save');
      saved.push(project);
      return Promise.resolve(answers.save.shift() ?? { ok: true });
    },
    closeProject() {
      calls.push('close');
      return Promise.resolve();
    },
    confirmClose(reason) {
      calls.push(`confirm: ${reason}`);
      return Promise.resolve(answers.confirm.shift() ?? 'cancel');
    },
    onFileCommand: () => () => undefined,
    listBackups: () => Promise.resolve(backups.list),
    readBackup: (id) =>
      Promise.resolve(backups.reads.get(id.file) ?? { ok: false }),
    backupBeforeRestore() {
      calls.push('before restore');
      return Promise.resolve(backups.before.shift() ?? { ok: true });
    },
    backupStatus: () => Promise.resolve(backups.status),
    onBackupStatus(listener) {
      backups.tell = listener;
      return () => undefined;
    },
    showOnAir: (onAir) => menu.onAir.push(onAir),
    onWorkspaceCommand(listener) {
      menu.show.add(listener);
      return () => menu.show.delete(listener);
    },
    columns: () => Promise.resolve({}),
    saveColumns: () => Promise.resolve(),
    tooltipDelay: () => Promise.resolve(0),
    saveTooltipDelay: () => Promise.resolve(),
    renderQuality: () => Promise.resolve('balanced' as const),
    saveRenderQuality: () => Promise.resolve(),
    frameRate: () => Promise.resolve(60 as const),
    saveFrameRate: () => Promise.resolve(),
    videoDecoding: () => Promise.resolve('cpu' as const),
    saveVideoDecoding: () => Promise.resolve(),
    drivenFirst: () => Promise.resolve(false),
    saveDrivenFirst: () => Promise.resolve(),
    shadersTrying: () => Promise.resolve(false),
    saveShadersTrying: () => Promise.resolve(),
    shadersPerScene: () => Promise.resolve(2),
    saveShadersPerScene: () => Promise.resolve(),
    padRate: () => Promise.resolve(30),
    savePadRate: () => Promise.resolve(),
    perfGraph: () => Promise.resolve(false),
    savePerfGraph: () => Promise.resolve(),
    outputsClosable: () => Promise.resolve(true),
    saveOutputsClosable: () => Promise.resolve(),
    myPresets: () => Promise.resolve([]),
    savePreset: () => Promise.resolve(),
    renamePreset: () => Promise.resolve(),
    deletePreset: () => Promise.resolve(),
    myShaderPresets: () => Promise.resolve([]),
    saveShaderPreset: () => Promise.resolve(),
    renameShaderPreset: () => Promise.resolve(),
    deleteShaderPreset: () => Promise.resolve(),
    shaderStills: () => Promise.resolve([]),
    showPresets: () => Promise.resolve(true),
    saveShowPresets: () => Promise.resolve(),
    machineLoad: () =>
      Promise.resolve({ cpuPercent: 0, ramBytes: 0, ramFree: 1 }),
    readLink: () => Promise.resolve(null),
    remoteStatus: () => Promise.resolve(REMOTE_OFF),
    setRemote: () => Promise.resolve(REMOTE_OFF),
    disconnectRemotes: () => Promise.resolve(REMOTE_OFF),
    onRemoteChanged: () => () => undefined,
    onRemotePress: () => () => undefined,
    showRemote: () => undefined,
    oscStatus: () => Promise.resolve(OSC_OFF),
    setOsc: () => Promise.resolve(OSC_OFF),
    onOscChanged: () => () => undefined,
    onOscMessage: () => () => undefined,
  };
  return { api, calls, saved, menus, answers, theme, start, backups, menu };
}

const opened = (name = 'My Show', project = newProject()): OpenResult => ({
  kind: 'opened',
  name,
  project,
});

function setup(themeState?: ThemeState, startState?: Partial<StartState>) {
  const fake = fakeApi(themeState, startState);
  const controller = createAppController(fake.api, window);
  const client = fakeClient();
  render(
    <App
      controller={controller}
      client={client.client}
      capture={fakeCapturer().capture}
      devices={fakeDevices().devices}
      theme={createThemeStore(fake.api, document.documentElement)}
      start={createStartStore(fake.api)}
      columns={createColumnsStore(fake.api)}
      tooltips={createTooltipsStore(fake.api)}
      quality={createRenderQualityStore(fake.api)}
      onOpenSettings={(listener) => fake.api.onOpenSettings(listener)}
      onOpenKeys={(listener) => fake.api.onOpenKeys(listener)}
    />,
  );
  const run = (command: FileCommand) =>
    act(async () => {
      await controller.run(command);
    });
  const click = (name: string) =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name }));
      await Promise.resolve();
    });
  const status = () => screen.getByRole('group', { name: 'Save status' });
  const settle = () =>
    act(async () => {
      for (let step = 0; step < 10; step++) await Promise.resolve();
    });
  const pause = async () => {
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, SAVE_PAUSE.quietMs);
        }),
    );
    await settle();
  };
  const createInForm = async () => {
    await settle();
    await click('Create');
    await settle();
  };
  const create = async () => {
    await run('new');
    await createInForm();
  };
  return {
    ...fake,
    controller,
    run,
    click,
    status,
    settle,
    pause,
    client,
    create,
    createInForm,
  };
}

describe('the start screen', () => {
  it('offers New project and Open…, with the photosensitivity notice', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Projoloop' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'New project' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Open…' })).toBeVisible();
    expect(
      screen.getByRole('complementary', { name: 'Photosensitivity' }),
    ).toHaveTextContent(/can trigger seizures in photosensitive people/);
  });

  it('asks for a theme at first startup, and nothing behind the popup takes focus until it is chosen', async () => {
    const { settle, theme } = setup({ choice: null, system: 'standard' });
    await settle();
    const start = screen.getByRole('button', { name: 'New project' });
    expect(
      screen.getByRole('dialog', { name: 'Choose a theme' }),
    ).toBeVisible();
    expect(start.closest('.app')).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(start.closest('.app')).not.toHaveAttribute('inert');
    expect(theme.chosen).toEqual(['standard']);
  });

  it('asks nothing once a theme is chosen', async () => {
    const { settle } = setup();
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'New project' }).closest('.app'),
    ).not.toHaveAttribute('inert');
  });

  it('opens the new project in the Scene view, Saved, on its layer’s source with the focus on Change source…', async () => {
    const { click, answers, status, createInForm } = setup();
    answers.newProject.push(opened());
    await click('New project');
    await createInForm();
    expect(screen.getByRole('heading', { name: 'My Show' })).toBeVisible();
    expect(status()).toHaveTextContent('Saved');
    expect(screen.getByRole('tab', { name: 'Source' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('button', { name: 'Change source…' }),
    ).toHaveFocus();
  });

  it('opens a saved project on its layer, with the focus left alone', async () => {
    const { click, answers } = setup();
    answers.openProject.push(opened());
    await click('Open…');
    expect(field('Opacity (%)')).toHaveValue('100');
    expect(screen.queryByRole('button', { name: 'Change source…' })).toBeNull();
    openTab('Source');
    expect(
      screen.getByRole('button', { name: 'Change source…' }),
    ).not.toHaveFocus();
  });

  it('keeps the scene mounted when the controllers start: one preview canvas, typed text kept', async () => {
    const { click, answers, settle, client, createInForm } = setup();
    answers.newProject.push(opened());
    await click('New project');
    await createInForm();
    openTab('Layer');
    const angle = screen.getByRole('textbox', { name: 'Opacity (%)' });
    fireEvent.change(angle, { target: { value: '45' } });
    await settle();
    expect(
      client.calls.targets.filter((target) => target.kind === 'preview'),
    ).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Opacity (%)' })).toBe(angle);
    expect(angle).toHaveValue('45');
    expect(screen.getByRole('button', { name: 'Settings' })).toBeVisible();
  });

  it('stays on the start screen when the dialog is canceled', async () => {
    const { click } = setup();
    await click('Open…');
    expect(screen.getByRole('button', { name: 'New project' })).toBeVisible();
  });

  it('explains why a project did not open, until dismissed', async () => {
    const { click, answers } = setup();
    answers.openProject.push({
      kind: 'failed',
      name: 'Old Show',
      reasons: ['project.json is damaged: it is not valid JSON.'],
    });
    await click('Open…');
    const alert = screen.getByRole('alert');
    expect(
      within(alert).getByRole('heading', { name: 'Could not open Old Show' }),
    ).toBeVisible();
    expect(alert).toHaveTextContent(
      'project.json is damaged: it is not valid JSON.',
    );
    await click('Dismiss');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('an open project', () => {
  async function opening() {
    const kit = setup();
    kit.answers.openProject.push(opened());
    await kit.run('open');
    return kit;
  }

  it('gives the opened project this computer’s shader limit', async () => {
    const fake = fakeApi();
    const controller = createAppController(fake.api, window, {
      shadersPerScene: () => 1,
    });
    fake.answers.openProject.push(opened());
    await controller.run('open');
    const store = controller.getState().project!.store;
    const ids = sequentialIds(500);
    const addShader = () =>
      store.commit(
        addLayer(
          store.getState().project.scenes[0]!.id,
          ids() as LayerId,
          newGeneratedSource(SHADER_DEFINITION_ID, ids() as SourceId),
        ),
      ).ok;
    expect([addShader(), addShader()]).toEqual([true, false]);
  });

  it('heads the screen with the views first, and the name with its save state just before the gear', async () => {
    await opening();
    const bar = document.querySelector('.project-bar')!;
    const order = [...bar.children].map((part) =>
      part.className
        .split(' ')
        .find((name) => !['tray', 'joined'].includes(name))!,
    );
    expect(order[0]).toBe('workspace-bar');
    expect(order[1]).toBe('project-bar-gap');
    expect(order.at(-2)).toBe('project-name');
    expect(order.at(-1)).toContain('btn');
    expect(bar.lastElementChild).toHaveAccessibleName('Settings');
    expect(order.indexOf('beat-bar')).toBeLessThan(
      order.indexOf('project-name'),
    );
  });

  it('saves a committed edit once edits pause, showing Saving… then Saved', async () => {
    const { status, saved, settle, pause } = await opening();
    const announcer = () =>
      status().querySelector('[role="alert"], [role="status"], [aria-live]');
    enter(field('Opacity (%)'), '90');
    expect(status()).toHaveTextContent('Saving…');
    expect(announcer()).toBeNull();
    await settle();
    expect(status()).toHaveTextContent('Saving…');
    await pause();
    expect(status()).toHaveTextContent('Saved');
    expect(announcer()).toBeNull();
    expect(saved.at(-1)?.scenes[0]?.layers[0]?.opacity).toBe(0.9);
  });

  it('shows Save failed with the reason, and Retry save saves again', async () => {
    const { status, answers, pause, settle, click, calls } = await opening();
    answers.save.push({ ok: false, reason: 'The disk is full.' });
    enter(field('Opacity (%)'), '90');
    await pause();
    expect(within(status()).getByRole('alert')).toHaveTextContent(
      'Save failed. The disk is full.',
    );
    await click('Retry save');
    await settle();
    expect(status()).toHaveTextContent('Saved');
    expect(calls.filter((call) => call === 'save')).toHaveLength(2);
  });

  it('Save from the menu writes a failed state again', async () => {
    const { status, answers, pause, run } = await opening();
    answers.save.push({ ok: false, reason: 'Denied.' });
    enter(field('Opacity (%)'), '90');
    await pause();
    await run('save');
    expect(status()).toHaveTextContent('Saved');
  });

  it('Close project returns to the start screen and clears the menu history', async () => {
    const { run, calls, menus } = await opening();
    enter(field('Opacity (%)'), '90');
    await run('close');
    expect(screen.getByRole('button', { name: 'New project' })).toBeVisible();
    expect(calls.at(-1)).toBe('close');
    expect(menus.at(-1)).toEqual({ undo: null, redo: null });
  });

  it('finishes what the project must finish, a recording, before main closes it', async () => {
    const { calls, controller, settle } = await opening();
    let finish: () => void = () => undefined;
    controller.getState().project?.leaving.add(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    let closing: Promise<void> = Promise.resolve();
    await act(async () => {
      closing = controller.run('close');
      await Promise.resolve();
    });
    await settle();
    expect(calls).not.toContain('close');
    finish();
    await act(() => closing);
    expect(calls.at(-1)).toBe('close');
  });

  it('asks before closing after a failed save, and Cancel keeps it open', async () => {
    const { run, answers, calls, settle } = await opening();
    answers.save.push(
      { ok: false, reason: 'Denied.' },
      { ok: false, reason: 'Denied.' },
    );
    answers.confirm.push('cancel');
    enter(field('Opacity (%)'), '90');
    await settle();
    await run('quit');
    expect(calls).toContain('confirm: Denied.');
    expect(calls).not.toContain('close');
    expect(screen.getByRole('heading', { name: 'My Show' })).toBeVisible();
  });

  it('Close without saving closes after a failed save', async () => {
    const { run, answers, calls, settle } = await opening();
    answers.save.push(
      { ok: false, reason: 'Denied.' },
      { ok: false, reason: 'Denied.' },
    );
    answers.confirm.push('discard');
    enter(field('Opacity (%)'), '90');
    await settle();
    await run('quit');
    expect(calls.at(-1)).toBe('close');
  });

  it('opening another project replaces this one with its own history', async () => {
    const { run, answers, menus } = await opening();
    enter(field('Opacity (%)'), '90');
    answers.openProject.push(opened('Other Show'));
    await run('open');
    expect(screen.getByRole('heading', { name: 'Other Show' })).toBeVisible();
    expect(field('Opacity (%)')).toHaveValue('100');
    expect(menus.at(-1)).toEqual({ undo: null, redo: null });
  });

  it('keeps the project when another fails to open, and says why', async () => {
    const { run, answers } = await opening();
    answers.openProject.push({
      kind: 'failed',
      name: 'Broken',
      reasons: ['Nope.'],
    });
    await run('open');
    expect(screen.getByRole('heading', { name: 'My Show' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Nope.');
  });

  it('runs File commands one after another', async () => {
    const { controller, answers, calls, createInForm } = await opening();
    answers.newProject.push(opened('Second'));
    await act(async () => {
      await Promise.all([controller.run('close'), controller.run('new')]);
    });
    expect(calls.at(-1)).toBe('close');
    expect(screen.getByRole('button', { name: 'Open…' })).toBeVisible();
    await createInForm();
    expect(calls.at(-1)).toBe('new D:\\Shows\\My project');
    expect(screen.getByRole('heading', { name: 'Second' })).toBeVisible();
  });

  it('File > New project opens the form over the project; Cancel keeps the project', async () => {
    const { run, settle, calls, click } = await opening();
    await run('new');
    await settle();
    expect(screen.getByRole('dialog', { name: 'New project' })).toBeVisible();
    await click('Cancel');
    expect(screen.queryByRole('dialog', { name: 'New project' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'My Show' })).toBeVisible();
    expect(calls.filter((call) => call.startsWith('new'))).toEqual([]);
  });

  it('File > New project after a failed save asks first, and Cancel opens no form', async () => {
    const { run, answers, calls, settle } = await opening();
    answers.save.push(
      { ok: false, reason: 'Denied.' },
      { ok: false, reason: 'Denied.' },
    );
    answers.confirm.push('cancel');
    enter(field('Opacity (%)'), '90');
    await settle();
    await run('new');
    await settle();
    expect(calls).toContain('confirm: Denied.');
    expect(screen.queryByRole('dialog', { name: 'New project' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'My Show' })).toBeVisible();
  });

  it('shows the view the View menu asks for, and stops listening once the project closes', async () => {
    const { menu, run, settle } = await opening();
    const pressed = () =>
      within(screen.getByRole('navigation', { name: 'Workspaces' }))
        .getAllByRole('button')
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map((button) => button.textContent);
    const show = (workspace: Workspace) => {
      act(() => {
        for (const listener of menu.show) listener(workspace);
      });
    };
    expect(pressed()).toEqual(['Prepare']);
    show('map');
    expect(pressed()).toEqual(['Map']);
    show('run');
    expect(pressed()).toEqual(['Run']);
    show('prepare');
    expect(pressed()).toEqual(['Prepare']);
    await run('close');
    await settle();
    expect(menu.show.size).toBe(0);
  });

  it('keeps text typed in Prepare while Map shows, in the same field', async () => {
    const { click } = await opening();
    const opacity = screen.getByRole('textbox', { name: 'Opacity (%)' });
    fireEvent.change(opacity, { target: { value: '45' } });
    await click('Map');
    await click('Prepare');
    expect(screen.getByRole('textbox', { name: 'Opacity (%)' })).toBe(opacity);
    expect(opacity).toHaveValue('45');
  });

  it('closes every projection window when the project closes', async () => {
    const kit = setup();
    kit.api.displays = () => Promise.resolve([laptop, projector]);
    const child = {
      document: document.implementation.createHTMLDocument(''),
      devicePixelRatio: 1,
      closed: false,
      requestAnimationFrame: () => 0,
      cancelAnimationFrame: () => undefined,
      addEventListener: () => undefined,
      close() {
        child.closed = true;
      },
      ResizeObserver: QuietResizeObserver,
    };
    const open = vi
      .spyOn(window, 'open')
      .mockImplementation(() => child as unknown as Window);
    onTestFinished(() => {
      open.mockRestore();
    });
    kit.answers.openProject.push(opened());
    await kit.run('open');
    await kit.settle();
    await kit.click('Show on display…');
    await kit.click('Show');
    await kit.settle();
    expect(open).toHaveBeenCalledTimes(1);
    expect(child.closed).toBe(false);
    await kit.run('close');
    expect(child.closed).toBe(true);
  });

  it('stills every reaction when the project closes', async () => {
    const { run, client } = await opening();
    const sent = client.calls.offsets.length;
    await run('close');
    expect(client.calls.offsets.slice(sent)).toEqual([{}]);
  });

  it('a project main could not create is explained, and the form is gone', async () => {
    const { create, answers } = setup();
    answers.newProject.push({
      kind: 'failed',
      name: 'My project',
      reasons: ['My project is already in this location.'],
    });
    await create();
    expect(screen.queryByRole('dialog', { name: 'New project' })).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'My project is already in this location.',
    );
  });
});

describe('the backup line', () => {
  it('says a backup failed, then where backups go instead, and goes once they work', async () => {
    const kit = setup();
    kit.backups.status = { kind: 'failed', reason: 'The disk is full.' };
    kit.answers.openProject.push(opened());
    await kit.run('open');
    await kit.settle();
    expect(kit.status()).toHaveTextContent('Backup failed. The disk is full.');
    expect(kit.status().querySelector('.save-icon')).toHaveClass('failed');
    const listener = kit.backups.tell;
    if (!listener) throw new Error('Nothing listens to the backup status.');
    act(() => {
      listener({
        kind: 'fallback',
        folder: 'D:\\Data\\Backups',
        reason: 'Denied.',
      });
    });
    expect(kit.status()).toHaveTextContent('Backups go to D:\\Data\\Backups');
    expect(kit.status().querySelector('.save-icon')).toHaveClass('warn');
    act(() => {
      listener({ kind: 'ok' });
    });
    expect(kit.status()).not.toHaveTextContent('Backup');
  });

  it('gives way to Save failed', async () => {
    const kit = setup();
    kit.backups.status = { kind: 'failed', reason: 'The disk is full.' };
    kit.answers.openProject.push(opened());
    await kit.run('open');
    kit.answers.save.push({ ok: false, reason: 'Denied.' });
    enter(field('Opacity (%)'), '90');
    await kit.pause();
    expect(kit.status()).toHaveTextContent('Save failed. Denied.');
    expect(kit.status()).not.toHaveTextContent('Backup failed');
  });
});

describe('restoring a backup', () => {
  const MINUTE = 60_000;
  const file = (minutesAgo: number) =>
    new Date(Date.now() - minutesAgo * MINUTE)
      .toISOString()
      .replace(/:/g, '-')
      .replace('.', '-') + '.json';
  const okEntry = (
    minutesAgo: number,
    counts: ChangeCount[] | null = [],
  ): BackupEntry => ({
    state: 'ok',
    id: { place: 'project', file: file(minutesAgo) },
    at: Date.now() - minutesAgo * MINUTE,
    kind: 'timed',
    counts,
    size: { scenes: 1, layers: 1 },
  });
  const damagedEntry = (minutesAgo: number): BackupEntry => ({
    state: 'damaged',
    id: { place: 'project', file: file(minutesAgo) },
    at: Date.now() - minutesAgo * MINUTE,
    kind: 'timed',
  });
  const smoke = (project: Project): Project => {
    const copy = structuredClone(project);
    copy.scenes[0]!.layers[0]!.name = 'Smoke';
    return copy;
  };

  async function openingWith(
    entries: BackupEntry[],
    backupOf: (project: Project) => Project = smoke,
  ) {
    const kit = setup();
    const project = newProject();
    kit.backups.list = entries;
    const first = entries.find((entry) => entry.state === 'ok');
    if (first) {
      kit.backups.reads.set(first.id.file, {
        ok: true,
        project: backupOf(project),
      });
    }
    kit.answers.openProject.push(opened('My Show', project));
    await kit.run('open');
    await kit.run('restore');
    await kit.settle();
    const dialog = () =>
      screen.getByRole('dialog', { name: 'Restore a backup' });
    const layerName = () =>
      kit.controller.getState().project!.store.getState().project.scenes[0]!
        .layers[0]!.name;
    return { ...kit, dialog, layerName };
  }

  it('opens nothing with no project open', async () => {
    const { run, controller } = setup();
    await run('restore');
    expect(controller.getState().restoring).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when there is no backup yet, and Close shuts the dialog', async () => {
    const { dialog } = await openingWith([]);
    expect(dialog()).toHaveTextContent(
      'No backups yet. The first one is taken 5 minutes after an edit.',
    );
    const closers = within(dialog()).getAllByRole('button', { name: 'Close' });
    act(() => {
      fireEvent.click(closers.at(-1)!);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists the backups by day, the newest chosen, a damaged one not choosable, the oldest with its size', async () => {
    const { dialog } = await openingWith([
      okEntry(5, [{ kind: 'layer', way: 'added', count: 1 }]),
      damagedEntry(10),
      okEntry(60 * 24 * 3, null),
    ]);
    expect(dialog()).toHaveTextContent('My Show · 3 backups');
    const today = within(dialog()).getByRole('region', { name: 'Today' });
    const [newest, damaged] = within(today).getAllByRole('button');
    const oldest = within(dialog())
      .getByText('Oldest kept · 1 scene, 1 layer')
      .closest('button');
    expect(newest).toHaveAttribute('aria-pressed', 'true');
    expect(newest).toHaveTextContent('+1 layer');
    expect(damaged).toBeDisabled();
    expect(damaged).toHaveAttribute('aria-pressed', 'false');
    expect(damaged).toHaveTextContent('Damaged: cannot be read');
    expect(within(damaged!).getByText('Damaged: cannot be read')).toHaveClass(
      'problem',
    );
    expect(oldest).toHaveAttribute('aria-pressed', 'false');
    expect(within(oldest!).getByText(/Oldest kept/)).not.toHaveClass('problem');
  });

  it('names what changed since the chosen backup, and Restore takes it back as one edit that Undo gives back', async () => {
    const { dialog, click, calls, controller, menus, settle, layerName } =
      await openingWith([okEntry(5)]);
    const since = within(dialog()).getByRole('region', {
      name: 'Since this backup',
    });
    expect(dialog()).toHaveTextContent(/My Show · 1 backup(?!s)/);
    expect(since).toHaveTextContent('Layer "Layer 1"Scene 1');
    expect(within(since).getByLabelText('Changed since')).toHaveTextContent(
      '~',
    );
    expect(within(dialog()).queryByRole('alert')).toBeNull();
    await click('Restore');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.filter((call) => call === 'before restore')).toHaveLength(1);
    expect(layerName()).toBe('Smoke');
    expect(menus.at(-1)?.undo).toBe('backup.restore');
    act(() => {
      controller.getState().project!.store.undo();
    });
    expect(layerName()).toBe('Layer 1');
  });

  it('keeps Restore off when nothing changed since the backup', async () => {
    const { dialog, click, calls } = await openingWith(
      [okEntry(5)],
      (project) => structuredClone(project),
    );
    expect(dialog()).toHaveTextContent('No change since this backup.');
    expect(
      within(dialog()).getByRole('button', { name: 'Restore' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await click('Restore');
    expect(calls).not.toContain('before restore');
  });

  it('restores nothing when the backup of the project as it is now fails', async () => {
    const { dialog, click, backups, settle, layerName } = await openingWith([
      okEntry(5),
    ]);
    backups.before.push({ ok: false, reason: 'The disk is full.' });
    await click('Restore');
    await settle();
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      'Nothing was restored: the backup of the project as it is now failed. The disk is full.',
    );
    expect(layerName()).toBe('Layer 1');

    await click('Restore');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(layerName()).toBe('Smoke');
  });

  it('restores once when Restore is clicked twice', async () => {
    const { dialog, calls, settle } = await openingWith([okEntry(5)]);
    const restore = within(dialog()).getByRole('button', { name: 'Restore' });
    fireEvent.click(restore);
    fireEvent.click(restore);
    await settle();
    expect(calls.filter((call) => call === 'before restore')).toHaveLength(1);
  });

  it('says so when no backup can be read, with Restore off', async () => {
    const { dialog } = await openingWith([damagedEntry(5)]);
    expect(dialog()).toHaveTextContent('No backup here can be read.');
    expect(
      within(dialog()).getByRole('button', { name: 'Restore' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('says a listed backup that no longer reads is damaged', async () => {
    const { dialog, backups, settle } = await openingWith([
      okEntry(5),
      okEntry(10),
    ]);
    backups.reads.set(backups.list[1]!.id.file, { ok: false });
    const lines = within(
      within(dialog()).getByRole('region', { name: 'Today' }),
    ).getAllByRole('button');
    await act(async () => {
      fireEvent.click(lines[1]!);
      await Promise.resolve();
    });
    await settle();
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      'Damaged: cannot be read',
    );
    expect(dialog()).toHaveTextContent('Reading this backup…');
  });

  it('shows the backup chosen last, whatever read ends first', async () => {
    const kit = setup();
    const project = newProject();
    const [first, second] = [okEntry(5), okEntry(10)];
    kit.backups.list = [first, second];
    let finish: (read: BackupRead) => void = () => undefined;
    kit.backups.reads.set(
      first.id.file,
      new Promise<BackupRead>((resolve) => {
        finish = resolve;
      }),
    );
    kit.backups.reads.set(second.id.file, {
      ok: true,
      project: structuredClone(project),
    });
    kit.answers.openProject.push(opened('My Show', project));
    await kit.run('open');
    await kit.run('restore');
    await kit.settle();
    const dialog = screen.getByRole('dialog', { name: 'Restore a backup' });
    const lines = within(
      within(dialog).getByRole('region', { name: 'Today' }),
    ).getAllByRole('button');
    await act(async () => {
      fireEvent.click(lines[1]!);
      await Promise.resolve();
    });
    await kit.settle();
    await act(async () => {
      finish({ ok: true, project: smoke(project) });
      await Promise.resolve();
    });
    await kit.settle();
    expect(dialog).toHaveTextContent('No change since this backup.');
    expect(lines[1]).toHaveAttribute('aria-pressed', 'true');
  });

  it('says why when the project refuses the restore, and keeps the dialog', async () => {
    const { dialog, click, controller, settle, layerName } = await openingWith([
      okEntry(5),
    ]);
    controller
      .getState()
      .project!.store.setGuard(onAirGuard({ editing: 'locked', liveEdit: [] }));
    await click('Restore');
    await settle();
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(
      'Off Air only: leave On Air to change this.',
    );
    expect(layerName()).toBe('Layer 1');
  });

  it('tells main the project is not On Air, for Restore a backup… and Prepare', async () => {
    const { menu } = await openingWith([]);
    expect(menu.onAir.at(-1)).toBe(false);
  });
});

describe('Settings and the start screen', () => {
  const settings = () => screen.queryByRole('dialog', { name: 'Settings' });
  const shown = () => screen.getByRole('heading', { level: 4 }).textContent;

  it('opens Settings from the start screen on Appearance, and closes it', async () => {
    const { click, settle } = setup();
    await settle();
    await click('Settings…');
    expect(settings()).toBeVisible();
    expect(shown()).toBe('Appearance');
    expect(screen.queryByRole('button', { name: 'Beat clock' })).toBeNull();
    fireEvent.keyDown(settings()!, { key: 'Escape' });
    expect(settings()).toBeNull();
  });

  it('opens Settings from the menu, on the start screen and in a project', async () => {
    const { start, settle, answers, create } = setup();
    await settle();
    act(() => {
      start.menuSettings();
    });
    expect(shown()).toBe('Appearance');
    fireEvent.keyDown(settings()!, { key: 'Escape' });
    answers.newProject.push(opened());
    await create();
    act(() => {
      start.menuSettings();
    });
    await settle();
    expect(shown()).toBe('Controllers');
  });

  it('opens nothing while the theme is asked, nor after it is chosen', async () => {
    const { start, settle } = setup({ choice: null, system: 'standard' });
    await settle();
    act(() => {
      start.menuSettings();
    });
    expect(settings()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the beat readout opens Settings on Beat clock, and the theme changes from there', async () => {
    const { answers, settle, theme, create } = setup();
    answers.newProject.push(opened());
    await create();
    const beat = screen.getByRole('button', { name: /^Beat clock: / });
    expect(beat).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(beat);
    await settle();
    expect(shown()).toBe('Beat clock');
    expect(beat).toHaveAttribute('aria-expanded', 'true');
    const nav = within(
      screen.getByRole('navigation', { name: 'Settings sections' }),
    );
    fireEvent.click(nav.getByRole('button', { name: 'Appearance' }));
    fireEvent.click(screen.getByRole('radio', { name: 'High contrast' }));
    expect(theme.chosen).toEqual(['contrast']);
    fireEvent.keyDown(settings()!, { key: 'Escape' });
    expect(settings()).toBeNull();
    fireEvent.click(beat);
    await settle();
    expect(shown()).toBe('Beat clock');
  });

  it('key T taps the beat while Settings is open', async () => {
    const { answers, settle, create } = setup();
    answers.newProject.push(opened());
    await create();
    fireEvent.click(screen.getByRole('button', { name: /^Beat clock: / }));
    await settle();
    act(() => {
      for (let i = 0; i < 4; i++) {
        vi.spyOn(performance, 'now').mockReturnValue(50_000 + i * 400);
        fireEvent.keyDown(window, { key: 't' });
      }
      vi.restoreAllMocks();
    });
    expect(screen.getByRole('textbox', { name: 'BPM' })).toHaveValue('150');
  });

  it('the gear opens Settings on Controllers, also after another section was shown', async () => {
    const { answers, settle, create } = setup();
    answers.newProject.push(opened());
    await create();
    const gear = screen.getByRole('button', { name: 'Settings' });
    expect(gear).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(gear);
    await settle();
    expect(shown()).toBe('Controllers');
    expect(gear).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const nav = within(
      screen.getByRole('navigation', { name: 'Settings sections' }),
    );
    fireEvent.click(nav.getByRole('button', { name: 'Beat clock' }));
    fireEvent.keyDown(settings()!, { key: 'Escape' });
    fireEvent.click(gear);
    await settle();
    expect(shown()).toBe('Controllers');
  });

  it('opens a recent project from its card', async () => {
    const { settle, click, start, calls } = setup(undefined, {
      recents: [recentCard('Bidule')],
    });
    await settle();
    start.answers.open.push(opened('Bidule'));
    await click('Open project Bidule');
    await settle();
    expect(start.calls).toEqual(['open D:\\Shows\\Bidule']);
    expect(screen.getByRole('heading', { name: 'Bidule' })).toBeVisible();
    expect(calls).not.toContain('open');
  });

  it('says why a recent project did not open, and stays on the start screen', async () => {
    const { settle, click, start } = setup(undefined, {
      recents: [recentCard('Bidule')],
    });
    await settle();
    start.answers.open.push({
      kind: 'failed',
      name: 'Bidule',
      reasons: ['The project file is damaged.'],
    });
    await click('Open project Bidule');
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The project file is damaged.',
    );
    expect(screen.getByRole('button', { name: 'New project' })).toBeVisible();
  });

  it('a recent project deleted since the list showed: after the failed open, its card offers Locate… and Remove', async () => {
    const { settle, click, start, api } = setup(undefined, {
      recents: [recentCard('Bidule')],
    });
    await settle();
    api.startState = () =>
      Promise.resolve({
        ...start.state(),
        recents: [recentCard('Bidule', { missing: true })],
      });
    start.answers.open.push({
      kind: 'failed',
      name: 'Bidule',
      reasons: ['The folder can no longer be found.'],
    });
    await click('Open project Bidule');
    await settle();
    expect(
      screen.getByRole('button', { name: 'Locate Bidule…' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Remove Bidule from the list' }),
    ).toBeVisible();
  });

  it('shows the list again after a project is closed', async () => {
    const { settle, run, answers, start, api, create } = setup();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('No projects yet.');
    answers.newProject.push(opened('Bidule'));
    await create();
    api.startState = () =>
      Promise.resolve({ ...start.state(), recents: [recentCard('Bidule')] });
    await run('close');
    await settle();
    expect(
      screen.getByRole('button', { name: 'Open project Bidule' }),
    ).toBeVisible();
  });
});

describe('the keys sheet', () => {
  const sheet = () =>
    screen.queryByRole('dialog', { name: 'Keys and bindings' });
  const openGroups = () =>
    within(sheet()!)
      .getAllByRole('button', { expanded: true })
      .map((line) => line.textContent.replace(/[▾▸]/g, ''));
  const pressF1 = () => {
    act(() => {
      fireEvent.keyDown(document.activeElement ?? window, { key: 'F1' });
    });
  };

  it('F1 opens it on the start screen, with no bindings button and no On Air note, and Escape closes it', async () => {
    const { settle } = setup();
    await settle();
    pressF1();
    expect(sheet()).toBeVisible();
    expect(openGroups()).toEqual(['Everywhere']);
    expect(screen.queryByRole('button', { name: 'Your bindings…' })).toBeNull();
    expect(within(sheet()!).queryByText('(not On Air)')).toBeNull();
    fireEvent.keyDown(sheet()!, { key: 'Escape' });
    expect(sheet()).toBeNull();
  });

  it('Help > Keys and bindings opens it, and nothing opens while the theme is asked', async () => {
    const asked = setup({ choice: null, system: 'standard' });
    await asked.settle();
    act(() => {
      asked.start.menuKeys();
    });
    pressF1();
    expect(sheet()).toBeNull();
    cleanup();
    const { start, settle } = setup();
    await settle();
    act(() => {
      start.menuKeys();
    });
    expect(sheet()).toBeVisible();
  });

  it('opens on the place that holds the focus, and Your bindings… goes to Settings on Controllers', async () => {
    const { answers, settle, create } = setup();
    answers.newProject.push(opened());
    await create();
    pressF1();
    expect(openGroups()).toEqual(['Inspector', 'Everywhere']);
    fireEvent.click(screen.getByRole('button', { name: 'Your bindings…' }));
    await settle();
    expect(sheet()).toBeNull();
    expect(screen.getByRole('heading', { level: 4 }).textContent).toBe(
      'Controllers',
    );
  });

  it('opens on the shown view’s group when the focus holds no place, as after a view button', async () => {
    const { answers, create } = setup();
    answers.newProject.push(opened());
    await create();
    const views = screen.getByRole('navigation', { name: 'Workspaces' });
    const map = within(views).getByRole('button', { name: 'Map' });
    act(() => {
      fireEvent.click(map);
      map.focus();
    });
    pressF1();
    expect(openGroups()).toEqual(['Map', 'Everywhere']);
  });

  it('F1 with Ctrl held opens nothing', async () => {
    const { settle } = setup();
    await settle();
    act(() => {
      fireEvent.keyDown(window, { key: 'F1', ctrlKey: true });
    });
    expect(sheet()).toBeNull();
  });
});

describe('where frame time goes', () => {
  async function opening() {
    const kit = setup();
    kit.answers.openProject.push(opened());
    await kit.run('open');
    return kit;
  }
  const header = () =>
    document.querySelector<HTMLElement>('.project-bar') ?? document.body;

  it('measures nothing until Cost captures, and goes on in every workspace until Stop', async () => {
    const { click, client } = await opening();
    expect(client.calls.measuring).toBeUndefined();
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    expect(
      within(inspector)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Layer', 'Source', 'Mask', 'Timeline', 'Cost']);
    expect(
      within(inspector).queryByRole('button', { name: 'Cost' }),
    ).toBeNull();
    expect(screen.queryByRole('toolbar', { name: /^Preview of/ })).toBeNull();
    openTab('Cost');
    expect(
      within(inspector).getByRole('tabpanel', { name: 'Cost' }),
    ).toBeVisible();
    await click('5 s');
    expect(client.calls.measuring).toBeDefined();
    expect(within(header()).queryByText(/Capturing/)).toBeNull();
    openTab('Layer');
    expect(client.calls.measuring).toBeDefined();
    await click('Run');
    expect(client.calls.measuring).toBeDefined();
    await click('Prepare');
    openTab('Cost');
    await click('Stop capture');
    expect(client.calls.measuring).toBeUndefined();
  });

  it('stops a capture when the project closes', async () => {
    const { click, client, run } = await opening();
    openTab('Cost');
    await click('5 s');
    expect(client.calls.measuring).toBeDefined();
    await run('close');
    expect(client.calls.measuring).toBeUndefined();
  });

  it('measures for the totals only while Full details show in Run', async () => {
    const { click, client, settle } = await opening();
    await click('Run');
    await settle();
    fireEvent.click(screen.getByRole('tab', { name: /^Health/ }));
    expect(client.calls.measuring).toBeUndefined();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Full details' }));
    screen.getByText('Performance');
    expect(client.calls.measuring).toBeDefined();
    await click('Map');
    expect(client.calls.measuring).toBeUndefined();
    await click('Run');
    expect(client.calls.measuring).toBeDefined();
  });
});

describe('where the project screen goes', () => {
  it('keeps Prepare locked On Air', () => {
    expect(shownWorkspace('prepare', true)).toBe('run');
    expect(shownWorkspace('prepare', false)).toBe('prepare');
    expect(shownWorkspace('map', true)).toBe('map');
  });

  it('follows fix links, except to Prepare On Air', () => {
    expect(placeOf('controllers', true)).toBe('controllers');
    expect(placeOf('map', true)).toBe('map');
    expect(placeOf('prepare', true)).toBeUndefined();
    expect(placeOf('prepare', false)).toBe('prepare');
  });
});

describe('bindingPlaces', () => {
  const world = () => {
    const run = { showBindings: vi.fn() };
    const close = vi.fn();
    const choose = vi.fn();
    return { run, close, choose };
  };

  it('goes to a setting: Prepare, with the dialogs closed', () => {
    const { run, close, choose } = world();
    bindingPlaces(run, close, choose).setting();
    expect(close).toHaveBeenCalledTimes(1);
    expect(run.showBindings).toHaveBeenCalledWith(undefined);
    expect(choose).toHaveBeenCalledWith('prepare');
    bindingPlaces(undefined, close, choose).setting();
    expect(choose).toHaveBeenCalledTimes(2);
  });

  it('goes to a Run action: Run, then the action’s controls', () => {
    const { run, close, choose } = world();
    bindingPlaces(run, close, choose).action({ kind: 'blackout' });
    expect(close).toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledWith('run');
    expect(run.showBindings).toHaveBeenCalledWith({ kind: 'blackout' });
  });

  it('goes nowhere for a Run action before the show is up', () => {
    const { close, choose } = world();
    bindingPlaces(undefined, close, choose).action({ kind: 'blackout' });
    expect(close).not.toHaveBeenCalled();
    expect(choose).not.toHaveBeenCalled();
  });
});

describe('goToBinding', () => {
  const bid = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as BindingId;
  const world = () => {
    const base = createNewProject(sequentialIds());
    const layer = base.scenes[0]!.layers[0]!;
    const bound = (id: BindingId, target: BindingTarget): Binding => ({
      ...newBinding({
        id,
        controller: KEYBOARD,
        control: { type: 'key', code: 'KeyQ' },
        spec: { target, range: { min: 0, max: 1 }, scale: 1 },
      }),
    });
    const project: Project = {
      ...base,
      bindings: [
        bound(bid(1), { kind: 'visibility', layer: layer.id }),
        bound(bid(2), { kind: 'blackout' }),
        bound(bid(3), { kind: 'visibility', layer: bid(999) }),
      ],
    };
    const to = { select: vi.fn(), setting: vi.fn(), action: vi.fn() };
    return { project, layer, to };
  };

  it('selects a setting’s owner, shows Prepare, and gives the binding to open', () => {
    const { project, layer, to } = world();
    expect(goToBinding(project, bid(1), to)).toBe(bid(1));
    expect(to.select).toHaveBeenCalledWith({
      kind: 'layer',
      id: layer.id,
      tab: 'layer',
    });
    expect(to.setting).toHaveBeenCalledTimes(1);
    expect(to.action).not.toHaveBeenCalled();
  });

  it('goes to a Run action, with no binding to open in the inspector', () => {
    const { project, to } = world();
    expect(goToBinding(project, bid(2), to)).toBeUndefined();
    expect(to.action).toHaveBeenCalledWith({ kind: 'blackout' });
    expect(to.select).not.toHaveBeenCalled();
    expect(to.setting).not.toHaveBeenCalled();
  });

  it('selects nothing for a target that is gone, or a binding that is', () => {
    const { project, to } = world();
    expect(goToBinding(project, bid(3), to)).toBe(bid(3));
    expect(goToBinding(project, bid(4), to)).toBe(bid(4));
    expect(to.select).not.toHaveBeenCalled();
    expect(to.setting).toHaveBeenCalledTimes(2);
  });
});

describe('goTo', () => {
  it('opens the controllers dialog, or chooses a workspace', () => {
    const open = vi.fn();
    const choose = vi.fn();
    goTo('controllers', open, choose);
    expect(open).toHaveBeenCalledWith(true);
    expect(choose).not.toHaveBeenCalled();
    goTo('map', open, choose);
    expect(choose).toHaveBeenCalledWith('map');
    goTo(undefined, open, choose);
    expect(open).toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledTimes(1);
  });
});
