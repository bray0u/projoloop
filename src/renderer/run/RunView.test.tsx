import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStageScenes } from '../arrange/stage-scenes';
import type { Project, SourceId } from '../../domain/project';
import { createAutosave } from '../../domain/autosave';
import { addLayer, addMediaLayer } from '../../domain/edits';
import { newCameraSource, newMediaSource } from '../../domain/sources';
import type { MediaStatuses } from '../media/media-runtime';
import type { ScreenPicks } from '../media/screen-picks';
import { createProjectStore } from '../../domain/project-store';
import { addOutput, addSurface } from '../../domain/map-edits';
import { updatePreset } from '../../domain/preset-edits';
import {
  addScene,
  setLaunchTiming,
  setTransition,
  setTransitionClock,
} from '../../domain/scene-edits';
import {
  addArrangement,
  dropClips,
  setClipLength,
  setClipTransition,
} from '../../domain/arrangement-edits';
import { createGlobalClock } from '../audio/global-clock';
import { fakeProjection, projector } from '../output/test-projection';
import { activityOf } from '../output/projection-runtime';
import { sequentialIds } from '../../domain/test-ids';
import { ControlsProvider } from '../bindings/controls-scope';
import { createControlsRuntime } from '../controls/controls-runtime';
import { fakeDevices } from '../controls/test-devices';
import {
  chooseIn,
  enter,
  fakeClient,
  groupAction,
  pressGroupAction,
  newProject,
  quietPairingApi,
  quietPicturesApi,
  viewMeasuredInA1920Window,
} from '../test-kit';
import { runActions } from './use-run';
import { OnAirStatus } from './OnAir';
import { createRunRuntime } from './run-runtime';
import { RunView } from './RunView';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { createCostRuntime } from '../cost/cost-runtime';
import { createPerfAsk } from '../perf/perf-services';
import { createScenePictures } from '../pictures/scene-pictures';
import { preflightNow, type Place, type ShowServices } from './services';
import { createRecorder } from '../output/record-runtime';
import type { RecordChoice } from '../../domain/bridge';
import { useRemote } from './use-remote';
import { createStore } from 'zustand/vanilla';
import type { RemoteStore } from '../app/remote-store';
import { createKeptStore } from '../app/kept-store';
import { outputReview, verdict } from '../../domain/preflight';
import {
  PAD_RATE_DEFAULT,
  REMOTE_OFF,
  type RemotePress,
  type RemoteSnapshot,
  type RemoteStatus,
} from '../../domain/remote';

class QuietObserver {
  observe() {
    return undefined;
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', QuietObserver);
});

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function setup(
  options: {
    controls?: boolean;
    pictures?: boolean;
    saveFails?: boolean;
    perf?: boolean;
    shown?: boolean;
    recording?: boolean;
  } = {},
) {
  const store = createProjectStore(newProject());
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  store.commit(
    addSurface(
      store.getState().project.projectionArrangement.outputDestinations[0]!.id,
      id(0x92),
    ),
  );
  const client = fakeClient();
  const beat = { now: 0 };
  const ticks: (() => void)[] = [];
  const clock = createGlobalClock({ store });
  const run = createRunRuntime({
    store,
    position: () => beat.now,
    frame: (tick) => {
      ticks.push(tick);
      return () => {
        ticks.splice(ticks.indexOf(tick), 1);
      };
    },
  });
  const projection = fakeProjection(store, client.client, {
    displays: [projector],
    show: run,
  });
  const went: Place[] = [];
  const devices = fakeDevices();
  const controls = options.controls
    ? createControlsRuntime({
        store,
        api: quietPairingApi(),
        devices: devices.devices,
        client: client.client,
      })
    : undefined;
  controls?.onActions(runActions(run));
  const pictures = options.pictures
    ? createScenePictures({
        api: quietPicturesApi(),
        projectId: 'project',
        urls: {
          make: (picture) => `picture:${String(picture.size)}`,
          free: () => undefined,
        },
      })
    : undefined;
  let chosen: (choice: RecordChoice) => void = () => undefined;
  const recorder = options.recording
    ? createRecorder({
        port: { start: () => undefined, stop: () => undefined },
        api: {
          chooseRecordFile: () =>
            new Promise((resolve) => {
              chosen = resolve;
            }),
          writeRecord: () => Promise.resolve({ ok: true }),
          finishRecord: () => Promise.resolve({ ok: true }),
        },
        projection: projection.runtime,
        names: () => ({ project: 'Show', output: 'Output 1' }),
        now: () => 0,
        date: () => new Date(0),
      })
    : undefined;
  const services: ShowServices = {
    ...(recorder && { recorder }),
    store,
    pictures,
    run,
    projection: projection.runtime,
    clock,
    autosave: createAutosave(
      store,
      () =>
        Promise.resolve(
          options.saveFails ? { ok: false, reason: 'disk' } : { ok: true },
        ),
      (run) => {
        let live = true;
        queueMicrotask(() => {
          if (live) run();
        });
        return () => {
          live = false;
        };
      },
    ),
    client: client.client,
    media: undefined,
    controls,
    go: (place) => went.push(place),
    stageScenes: createStageScenes(),
    ...(options.perf && {
      cost: createCostRuntime({
        client: { measure: () => undefined },
        every: () => () => undefined,
        frames: () => () => undefined,
      }),
      perfAsk: createPerfAsk(),
    }),
  };
  const scope = controls && {
    runtime: controls,
    store,
    newId: sequentialIds(3000),
    shownBinding: undefined,
    showBinding: () => undefined,
  };
  render(
    <ControlsProvider value={scope}>
      <OnAirStatus services={services} />
      <RunView services={services} shown={options.shown ?? true} />
    </ControlsProvider>,
  );
  await settle();
  const output = store.getState().project.projectionArrangement
    .outputDestinations[0]!.id as string;
  const project = async () => {
    await projection.runtime.assign(output, projector);
    projection.runtime.activate(output);
    await settle();
  };
  const at = (now: number) => {
    beat.now = now;
    vi.spyOn(clock, 'position').mockReturnValue(now);
    act(() => {
      for (const tick of [...ticks]) tick();
    });
  };
  const button = (name: string | RegExp) =>
    screen.getByRole('button', { name });
  const surface1 = store.getState().project.projectionArrangement
    .mappingSurfaces[0]!.id as string;
  const one = store.getState().project.scenes[0]!.id as string;
  const pick = (surface: string, scene: string) => {
    const { projectionArrangement, scenes } = store.getState().project;
    act(() => {
      run.show([
        {
          surface: projectionArrangement.mappingSurfaces.find(
            (entry) => entry.name === surface,
          )!.id,
          scene: scenes.find((entry) => entry.name === scene)?.id ?? null,
        },
      ]);
    });
  };
  const shown = () => [...run.getState().picks.values()];
  const key = (code: string, down = true) => {
    act(() => {
      devices.key(code, down);
    });
  };
  return {
    services,
    recorder,
    chooseFile: (choice: RecordChoice) => {
      chosen(choice);
    },
    store,
    run,
    clock,
    client,
    projection,
    went,
    pictures,
    output,
    project,
    at,
    button,
    key,
    pick,
    shown,
    surface1,
    surface2: id(0x92) as string,
    one,
  };
}

const openTab = (name: string | RegExp) => {
  const tab = screen.getByRole('tab', { name });
  if (tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
};
const lock = () => screen.getByRole('button', { name: /^Editing: / });
const viewPart = (name: string) =>
  within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
    name,
  });
const unlockTo = (view: 'Arrangement' | 'Preset') => {
  fireEvent.click(viewPart(view));
  fireEvent.click(viewPart('Unlock?'));
};
const bindButton = (actions: string, name: string) =>
  within(screen.getByRole('group', { name: actions })).getByRole('button', {
    name: new RegExp(`^(Bind a control to|Controls for) ${name}$`),
  });
const bindKey = (
  key: (code: string, down?: boolean) => void,
  code: string,
  target: string,
  open: () => void,
) => {
  open();
  const dialog = screen.getByRole('dialog', { name: `Controls for ${target}` });
  const start = within(dialog).queryByRole('button', {
    name: `Bind: Controls for ${target}`,
  });
  if (start) fireEvent.click(start);
  key(code);
  key(code, false);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
};
const presets = () => {
  openTab('Show');
  return screen.getByRole('region', { name: 'Show presets' });
};
const pad = (name: string) =>
  within(presets()).getByRole('button', {
    name: new RegExp(`^Recall show preset ${name} · `),
  });
const presetMode = () => {
  fireEvent.click(
    within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
      name: 'Preset',
    }),
  );
};
const nameBox = () => screen.getByRole('textbox', { name: 'Preset name' });
const pressAddPreset = () => {
  presetMode();
  fireEvent.click(
    screen.queryByRole('button', { name: '+ Preset' }) ??
      screen.getByRole('button', { name: 'Add preset' }),
  );
};
const addPreset = () => {
  pressAddPreset();
  fireEvent.keyDown(nameBox(), { key: 'Escape' });
};
const act_ = (preset: string, action: string) => {
  presetMode();
  fireEvent.click(screen.getByRole('tab', { name: preset }));
  pressGroupAction(document.body, `Actions for ${preset}`, action);
};

describe('Run', () => {
  it('says a scene change once it shows; Off clears a surface', async () => {
    const { store, at, pick, shown, one } = await setup();
    act(() => {
      store.commit(setLaunchTiming('immediate'));
    });
    pick('Surface 2', 'Scene 1');
    expect(shown()).toEqual([one, one]);
    expect(
      screen.getByText('Showing Scene 1 on Surface 2.'),
    ).toBeInTheDocument();
    pick('Surface 1', 'Off');
    at(0);
    expect(shown()).toEqual([null, one]);
  });
});

async function withPreset(options: { controls?: boolean } = {}) {
  const view = await setup(options);
  addPreset();
  const presets = () => view.store.getState().project.showPresets;
  return { ...view, presets };
}

describe('show presets in Run', () => {
  it('draws Auto first, then the pads, as the parts of one slab; no pad adds a preset', async () => {
    const { button } = await withPreset();
    const list = pad('Preset 1').closest('ul');
    expect(list).toHaveClass('slab');
    expect(pad('Preset 1')).toHaveClass('slab-part');
    expect(list?.firstElementChild).toContainElement(button('Auto'));
    expect([...(list?.children ?? [])].map((cell) => cell.className)).toEqual([
      'preset-pad-cell edge-t edge-b edge-l',
      'preset-pad-cell edge-t edge-r edge-b',
    ]);
    expect(list?.style.getPropertyValue('--last-span')).toBe('1');
    expect(within(presets()).queryByText('+ Preset')).toBeNull();
  });

  it('keeps an idle pad’s note line, empty, so a pad keeps its size in every state', async () => {
    await withPreset();
    const note = pad('Preset 1').querySelector('.tile-note');
    expect(note).toBeInTheDocument();
    expect(note).toBeEmptyDOMElement();
  });

  it('creates a preset Off Air at once, of the show as it is, then recalls it', async () => {
    const { store, run, at, shown, surface1, one } = await setup();
    expect(presets().querySelector('.hint')).toBeNull();
    addPreset();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      store.getState().project.showPresets[0]!.surfaces.map((s) => s.scene),
    ).toEqual([one, null]);
    expect(store.getState().project.showPresets.map((p) => p.name)).toEqual([
      'Preset 1',
    ]);
    expect(pad('Preset 1')).toHaveAccessibleName(
      'Recall show preset Preset 1 · Output 1 · Next bar',
    );
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'false');
    expect(presets().querySelector('.hint')).toBeNull();
    act(() => {
      run.show([{ surface: surface1, scene: id(0xa0) }], 'immediate');
    });
    at(1);
    fireEvent.click(pad('Preset 1'));
    expect(run.getState().pending).toHaveLength(1);
    expect(pad('Preset 1')).toHaveClass('waiting');
    expect(pad('Preset 1')).toHaveAccessibleName(
      'Recall show preset Preset 1 · Output 1 · Next bar, waiting',
    );
    expect(pad('Preset 1')).toHaveTextContent('Preset 1Next bar · in 3 beats');
    at(4);
    expect(shown()).toEqual([one, null]);
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true');
    expect(pad('Preset 1')).not.toHaveClass('waiting');
    expect(pad('Preset 1')).toHaveTextContent(/^Preset 1$/);
  });

  it('cancels a waiting recall with a second click on its pad', async () => {
    const { run, at, shown, surface1 } = await withPreset();
    act(() => {
      run.show([{ surface: surface1, scene: id(0xa0) }], 'immediate');
    });
    at(1);
    fireEvent.click(pad('Preset 1'));
    fireEvent.click(pad('Preset 1'));
    expect(run.getState().pending).toEqual([]);
    expect(pad('Preset 1')).not.toHaveClass('waiting');
    at(4);
    expect(shown()).toEqual([id(0xa0), null]);
  });

  it('stops showing a pad as current once a surface is changed by hand', async () => {
    const { store, run, pick } = await withPreset();
    act(() => {
      store.commit(setLaunchTiming('immediate'));
    });
    fireEvent.click(pad('Preset 1'));
    expect(run.getState().pending).toEqual([]);
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true');
    pick('Surface 1', 'Scene 2');
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('lets no preset be authored On Air with Editing Locked', async () => {
    const { store, run } = await setup();
    act(() => {
      run.setOnAir(true);
    });
    expect(presets().querySelector('.hint')).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Preset' })).toBeNull();
    expect(store.getState().undoStack).toHaveLength(2);
  });
});

describe('On Air in Run', () => {
  it('blocks arming while a needed output has no display, naming it; Open Map closes the window', async () => {
    const { run, button, went } = await setup();
    fireEvent.click(button(/Go On Air$/));
    const dialog = screen.getByRole('dialog', { name: 'Arm On Air' });
    expect(dialog).toHaveTextContent(
      'Critical · Output 1 · No display chosen.',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Arm On Air' }),
    ).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open Map' }));
    expect(went).toEqual(['map']);
    expect(screen.queryByRole('dialog', { name: 'Arm On Air' })).toBeNull();
    expect(run.getState().onAir).toBe(false);
  });

  it('only warns about an output on the app’s own display; Retry save keeps the window', async () => {
    const { store, run, projection, output, button } = await setup({
      saveFails: true,
    });
    await act(async () => {
      await projection.runtime.assign(output, projector);
      projection.displaysChange([{ ...projector, editor: true }]);
      store.commit(setLaunchTiming('beat'));
    });
    await settle();
    fireEvent.click(button(/Go On Air$/));
    const dialog = screen.getByRole('dialog', { name: 'Arm On Air' });
    expect(dialog).toHaveTextContent(
      'Warning · Output 1 · Shares the app’s display: not projecting.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry save' }));
    expect(screen.getByRole('dialog', { name: 'Arm On Air' })).toBe(dialog);
    expect(run.getState().onAir).toBe(false);
  });

  it('arms a healthy show with no question, and shows LIVE', async () => {
    const { run, project, button } = await setup();
    await project();
    fireEvent.click(button(/Go On Air$/));
    const dialog = screen.getByRole('dialog', { name: 'Arm On Air' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Arm On Air' }));
    expect(run.getState().onAir).toBe(true);
    expect(screen.getAllByText('LIVE')[0]).toBeInTheDocument();
    expect(button(/^LIVE.*Leave$/)).toBeInTheDocument();
    fireEvent.click(button(/^LIVE.*Leave$/));
    expect(run.getState().onAir).toBe(false);
  });

  it('asks once for warnings: a test pattern on a projecting output', async () => {
    const { run, project, projection, output, button } = await setup();
    await project();
    act(() => {
      projection.runtime.setPattern(output, 'grid');
    });
    fireEvent.click(button(/Go On Air$/));
    const dialog = screen.getByRole('dialog', { name: 'Arm On Air' });
    expect(dialog).toHaveTextContent('Arming accepts these warnings (1).');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Arm with warnings' }),
    );
    expect(run.getState().onAir).toBe(true);
  });

  it('keeps the cameras on from the preflight’s opening, and lets them go when it closes unarmed', async () => {
    const { run, button } = await setup();
    fireEvent.click(button(/Go On Air$/));
    expect(run.getState().arming).toBe(true);
    const dialog = screen.getByRole('dialog', { name: 'Arm On Air' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(run.getState().arming).toBe(false);
  });

  it('closes the arming question on a press outside or its Close button, without arming', async () => {
    const { run, project, projection, output, button } = await setup();
    await project();
    act(() => {
      projection.runtime.setPattern(output, 'grid');
    });
    const question = () => screen.queryByRole('dialog', { name: 'Arm On Air' });
    fireEvent.click(button(/Go On Air$/));
    fireEvent.mouseDown(question()!.parentElement!);
    expect(question()).toBeNull();
    fireEvent.click(button(/Go On Air$/));
    fireEvent.click(within(question()!).getByRole('button', { name: 'Close' }));
    expect(question()).toBeNull();
    expect(run.getState().onAir).toBe(false);
  });

  it('Blackout blacks the projection until output is reviewed and restored', async () => {
    const { run, project, client, button } = await setup();
    await project();
    fireEvent.click(button('Blackout'));
    expect(client.calls.outputs.at(-1)?.[0]?.blackout).toBe(true);
    fireEvent.click(button('Restore output…'));
    const dialog = screen.getByRole('dialog', { name: 'Review output' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(dialog).toHaveTextContent('Healthy · Output 1 · Projecting.');
    expect(dialog).not.toHaveTextContent('Critical problems block On Air.');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Keep Blackout' }),
    );
    expect(run.getState().blackout).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Review output' })).toBeNull();
    fireEvent.click(button('Restore output…'));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Review output' })).getByRole(
        'button',
        { name: 'Restore output' },
      ),
    );
    expect(run.getState().blackout).toBe(false);
    expect(client.calls.outputs.at(-1)?.[0]?.blackout).toBe(false);
  });

  it('gives the focus back to Restore output… on Keep Blackout, and to nothing on Restore: Blackout is not one key away', async () => {
    const { project, button } = await setup();
    await project();
    fireEvent.click(button('Blackout'));
    const review = button('Restore output…');
    const press = (name: string) => {
      review.focus();
      fireEvent.click(review);
      const choice = within(
        screen.getByRole('dialog', { name: 'Review output' }),
      ).getByRole('button', { name });
      choice.focus();
      fireEvent.click(choice);
    };
    press('Keep Blackout');
    expect(review).toHaveFocus();
    press('Restore output');
    expect(button('Blackout')).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('keeps Blackout on while a needed output has no display: the review offers no Restore', async () => {
    const { run, button } = await setup();
    fireEvent.click(button('Blackout'));
    fireEvent.click(button('Restore output…'));
    const dialog = screen.getByRole('dialog', { name: 'Review output' });
    expect(dialog).toHaveTextContent('Critical problems block On Air.');
    expect(
      within(dialog).queryByRole('button', { name: /^Restore/ }),
    ).toBeNull();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Keep Blackout' }),
    );
    expect(run.getState().blackout).toBe(true);
  });

  it('says On Air once, in Run’s announcer: the On Air control only shows it', async () => {
    const { run, project } = await setup();
    await project();
    act(() => {
      run.setOnAir(true);
    });
    const control = screen.getByRole('group', { name: 'On Air status' });
    const live = '[aria-live], [role="status"], [role="alert"]';
    expect(control.matches(live)).toBe(false);
    expect(control.querySelector(live)).toBeNull();
    const said = [
      ...document.querySelectorAll('[aria-live], [role="status"]'),
    ].filter((region) => region.textContent === 'On Air.');
    expect(said).toHaveLength(1);
  });

  it('asks once for warnings before restoring: a test pattern on a projecting output', async () => {
    const { run, project, projection, output, button } = await setup();
    await project();
    act(() => {
      projection.runtime.setPattern(output, 'grid');
    });
    fireEvent.click(button('Blackout'));
    fireEvent.click(button('Restore output…'));
    const dialog = screen.getByRole('dialog', { name: 'Review output' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Restore with warnings' }),
    );
    expect(run.getState().blackout).toBe(false);
  });

  it('a phone’s release follows the same review: held until the output projects', async () => {
    const { services, run, project } = await setup();
    const shown: RemoteSnapshot[] = [];
    let phone: ((press: RemotePress) => void) | undefined;
    const status = createStore<RemoteStatus>(() => ({
      ...REMOTE_OFF,
      on: true,
    }));
    const remote: RemoteStore = {
      getState: status.getState,
      getInitialState: status.getInitialState,
      subscribe: status.subscribe,
      set: () => undefined,
      disconnectAll: () => undefined,
      padRate: createKeptStore(PAD_RATE_DEFAULT),
      link: {
        onRemotePress: (listener) => {
          phone = listener;
          return () => undefined;
        },
        showRemote: (snapshot) => shown.push(snapshot),
      },
    };
    function Phone({ up }: { up: boolean }) {
      useRemote(remote, 'Sample', up ? services : undefined);
      return null;
    }
    const { rerender } = render(<Phone up={false} />);
    expect(phone).toBeUndefined();
    expect(shown).toEqual([]);
    rerender(<Phone up />);
    expect(verdict(outputReview(preflightNow(services)))).toBe('critical');
    expect(
      preflightNow(services).map((result) => result.condition),
    ).not.toContain('preflight.save');
    act(() => {
      phone?.({ kind: 'blackout' });
    });
    expect(shown.at(-1)).toMatchObject({ blackout: true, held: true });
    act(() => {
      phone?.({ kind: 'release' });
    });
    expect(run.getState().blackout).toBe(true);
    await project();
    expect(verdict(outputReview(preflightNow(services)))).toBe('healthy');
    act(() => {
      phone?.({ kind: 'release' });
    });
    expect(run.getState().blackout).toBe(false);
  });

  it('warns in Show health while an output records, not while its file is chosen', async () => {
    const kit = await setup({ recording: true });
    await kit.project();
    const conditions = () =>
      preflightNow(kit.services).map((result) => result.condition);
    const started = kit.recorder?.start(kit.output);
    expect(kit.recorder?.getState().active?.phase).toBe('choosing');
    expect(conditions()).not.toContain('preflight.recording');
    kit.chooseFile({ kind: 'chosen', id: 'r' });
    await act(() => started);
    expect(conditions()).toContain('preflight.recording');
  });

  it('keeps one phone link while the services come as a new object at each render', async () => {
    const { services } = await setup();
    const status = createStore<RemoteStatus>(() => ({
      ...REMOTE_OFF,
      on: true,
    }));
    let links = 0;
    const remote: RemoteStore = {
      getState: status.getState,
      getInitialState: status.getInitialState,
      subscribe: status.subscribe,
      set: () => undefined,
      disconnectAll: () => undefined,
      padRate: createKeptStore(PAD_RATE_DEFAULT),
      link: {
        onRemotePress: () => {
          links += 1;
          return () => undefined;
        },
        showRemote: () => undefined,
      },
    };
    function Phone({ round }: { round: number }) {
      useRemote(remote, 'Sample', { ...services, go: () => round });
      return null;
    }
    const { rerender } = render(<Phone round={0} />);
    rerender(<Phone round={1} />);
    rerender(<Phone round={2} />);
    expect(links).toBe(1);
  });

  it('reviews only the outputs before restoring, not a picture still loading', async () => {
    const { store, project, button, one } = await setup();
    await project();
    const media = [
      {
        id: id(0xb1),
        name: 'a.png',
        kind: 'image' as const,
        byteSize: 1,
        location: { type: 'linked' as const, relativePath: 'a.png' },
      },
    ];
    act(() => {
      store.commit(
        addMediaLayer(
          one as never,
          id(0xb2),
          newMediaSource('image', id(0xb3), media)!,
          media,
        ),
      );
    });
    fireEvent.click(button('Blackout'));
    fireEvent.click(button('Restore output…'));
    const dialog = screen.getByRole('dialog', { name: 'Review output' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(
      within(dialog).getByRole('button', { name: 'Restore output' }),
    ).toBeInTheDocument();
  });

  it('unlocks On Air with two clicks on a view, and no window', async () => {
    const { run, project, button } = await setup();
    await project();
    act(() => {
      run.setOnAir(true);
    });
    fireEvent.click(viewPart('Preset'));
    expect(run.getState().editing).toBe('locked');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(viewPart('Unlock?'));
    expect(run.getState().editing).toBe('enabled');
    expect(viewPart('Preset')).toHaveAttribute('aria-pressed', 'true');
    expect(button('+ Preset')).toBeInTheDocument();
  });

  it('stays locked when the first click is left alone', async () => {
    const { run } = await setup();
    act(() => {
      run.setOnAir(true);
    });
    fireEvent.click(viewPart('Preset'));
    fireEvent.blur(viewPart('Unlock?'));
    expect(viewPart('Preset')).toHaveTextContent('Preset');
    expect(run.getState().editing).toBe('locked');
  });
});

describe('binding a control in Run', () => {
  const blackout = () => screen.getByRole('button', { name: /^Blackout/ });
  const menuOn = () => fireEvent.contextMenu(blackout());

  it('binds a key to Blackout from a right-click on it, without blacking out', async () => {
    const { store, run, key } = await setup({ controls: true });
    expect(blackout()).toHaveAttribute('data-tip', 'Right-click: its controls');
    expect(blackout().querySelector('.glyph')).toBeNull();
    bindKey(key, 'KeyK', 'Blackout', () => {
      menuOn();
      expect(run.getState().blackout).toBe(false);
    });
    expect(store.getState().project.bindings).toHaveLength(1);
    expect(blackout().querySelectorAll('.glyph')).toHaveLength(1);
    key('KeyK');
    expect(run.getState().blackout).toBe(true);
  });

  it('listens at once with no control yet; Escape ends listening, and the dialog with it', async () => {
    const { key, store } = await setup({ controls: true });
    menuOn();
    const dialog = screen.getByRole('dialog', {
      name: 'Controls for Blackout',
    });
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      /^Operate one control/,
    );
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    key('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.getState().project.bindings).toEqual([]);
  });

  it('with a control bound, the dialog lists it and listens only after Bind', async () => {
    const { key } = await setup({ controls: true });
    bindKey(key, 'KeyK', 'Blackout', menuOn);
    menuOn();
    const dialog = screen.getByRole('dialog', {
      name: 'Controls for Blackout',
    });
    expect(within(dialog).queryByRole('status')).toBeNull();
    const bind = within(dialog).getByRole('button', {
      name: 'Bind: Controls for Blackout',
    });
    fireEvent.click(bind);
    expect(within(dialog).getByRole('status')).toBeVisible();
    key('Escape');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is Off Air only: arming closes the controls, and On Air nothing opens them', async () => {
    const { run } = await setup({ controls: true });
    const auto = () => bindButton('Auto actions', 'Auto');
    expect(auto()).toHaveAttribute('aria-disabled', 'false');
    menuOn();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    act(() => {
      run.setOnAir(true);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(blackout()).not.toHaveAttribute('data-tip');
    menuOn();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(auto()).toHaveAttribute('aria-disabled', 'true');
    expect(auto()).toHaveAccessibleDescription(
      'Leave On Air to bind a control.',
    );
    fireEvent.click(auto());
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(blackout());
    expect(run.getState().blackout).toBe(true);
  });
});

describe('the Show tab’s timing and the Editing lock', () => {
  it('has two tabs, Show and Health; timing on top of Show; the lock in the view switch', async () => {
    await setup();
    expect(
      within(screen.getByRole('tablist', { name: 'Run tabs' }))
        .getAllByRole('tab')
        .map((tab) => tab.getAttribute('data-tip')),
    ).toEqual(['Show', expect.stringMatching(/^Health/)]);
    const panel = screen.getByRole('tabpanel', { name: 'Show' });
    expect(panel.firstElementChild).toContainElement(
      within(panel).getByRole('group', { name: 'Launch timing' }),
    );
    expect(lock().closest('.run-side')).toBeNull();
    expect(
      within(screen.getByRole('group', { name: 'View' }))
        .getAllByRole('button')
        .map((part) => part.getAttribute('aria-label') ?? part.textContent),
    ).toEqual(['Editing: Enabled', 'Arrangement', 'Preset']);
  });

  it('changes the launch timing Off Air only, and says why', async () => {
    const { store, run } = await setup();
    const timing = (name: string) =>
      within(screen.getByRole('group', { name: 'Launch timing' })).getByRole(
        'button',
        { name },
      );
    const chosen = () => store.getState().project.launchTiming;
    expect(timing('Next bar')).toHaveAttribute('aria-pressed', 'true');
    expect(timing('Next beat')).toHaveAttribute('aria-disabled', 'false');
    expect(screen.queryByText(/to change the launch timing/)).toBeNull();
    fireEvent.click(timing('Next beat'));
    expect(chosen()).toBe('beat');
    expect(timing('Next beat')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(timing('Immediate'));
    expect(chosen()).toBe('immediate');

    act(() => {
      run.setOnAir(true);
    });
    expect(timing('Next bar')).toHaveAccessibleDescription(
      'Leave On Air to change the launch timing and the transitions.',
    );
    fireEvent.click(timing('Next bar'));
    expect(chosen()).toBe('immediate');
  });

  it('sets the show’s start and end, each with its length, Off Air only', async () => {
    const { store, run } = await setup();
    const kind = (side: 'Start' | 'End', name: string) =>
      within(
        screen.getByRole('group', { name: `${side} transition` }),
      ).getByRole('button', { name });
    const length = (side: 'Start' | 'End') =>
      screen.queryByRole('textbox', { name: `${side} length (beats)` });
    const chosen = () => store.getState().project.transitions;
    expect(kind('Start', 'Cut')).toHaveAttribute('aria-pressed', 'true');
    expect(kind('End', 'Cut')).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(screen.getByRole('group', { name: 'End transition' })).queryByRole(
        'button',
        { name: 'Crossfade' },
      ),
    ).toBeNull();
    expect(length('Start')).toBeNull();
    expect(length('End')).toBeNull();
    fireEvent.click(kind('Start', 'Crossfade'));
    expect(chosen().start.kind).toBe('crossfade');
    expect(length('End')).toBeNull();
    enter(length('Start')!, '2.5');
    expect(chosen().start.beats).toBe(2.5);
    fireEvent.click(kind('End', 'Fade'));
    enter(length('End')!, '4');
    expect(chosen().end).toEqual({ kind: 'fade', beats: 4, seconds: 1 });
    expect(chosen().start).toEqual({
      kind: 'crossfade',
      beats: 2.5,
      seconds: 1,
    });
    act(() => {
      run.setOnAir(true);
    });
    expect(kind('Start', 'Cut')).toHaveAttribute('aria-disabled', 'true');
    expect(kind('End', 'Cut')).toHaveAttribute('aria-disabled', 'true');
    expect(length('Start')).toBeDisabled();
    expect(length('End')).toBeDisabled();
  });

  it('counts the fade lengths in Beats or Seconds: one length per side, in the unit chosen', async () => {
    const { store, run } = await setup();
    const unit = (name: 'Beats' | 'Seconds') =>
      within(screen.getByRole('group', { name: 'Fade lengths' })).getByRole(
        'button',
        { name },
      );
    const length = (side: 'Start' | 'End', counted: 'beats' | 'seconds') =>
      screen.queryByRole('textbox', { name: `${side} length (${counted})` });
    const project = () => store.getState().project;
    act(() => {
      store.commit(
        setTransition('start', { kind: 'fade', beats: 2, seconds: 1.5 }),
      );
    });
    expect(unit('Beats')).toHaveAttribute('aria-pressed', 'true');
    expect(length('Start', 'beats')).toHaveValue('2');
    expect(length('Start', 'seconds')).toBeNull();

    fireEvent.click(unit('Seconds'));
    expect(project().transitionClock).toBe('seconds');
    expect(unit('Seconds')).toHaveAttribute('aria-pressed', 'true');
    expect(length('Start', 'beats')).toBeNull();
    expect(length('Start', 'seconds')).toHaveValue('1.5');
    expect(length('End', 'seconds')).toBeNull();
    enter(length('Start', 'seconds')!, '3.2');
    expect(project().transitions.start).toEqual({
      kind: 'fade',
      beats: 2,
      seconds: 3.2,
    });

    fireEvent.click(unit('Beats'));
    expect(length('Start', 'beats')).toHaveValue('2');
    enter(length('Start', 'beats')!, '4');
    expect(project().transitions.start).toEqual({
      kind: 'fade',
      beats: 4,
      seconds: 3.2,
    });
    fireEvent.click(unit('Seconds'));

    act(() => {
      run.setOnAir(true);
    });
    expect(unit('Beats')).toHaveAttribute('aria-disabled', 'true');
    expect(unit('Beats')).toHaveAccessibleDescription(
      'Leave On Air to change the launch timing and the transitions.',
    );
    fireEvent.click(unit('Beats'));
    expect(project().transitionClock).toBe('seconds');
    expect(length('Start', 'seconds')).toBeDisabled();
  });

  it('hides the Beats or Seconds choice while both sides are Cut', async () => {
    const { store } = await setup();
    const choice = () => screen.queryByRole('group', { name: 'Fade lengths' });
    const kind = (side: 'Start' | 'End', name: string) =>
      within(
        screen.getByRole('group', { name: `${side} transition` }),
      ).getByRole('button', { name });
    expect(choice()).toBeNull();
    fireEvent.click(kind('End', 'Fade'));
    expect(choice()).not.toBeNull();
    fireEvent.click(within(choice()!).getByRole('button', { name: 'Seconds' }));
    fireEvent.click(kind('End', 'Cut'));
    expect(choice()).toBeNull();
    expect(store.getState().project.transitionClock).toBe('seconds');
    fireEvent.click(kind('Start', 'Crossfade'));
    expect(
      within(choice()!).getByRole('button', { name: 'Seconds' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps a length in seconds between 0.1 and 30', async () => {
    const { store } = await setup();
    act(() => {
      store.commit(setTransition('start', { kind: 'fade', seconds: 2 }));
      store.commit(setTransitionClock('seconds'));
    });
    const field = () =>
      screen.getByRole('textbox', { name: 'Start length (seconds)' });
    const seconds = () => store.getState().project.transitions.start.seconds;
    enter(field(), '0.1');
    expect(seconds()).toBe(0.1);
    enter(field(), '30');
    expect(seconds()).toBe(30);
    enter(field(), '12');
    enter(field(), '31');
    expect(seconds()).toBe(12);
    enter(field(), '0.05');
    expect(seconds()).toBe(12);
  });

  it('locks Off Air in one click on the lock; two clicks on a view unlock', async () => {
    const { run } = await setup();
    expect(lock()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(lock());
    expect(run.getState().editing).toBe('locked');
    expect(lock()).toHaveAccessibleName('Editing: Locked');
    expect(lock()).toHaveAttribute('aria-pressed', 'true');
    expect(lock()).toHaveAttribute('data-tip', 'Editing: Locked');
    expect(viewPart('Arrangement')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(lock());
    expect(run.getState().editing).toBe('locked');
    unlockTo('Arrangement');
    expect(run.getState().editing).toBe('enabled');
    expect(lock()).toHaveAccessibleName('Editing: Enabled');
    expect(viewPart('Arrangement')).toHaveAttribute('aria-pressed', 'true');
  });

  it('locked: the tab line keeps the switch alone, and the running view takes the place of the tabs’ view', async () => {
    const { run } = await setup();
    const line = () =>
      screen.getByRole('group', { name: 'View' }).parentElement!;
    expect(within(line()).getByRole('tablist')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Running' })).toBeNull();
    act(() => {
      run.setEditing('locked');
    });
    expect(within(line()).queryByRole('tablist')).toBeNull();
    expect(within(line()).queryByRole('button', { name: /^Add/ })).toBeNull();
    expect(screen.getByRole('region', { name: 'Running' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Arrangement' })).toBeNull();
    act(() => {
      run.setOnAir(true);
      run.setOnAir(false);
    });
    expect(screen.getByRole('region', { name: 'Running' })).toBeInTheDocument();
  });

  it('locked: the stage shows the show, and a surface on it picks nothing', async () => {
    sized();
    const { run } = await setup();
    const stage = screen.getByRole('group', { name: 'Stage' });
    expect(
      within(stage).getByRole('button', { name: 'Surface 1' }),
    ).toBeInTheDocument();
    act(() => {
      run.setEditing('locked');
    });
    expect(
      within(stage).queryByRole('button', { name: 'Surface 1' }),
    ).toBeNull();
    const surface = within(stage).getByRole('img', { name: 'Surface 1' });
    fireEvent.pointerDown(surface, { button: 0, pointerId: 1 });
    expect(surface).not.toHaveClass('picked');
  });
});

function sized(width = 800) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(
        private readonly report: (entries: ResizeObserverEntry[]) => void,
      ) {}
      observe() {
        this.report([
          {
            contentRect: { width, height: 240 } as DOMRectReadOnly,
          } as ResizeObserverEntry,
        ]);
      }
      disconnect() {
        return undefined;
      }
    },
  );
}

describe('the running view', () => {
  const running = async (width?: number) => {
    sized(width);
    const made = await setup();
    act(() => {
      made.store.commit(setLaunchTiming('bar'));
      made.run.setEditing('locked');
    });
    const frame = () => screen.getByRole('region', { name: 'Running' });
    const lane = (surface: string) =>
      within(frame()).getByRole('group', { name: surface });
    const pin = (surface: string) =>
      lane(surface).querySelector<HTMLElement>('.running-pin');
    const clips = (surface: string) =>
      [...lane(surface).querySelectorAll<HTMLElement>('.clip')].map((clip) => ({
        name: clip.textContent || pin(surface)?.textContent,
        look: clip.className.replace(/ (parts|narrow)/g, ''),
        from: Number(clip.dataset.from),
        to: clip.dataset.to === undefined ? undefined : Number(clip.dataset.to),
      }));
    const sides = (surface: string) =>
      [...lane(surface).querySelectorAll<HTMLElement>('.clip')].map((clip) =>
        [...clip.querySelectorAll<HTMLElement>('.clip-side')].map(
          (side) =>
            `${side.dataset.tip ?? ''}${side.classList.contains('own') ? ', own' : ''}`,
        ),
      );
    return { ...made, frame, lane, clips, pin, sides };
  };
  const nextFrame = () =>
    act(async () => {
      await new Promise((done) => requestAnimationFrame(done));
    });

  it('a scene that showed before anything was asked has no part; one asked has the show’s start, and no end', async () => {
    const { store, run, pick, sides, at } = await running();
    expect(sides('Surface 1')).toEqual([[]]);
    act(() => {
      run.setEditing('enabled');
      store.commit(setTransition('start', { kind: 'fade', beats: 1 }));
      run.setEditing('locked');
    });
    at(1);
    pick('Surface 1', 'Scene 2');
    expect(sides('Surface 1')).toEqual([[], ['Start: Fade']]);
    at(4);
    expect(sides('Surface 1')).toEqual([[], ['Start: Fade']]);
  });

  it('an arrangement’s clips show both parts: the show’s muted, their own marked', async () => {
    sized();
    const made = await setup();
    const { store, run, surface1, at } = made;
    let next = 0xe1;
    act(() => {
      store.commit(setLaunchTiming('immediate'));
      store.commit(addArrangement(id(0xe1)));
      for (const start of [0, 8]) {
        store.commit(
          dropClips(
            id(0xe1),
            {
              surfaces: [surface1],
              scene:
                start === 0 ? id(0xa0) : store.getState().project.scenes[0]!.id,
              start,
            },
            () => id((next += 1)),
          ),
        );
      }
      store.commit(
        setClipTransition(id(0xe1), new Set([id(0xe2)]), 'end', {
          kind: 'fade',
          length: 1,
        }),
      );
      run.arrangements.toggle(id(0xe1));
    });
    at(0);
    act(() => {
      run.setEditing('locked');
    });
    const lane = within(
      screen.getByRole('region', { name: 'Running' }),
    ).getByRole('group', { name: 'Surface 1' });
    const clips = [...lane.querySelectorAll<HTMLElement>('.clip')].filter(
      (clip) => clip.querySelector('.clip-side'),
    );
    const [playing, coming] = clips;
    expect(
      [...playing!.querySelectorAll('.clip-side')].map((side) => [
        side.getAttribute('data-tip'),
        side.className,
      ]),
    ).toEqual([
      ['Start: Cut', 'clip-side start'],
      ['End: Fade', 'clip-side end own ramp'],
    ]);
    expect(
      lane.querySelector<HTMLElement>('.running-pin')!.style.maxWidth,
    ).toBe('54.00px');
    expect(
      [...coming!.querySelectorAll('.clip-side')].map((side) =>
        side.getAttribute('data-tip'),
      ),
    ).toEqual(['Start: Cut', 'End: Cut']);
  });

  it('draws each part as wide as its length; the pin waits at the inner edge of a start that plays', async () => {
    sized();
    const made = await setup();
    const { store, run, surface1, at } = made;
    let next = 0xe1;
    act(() => {
      store.commit(setLaunchTiming('immediate'));
      store.commit(setTransition('start', { kind: 'fade', beats: 4 }));
      store.commit(addArrangement(id(0xe1)));
      for (const start of [0, 8]) {
        store.commit(
          dropClips(
            id(0xe1),
            {
              surfaces: [surface1],
              scene:
                start === 0 ? store.getState().project.scenes[0]!.id : id(0xa0),
              start,
            },
            () => id((next += 1)),
          ),
        );
      }
      run.arrangements.toggle(id(0xe1));
    });
    at(0);
    at(8);
    at(9);
    act(() => {
      run.setEditing('locked');
    });
    const lane = within(
      screen.getByRole('region', { name: 'Running' }),
    ).getByRole('group', { name: 'Surface 1' });
    const playing = [...lane.querySelectorAll<HTMLElement>('.clip')].find(
      (clip) => Number(clip.dataset.from) === 8,
    )!;
    const [start, end] = [
      ...playing.querySelectorAll<HTMLElement>('.clip-side'),
    ];
    expect(parseFloat(start!.style.width)).toBe(40);
    expect(start!.querySelectorAll('line')).toHaveLength(1);
    expect(end!.style.width).toBe('');
    expect(end!.querySelector('line')).toBeNull();
    const pin = lane.querySelector<HTMLElement>('.running-pin')!;
    expect(pin.style.transform).toBe('translateX(28.00px)');
    expect(pin.style.maxWidth).toBe('96.00px');
  });

  it('a part cut by the lanes’ edge draws the beats left on screen', async () => {
    sized(2000);
    const made = await setup();
    const { store, run, surface1, at } = made;
    const other = () => store.getState().project.scenes[0]!.id;
    let next = 0xe1;
    act(() => {
      store.commit(setLaunchTiming('immediate'));
      store.commit(addArrangement(id(0xe1)));
      for (const [start, scene] of [
        [0, id(0xa0)],
        [8, other()],
        [40, id(0xa0)],
      ] as const) {
        store.commit(
          dropClips(id(0xe1), { surfaces: [surface1], scene, start }, () =>
            id((next += 1)),
          ),
        );
      }
      const [first, second, third] =
        store.getState().project.arrangements[0]!.clips;
      store.commit(setClipLength(id(0xe1), second!.id, 8));
      store.commit(
        setClipTransition(id(0xe1), new Set([first!.id]), 'end', {
          kind: 'fade',
          length: 2,
        }),
      );
      store.commit(
        setClipTransition(id(0xe1), new Set([second!.id]), 'start', {
          kind: 'fade',
          length: 8,
        }),
      );
      store.commit(
        setClipTransition(id(0xe1), new Set([third!.id]), 'end', {
          kind: 'fade',
          length: 8,
        }),
      );
      run.arrangements.toggle(id(0xe1));
    });
    at(0);
    at(4);
    act(() => {
      run.setEditing('locked');
    });
    const clipFrom = (from: number) =>
      [
        ...within(screen.getByRole('region', { name: 'Running' }))
          .getByRole('group', { name: 'Surface 1' })
          .querySelectorAll<HTMLElement>('.clip'),
      ].find((clip) => Number(clip.dataset.from) === from)!;
    const width = (clip: HTMLElement, side: 'start' | 'end') =>
      parseFloat(
        clip.querySelector<HTMLElement>(`.clip-side.${side}`)!.style.width,
      );
    expect(width(clipFrom(0), 'end')).toBeCloseTo(57.5, 1);
    expect(width(clipFrom(40), 'end')).toBe(24);
    at(8);
    at(30);
    await nextFrame();
    expect(width(clipFrom(8), 'start')).toBeCloseTo((22 / 3) * 28.75, 1);
  });

  it('a waiting change keeps the smallest start part: it has not started', async () => {
    const { store, run, pick, lane, at } = await running();
    act(() => {
      run.setEditing('enabled');
      store.commit(setTransition('start', { kind: 'fade', beats: 4 }));
      run.setEditing('locked');
    });
    at(1);
    pick('Surface 1', 'Scene 2');
    const waiting = () =>
      [...lane('Surface 1').querySelectorAll<HTMLElement>('.clip')].at(-1)!;
    const start = () => waiting().querySelector<HTMLElement>('.clip-side')!;
    expect(start().style.width).toBe('');
    expect(start().querySelector('line')).toBeNull();
    at(4);
    expect(parseFloat(start().style.width)).toBe(40);
    expect(start().querySelectorAll('line')).toHaveLength(1);
  });

  it('pins the playing scene’s picture and name right of the now line; its clip keeps its parts only', async () => {
    const { lane, pin } = await running();
    const clip = lane('Surface 1').querySelector<HTMLElement>('.clip')!;
    expect(clip.querySelector('.clip-picture')).toBeNull();
    expect(clip.textContent).toBe('');
    expect(pin('Surface 1')!.textContent).toBe('Scene 1');
    expect(pin('Surface 1')!.querySelector('.clip-picture')).not.toBeNull();
    expect(pin('Surface 1')!.hidden).toBe(false);
    expect(pin('Surface 1')!.style.maxWidth).toBe('');
    expect(pin('Surface 1')!.closest('.running-move')).toBeNull();
    expect(pin('Surface 2')).toBeNull();
  });

  it('the pin takes the room its scene has left, and goes when the picture no longer fits', async () => {
    const { pick, pin, lane, at } = await running();
    at(1);
    pick('Surface 1', 'Scene 2');
    expect(pin('Surface 1')!.textContent).toBe('Scene 1');
    expect(pin('Surface 1')!.style.maxWidth).toBe('30.00px');
    expect(pin('Surface 1')!.hidden).toBe(false);
    at(1.2);
    await nextFrame();
    expect(pin('Surface 1')!.style.maxWidth).toBe('28.00px');
    expect(pin('Surface 1')!.hidden).toBe(false);
    at(1.3);
    await nextFrame();
    expect(pin('Surface 1')!.hidden).toBe(true);
    const waiting = [
      ...lane('Surface 1').querySelectorAll<HTMLElement>('.clip'),
    ][1]!;
    expect(waiting.textContent).toBe('Scene 2');
    at(4);
    expect(pin('Surface 1')!.textContent).toBe('Scene 2');
    expect(pin('Surface 1')!.hidden).toBe(false);
    expect(pin('Surface 1')!.style.maxWidth).toBe('');
  });

  it('a scene narrower than its three parts is marked narrow: its parts are hidden', async () => {
    const { pick, lane, at } = await running();
    at(1);
    pick('Surface 1', 'Scene 2');
    const [showing, waiting] = [
      ...lane('Surface 1').querySelectorAll<HTMLElement>('.clip'),
    ];
    expect(showing).toHaveClass('narrow');
    expect(waiting).not.toHaveClass('narrow');
  });

  it('has one lane per surface under its output’s name, with what each shows', async () => {
    const { frame, clips, lane } = await running();
    expect(
      within(frame()).getByRole('heading', { name: 'Output 1' }),
    ).toBeInTheDocument();
    expect(clips('Surface 1')).toEqual([
      { name: 'Scene 1', look: 'clip clip-open', from: 0, to: undefined },
    ]);
    expect(clips('Surface 2')).toEqual([]);
    expect(within(lane('Surface 1')).queryByRole('button')).toBeNull();
    expect(frame().querySelectorAll('[tabindex]')).toHaveLength(0);
  });

  it('shows a pad’s change waiting, dashed, from the bar line it lands on, then landed', async () => {
    const { pick, clips, at } = await running();
    at(1);
    pick('Surface 2', 'Scene 2');
    expect(clips('Surface 2')).toEqual([
      {
        name: 'Scene 2',
        look: 'clip clip-waiting clip-open',
        from: 4,
        to: undefined,
      },
    ]);
    at(4);
    expect(clips('Surface 2')).toEqual([
      { name: 'Scene 2', look: 'clip clip-open', from: 4, to: undefined },
    ]);
  });

  it('ends what shows where the change lands', async () => {
    const { pick, clips, at } = await running();
    at(1);
    pick('Surface 1', 'Scene 2');
    expect(clips('Surface 1')).toEqual([
      { name: 'Scene 1', look: 'clip', from: 0, to: 4 },
      {
        name: 'Scene 2',
        look: 'clip clip-waiting clip-open',
        from: 4,
        to: undefined,
      },
    ]);
  });

  it('places each scene by the beat clock: the now line at one third, 16 bars across', async () => {
    const { pick, lane, at } = await running();
    at(1);
    pick('Surface 1', 'Scene 2');
    const [showing, waiting] = [
      ...lane('Surface 1').querySelectorAll<HTMLElement>('.clip'),
    ];
    const move = lane('Surface 1').querySelector<HTMLElement>('.running-move')!;
    const offset = Number(
      /translateX\((-?[\d.]+)px\)/.exec(move.style.transform)![1],
    );
    const left = (clip: HTMLElement) => offset + parseFloat(clip.style.left);
    expect(left(showing!)).toBeCloseTo(640 / 3 - 10, 1);
    expect(parseFloat(showing!.style.width)).toBeCloseTo(40, 1);
    expect(left(waiting!)).toBeCloseTo(640 / 3 + 30, 1);
    expect(left(waiting!) + parseFloat(waiting!.style.width)).toBeCloseTo(
      640,
      1,
    );
  });

  it('rolls with the beat clock on each display frame; a scene gone past the left edge is hidden', async () => {
    const { pick, lane, at } = await running();
    const frame = () =>
      act(async () => {
        await new Promise((done) => requestAnimationFrame(done));
      });
    at(1);
    pick('Surface 1', 'Scene 2');
    const move = lane('Surface 1').querySelector<HTMLElement>('.running-move')!;
    const before = move.style.transform;
    at(3);
    await frame();
    expect(move.style.transform).not.toBe(before);
    const [was] = [...lane('Surface 1').querySelectorAll<HTMLElement>('.clip')];
    expect(was!.hidden).toBe(false);
    at(4);
    at(30);
    await frame();
    await frame();
    const names = [
      ...lane('Surface 1').querySelectorAll<HTMLElement>('.clip'),
    ].filter((clip) => !clip.hidden);
    expect(names.map((clip) => clip.textContent)).toEqual(['']);
    expect(lane('Surface 1').querySelector('.running-pin')!.textContent).toBe(
      'Scene 2',
    );
    expect(parseFloat(names[0]!.style.width)).toBeCloseTo(640, 0);
    const edge = 30 - 64 / 3;
    expect(parseFloat(names[0]!.style.left)).toBeCloseTo((edge - 28) * 10, 0);
    expect(move.style.transform).toBe(
      `translateX(${((28 - edge) * 10).toFixed(2)}px)`,
    );
    const bar8 = [...document.querySelectorAll<HTMLElement>('.ruler-bar')].find(
      (tick) => tick.textContent === '8',
    );
    expect(bar8!.style.left).toBe('calc(var(--per-beat) * 0)');
  });

  it('draws the now line where the roll places now: a third of the lanes, in beats', async () => {
    const { frame } = await running();
    expect(frame().style.getPropertyValue('--now-at')).toBe(
      `${((64 / 3) * 10).toFixed(2)}px`,
    );
  });

  it('in a window too narrow for the lanes, gives them no width', async () => {
    const { frame } = await running(100);
    expect(frame().style.getPropertyValue('--per-beat')).toBe('0.00px');
  });

  it('numbers the ruler’s bars from the beat clock', async () => {
    const { frame, at } = await running();
    at(9);
    const bars = [...frame().querySelectorAll('.ruler-bar')].map(
      (tick) => tick.textContent,
    );
    expect(bars).toContain('3');
    expect(bars).toContain('4');
  });
});

describe('authoring show presets in Run', () => {
  it('+ makes a preset at once: every output, the scenes shown now, its tab open, its name ready to type', async () => {
    const { store } = await setup();
    pressAddPreset();
    expect(screen.queryByRole('dialog')).toBeNull();
    const [preset] = store.getState().project.showPresets;
    expect(preset).toMatchObject({ name: 'Preset 1', values: [] });
    expect(preset!.destinations).toEqual(
      store
        .getState()
        .project.projectionArrangement.outputDestinations.map((o) => o.id),
    );
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.add');
    expect(nameBox()).toHaveFocus();
    expect(nameBox()).toHaveValue('Preset 1');
    expect(nameBox().closest('[role="tab"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.change(nameBox(), { target: { value: 'Drop' } });
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    expect(store.getState().project.showPresets[0]!.name).toBe('Drop');
    expect(screen.queryByRole('textbox', { name: 'Preset name' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Drop' })).toBeInTheDocument();
  });

  it('+ stores the live controller values with the preset', async () => {
    const { store, run } = await setup();
    const capture = vi.spyOn(run, 'capture');
    pressAddPreset();
    const project = store.getState().project;
    expect(capture).toHaveBeenLastCalledWith(
      project.projectionArrangement.outputDestinations.map((o) => o.id),
    );
    const captured = capture.mock.results.at(-1)?.value as ReturnType<
      typeof run.capture
    >;
    expect(project.showPresets.at(-1)?.values).toEqual(captured.values);
  });

  it('Update acts at once: the scenes shown now, the outputs kept, one Undo step', async () => {
    const { store, run, presets, surface1 } = await withPreset();
    const outputs = presets()[0]!.destinations;
    act(() => {
      run.show([{ surface: surface1, scene: id(0xa0) }], 'immediate');
    });
    act_('Preset 1', 'Update');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(presets()[0]!.surfaces.map((entry) => entry.scene)).toEqual([
      id(0xa0),
      null,
    ]);
    expect(presets()[0]!.destinations).toEqual(outputs);
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.update');
  });

  it('Update captures the outputs the preset includes, and stores the live values', async () => {
    const { run, presets } = await withPreset();
    const capture = vi.spyOn(run, 'capture');
    act_('Preset 1', 'Update');
    expect(capture).toHaveBeenLastCalledWith(presets()[0]!.destinations);
    const captured = capture.mock.results.at(-1)?.value as ReturnType<
      typeof run.capture
    >;
    expect(presets()[0]!.values).toEqual(captured.values);
  });

  it('drops a deleted output from a preset it updates', async () => {
    const { store, presets } = await withPreset();
    act(() => {
      store.commit({
        label: 'preset.update',
        change: (draft: Project) => {
          draft.showPresets[0]!.destinations.push(
            '00000000-0000-4000-8000-0000000000ff',
          );
        },
      } as never);
    });
    act_('Preset 1', 'Update');
    expect(presets()[0]!.destinations).not.toContain(
      '00000000-0000-4000-8000-0000000000ff',
    );
  });

  it('shows Delete in the danger color, and no problem for a sound preset', async () => {
    await withPreset();
    expect(
      groupAction(document.body, 'Actions for Preset 1', 'Delete'),
    ).toHaveClass('danger');
    expect(within(presets()).queryByText(/can’t be recalled/)).toBeNull();
  });

  it('renames in its tab, duplicates, and deletes, from the actions', async () => {
    const { presets } = await withPreset();
    act_('Preset 1', 'Rename');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(nameBox()).toHaveFocus();
    fireEvent.change(nameBox(), { target: { value: 'Intro' } });
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    expect(screen.queryByRole('textbox', { name: 'Preset name' })).toBeNull();
    act_('Intro', 'Duplicate');
    expect(presets().map((preset) => preset.name)).toEqual([
      'Intro',
      'Intro copy',
    ]);
    act_('Intro', 'Delete');
    expect(presets().map((preset) => preset.name)).toEqual(['Intro copy']);
  });

  it('a double-click on a preset’s tab types its name; Escape keeps the old one; a refused name says why', async () => {
    const { presets } = await withPreset();
    presetMode();
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Preset 1' }));
    fireEvent.change(nameBox(), { target: { value: '   ' } });
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.change(nameBox(), { target: { value: 'Other' } });
    fireEvent.keyDown(nameBox(), { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'Preset name' })).toBeNull();
    expect(presets()[0]!.name).toBe('Preset 1');
  });

  it('going On Air locks: the preset leaves for the running view; unlocked, it is back', async () => {
    const { run } = await withPreset();
    expect(
      screen.getByRole('region', { name: 'Show preset' }),
    ).toBeInTheDocument();
    act(() => {
      run.setOnAir(true);
    });
    expect(screen.queryByRole('region', { name: 'Show preset' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add preset' })).toBeNull();
    unlockTo('Preset');
    const frame = screen.getByRole('region', { name: 'Show preset' });
    expect(
      groupAction(frame, 'Actions for Preset 1', 'Rename'),
    ).toHaveAttribute('aria-disabled', 'false');
  });

  it('says why a preset whose surface is gone can’t be recalled', async () => {
    const { store, run, presets } = await withPreset();
    act(() => {
      store.commit({
        label: 'preset.update',
        change(project) {
          project.showPresets[0]!.surfaces.push({ id: id(0xfe), scene: null });
        },
      });
    });
    expect(
      screen.getByText(
        'Preset 1 can’t be recalled: a surface it uses is gone (repair in Map)',
      ),
    ).toBeInTheDocument();
    expect(presets()).toHaveLength(1);
    expect(pad('Preset 1')).toHaveAttribute('aria-disabled', 'true');
    expect(pad('Preset 1')).toHaveClass('invalid');
    expect(pad('Preset 1')).not.toBeDisabled();
    act(() => {
      pad('Preset 1').focus();
    });
    expect(pad('Preset 1')).toHaveFocus();
    fireEvent.click(pad('Preset 1'));
    expect(run.getState().pending).toEqual([]);
    expect(run.getState().lastPreset).toBeUndefined();
  });
});

describe('controls on a preset pad', () => {
  const bindOf = () => bindButton('Pad actions for Preset 1', 'Preset 1');
  const bind = (key: (code: string, down?: boolean) => void, code: string) => {
    bindKey(key, code, 'Recall Preset 1', () => {
      fireEvent.click(bindOf());
    });
  };

  it('opens the controls of a preset that can’t be recalled', async () => {
    const { store, run } = await withPreset({ controls: true });
    act(() => {
      store.commit({
        label: 'preset.update',
        change(project) {
          project.showPresets[0]!.surfaces.push({ id: id(0xfe), scene: null });
        },
      });
    });
    expect(pad('Preset 1')).toHaveAttribute('aria-disabled', 'true');
    expect(bindOf()).toHaveAccessibleName('Bind a control to Preset 1');
    fireEvent.click(bindOf());
    expect(run.getState().pending).toEqual([]);
    expect(
      screen.getByRole('dialog', { name: 'Controls for Recall Preset 1' }),
    ).toBeInTheDocument();
  });

  it('shows the glyph of its first control on its Bind button, and how many more', async () => {
    const { key } = await withPreset({ controls: true });
    expect(bindOf().querySelector('.glyph')).toBeNull();
    bind(key, 'KeyP');
    expect(bindOf()).toHaveAccessibleName('Controls for Preset 1');
    expect(bindOf().querySelectorAll('.glyph')).toHaveLength(1);
    expect(bindOf().querySelector('.bound-more')).toBeNull();
    expect(pad('Preset 1').querySelector('.glyph')).toBeNull();
    bind(key, 'KeyO');
    expect(bindOf().querySelectorAll('.glyph')).toHaveLength(1);
    expect(bindOf().querySelector('.bound-more')).toHaveTextContent(/^\+1$/);
  });

  it('keeps the Bind button under the pad On Air, Editing Locked, with no authoring action', async () => {
    const { run } = await withPreset({ controls: true });
    act(() => {
      run.setOnAir(true);
    });
    expect(
      within(
        screen.getByRole('group', { name: 'Pad actions for Preset 1' }),
      ).getAllByRole('button'),
    ).toEqual([bindOf()]);
  });

  it('asks before deleting a preset a control recalls, and takes the binding along', async () => {
    const { store, key } = await withPreset({ controls: true });
    bind(key, 'KeyP');
    act_('Preset 1', 'Delete');
    const question = screen.getByRole('dialog', { name: 'Delete Preset 1?' });
    expect(question).toHaveTextContent('Also removes 1 binding:');
    expect(store.getState().project.showPresets).toHaveLength(1);
    fireEvent.click(within(question).getByRole('button', { name: 'Delete' }));
    expect(store.getState().project.showPresets).toEqual([]);
    expect(store.getState().project.bindings).toEqual([]);
  });
});

describe('show health in Run', () => {
  const healthTab = () => screen.getByRole('tab', { name: /^Health/ });
  const health = () => {
    openTab(/^Health/);
    return screen.getByRole('tabpanel', { name: 'Show health' });
  };

  it('marks its tab while something needs attention, and never opens by itself', async () => {
    const { project, projection } = await setup();
    expect(healthTab()).toHaveAccessibleName(
      'Health: Output 1 · No display chosen.',
    );
    expect(healthTab().querySelector('.tab-mark')).not.toBeNull();
    expect(healthTab()).toHaveAttribute('aria-selected', 'false');
    const line = health().querySelector('.health-line');
    expect(line).toHaveClass('critical');
    expect(line).toHaveTextContent(/^✕ Output 1 · /);
    expect(health()).toHaveTextContent(
      'Incidents this sessionNo incidents yet.',
    );
    openTab('Show');
    await project();
    expect(healthTab()).toHaveAccessibleName('Health');
    expect(healthTab().querySelector('.tab-mark')).toBeNull();
    act(() => {
      projection.displaysChange([]);
    });
    await settle();
    expect(healthTab()).not.toHaveAccessibleName('Health');
    expect(healthTab()).toHaveAttribute('aria-selected', 'false');
  });

  it('offers Pick… in its Inputs for a camera of the show that failed', async () => {
    const { services, store, pick } = await setup();
    const scene = store.getState().project.scenes[0]!.id;
    const camera = id(0xb2) as SourceId;
    store.commit(addLayer(scene, id(0xb1), newCameraSource(camera)));
    pick('Surface 1', 'Scene 1');
    const picked: string[] = [];
    render(
      <DiagnosticsPanel
        services={{
          ...services,
          media: createStore<MediaStatuses>(() => ({
            [camera]: { readiness: 'failed', detail: 'disconnected' },
          })),
          captures: {
            runtime: {
              pickCamera: (_source, deviceId) => {
                picked.push(deviceId);
                return Promise.resolve();
              },
              cameraPairing: () => Promise.resolve(undefined),
              pickScreen: () => undefined,
              screens: createStore<ScreenPicks>(() => ({})),
            },
            api: { screenSurfaces: () => Promise.resolve([]) },
          },
        }}
        incidents={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pick…' }));
    expect(
      screen.getByRole('dialog', { name: /^Pick a camera: / }),
    ).toBeInTheDocument();
  });

  it('says nothing more than its details while the show is healthy', async () => {
    const { services, project } = await setup();
    await project();
    const { container } = render(
      <DiagnosticsPanel services={services} incidents={[]} />,
    );
    expect(container.querySelector('.health-line')).toBeNull();
    expect(container).toHaveTextContent(
      'Incidents this sessionNo incidents yet.',
    );
  });

  it('records incidents while its tab is closed', async () => {
    const { run } = await setup();
    act(() => {
      run.setBlackout(true);
    });
    expect(
      within(health())
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(expect.arrayContaining([expect.stringMatching(/· Blackout/)]));
  });

  it('offers Show on display for an output whose window was closed, and records it On Air', async () => {
    const { run, projection, project, output } = await setup();
    await project();
    const show = () =>
      within(health()).queryByRole('button', { name: 'Show on display' });
    expect(show()).toBeNull();
    act(() => {
      projection.closeFromOutside(output);
    });
    expect(health()).toHaveTextContent('Output 1: Closed');
    expect(health()).toHaveTextContent(
      'Incidents this sessionNo incidents yet.',
    );
    fireEvent.click(show()!);
    expect(activityOf(projection.runtime.getState(), output)).toBe('active');
    expect(show()).toBeNull();
    act(() => {
      run.setOnAir(true);
    });
    act(() => {
      projection.closeFromOutside(output);
    });
    expect(
      within(health())
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/· Critical · Output 1: Closed$/),
      ]),
    );
    fireEvent.click(show()!);
    expect(activityOf(projection.runtime.getState(), output)).toBe('active');
    expect(projection.windows.map((entry) => entry.displayId)).toEqual([
      '202',
      '202',
      '202',
    ]);
    expect(show()).toBeNull();
  });

  it('offers Show on display Off Air for an output never started', async () => {
    const { projection, output } = await setup();
    await act(() => projection.runtime.assign(output, projector));
    fireEvent.click(
      within(health()).getByRole('button', { name: 'Show on display' }),
    );
    expect(activityOf(projection.runtime.getState(), output)).toBe('active');
  });

  it('offers no Show on display On Air while the output has no display', async () => {
    const { run, projection, project, output } = await setup();
    await project();
    act(() => {
      run.setOnAir(true);
      projection.closeFromOutside(output);
      projection.displaysChange([]);
    });
    await settle();
    expect(
      within(health()).queryByRole('button', { name: 'Show on display' }),
    ).toBeNull();
  });

  it('records no incident for a good save or a scene change', async () => {
    const { store, run, surface1 } = await setup();
    act(() => {
      store.commit(setLaunchTiming('beat'));
      run.show([{ surface: surface1, scene: id(0xa0) }], 'immediate');
    });
    await settle();
    expect(health()).toHaveTextContent(
      'Incidents this sessionNo incidents yet.',
    );
  });

  it('records a failed save once', async () => {
    const { store } = await setup({ saveFails: true });
    act(() => {
      store.commit(setLaunchTiming('beat'));
    });
    await settle();
    const incidents = within(health()).getAllByRole('listitem');
    expect(
      incidents.filter((item) =>
        item.textContent.includes('The last save failed.'),
      ),
    ).toHaveLength(1);
  });

  it('reads the inputs as sound and the clock to a tenth, in Full details', async () => {
    await setup();
    fireEvent.click(
      within(health()).getByRole('checkbox', { name: 'Full details' }),
    );
    expect(health()).toHaveTextContent('Inputs and controlsNo problem found.');
    expect(health()).toHaveTextContent('Beat clock: 120.0 BPM');
  });

  it('names a picture still loading under Inputs, in Full details', async () => {
    const { store, one } = await setup();
    const media = [
      {
        id: id(0xb1),
        name: 'a.png',
        kind: 'image' as const,
        byteSize: 1,
        location: { type: 'linked' as const, relativePath: 'a.png' },
      },
    ];
    act(() => {
      store.commit(
        addMediaLayer(
          one as never,
          id(0xb2),
          newMediaSource('image', id(0xb3), media)!,
          media,
        ),
      );
    });
    fireEvent.click(
      within(health()).getByRole('checkbox', { name: 'Full details' }),
    );
    expect(health()).toHaveTextContent(
      /Inputs and controls.* is still loading\./,
    );
  });

  it('reads no last preset once that preset is deleted', async () => {
    const { run, store, presets } = await withPreset();
    act(() => {
      run.recall(presets()[0]!.id, 'immediate');
    });
    fireEvent.click(
      within(health()).getByRole('checkbox', { name: 'Full details' }),
    );
    expect(health()).toHaveTextContent('Last show preset: Preset 1');
    act(() => {
      store.commit({
        label: 'preset.delete',
        change: (draft: Project) => {
          draft.showPresets = [];
        },
      } as never);
    });
    expect(health()).toHaveTextContent('Last show preset: none');
  });

  it('opens on Performance when a performance strip asks', async () => {
    const shown: Element[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
      this: Element,
    ) {
      shown.push(this);
    });
    const { services, run } = await setup({ perf: true });
    expect(healthTab()).toHaveAttribute('aria-selected', 'false');
    act(() => {
      services.perfAsk?.setState(true, true);
    });
    expect(healthTab()).toHaveAttribute('aria-selected', 'true');
    expect(run.getState().diagnostics).toBe('full');
    expect(shown.map((element) => element.textContent)).toEqual([
      'Performance',
    ]);
    expect(services.perfAsk?.getState()).toBe(false);
  });

  it('shows details with Full details, and records output and Blackout incidents', async () => {
    const { run, projection, project } = await setup();
    await project();
    expect(health()).toHaveTextContent(
      'Incidents this sessionNo incidents yet.',
    );
    expect(health()).not.toHaveTextContent('Last show preset');
    const full = within(health()).getByRole('checkbox', {
      name: 'Full details',
    });
    expect(full).not.toBeChecked();
    fireEvent.click(full);
    expect(run.getState().diagnostics).toBe('full');
    expect(full).toBeChecked();
    expect(health()).toHaveTextContent('Output 1 on EPSON PJ · 1920 × 1080');
    expect(health()).toHaveTextContent('Last show preset: none');
    act(() => {
      run.setBlackout(true);
    });
    act(() => {
      projection.displaysChange([]);
    });
    await settle();
    const incidents = within(health()).getAllByRole('listitem');
    expect(incidents.map((item) => item.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/· Critical · Output 1: /),
        expect.stringMatching(/· Warning · Blackout/),
      ]),
    );
    expect(health()).toHaveTextContent('Output 1: no display assigned');
    fireEvent.click(full);
    expect(run.getState().diagnostics).toBe('basic');
    expect(health()).not.toHaveTextContent('Last show preset');
  });

  it('measures frame time only while Full details is on', async () => {
    const { services } = await setup({ perf: true });
    const stop = vi.fn();
    const watch = vi.spyOn(services.cost!, 'watch').mockReturnValue(stop);
    const full = within(health()).getByRole('checkbox', {
      name: 'Full details',
    });
    expect(watch).not.toHaveBeenCalled();
    fireEvent.click(full);
    expect(watch).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    fireEvent.click(full);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(watch).toHaveBeenCalledTimes(1);
  });
});

describe('the side column border', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 1920);
    viewMeasuredInA1920Window();
  });
  const border = () =>
    screen.getByRole('separator', { name: 'Side column width' });
  const shownWidth = () =>
    screen.getByRole('main').style.getPropertyValue('--run-side-width');

  it('shows the side column at 480 px, its narrowest, wider with Left, Home back to 480', async () => {
    await setup();
    expect(border()).toHaveAttribute('aria-valuenow', '480');
    expect(border()).toHaveAttribute('aria-valuemin', '480');
    expect(shownWidth()).toBe('480px');
    fireEvent.keyDown(border(), { key: 'ArrowRight' });
    expect(shownWidth()).toBe('480px');
    for (let step = 0; step < 8; step += 1) {
      fireEvent.keyDown(border(), { key: 'ArrowLeft' });
    }
    expect(border()).toHaveAttribute('aria-valuenow', '608');
    expect(shownWidth()).toBe('608px');
    fireEvent.keyDown(border(), { key: 'Home' });
    expect(shownWidth()).toBe('480px');
  });

  const foldButtons = () =>
    screen.getAllByRole('button', { name: 'Show and Health' });

  it('has no fold button in a wide window', async () => {
    await setup();
    expect(screen.getByRole('main')).toHaveClass('run-view', { exact: true });
    expect(
      screen.queryByRole('button', { name: 'Show and Health' }),
    ).toBeNull();
  });

  it('folds behind a button up to a 1280 px window, with no border', async () => {
    vi.stubGlobal('innerWidth', 1280);
    await setup();
    const main = screen.getByRole('main');
    expect(main).toHaveClass('run-view folded', { exact: true });
    expect(
      screen.queryByRole('separator', { name: 'Side column width' }),
    ).toBeNull();
    const [inLine, inColumn] = foldButtons();
    expect(inLine!.closest('.run-tabs-line')).not.toBeNull();
    expect(inColumn!.closest('.run-side')).not.toBeNull();
    expect(inLine).toHaveAttribute('aria-expanded', 'false');
    expect(inLine).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(inLine!);
    expect(main).toHaveClass('run-view folded side-open', { exact: true });
    for (const button of foldButtons()) {
      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    fireEvent.click(foldButtons()[1]!);
    expect(main).toHaveClass('run-view folded', { exact: true });
  });

  it('opens the folded column when Health is asked for', async () => {
    vi.stubGlobal('innerWidth', 1280);
    const { services } = await setup({ perf: true });
    const main = screen.getByRole('main');
    expect(main).not.toHaveClass('side-open');
    act(() => {
      services.perfAsk?.setState(true, true);
    });
    expect(main).toHaveClass('side-open');
    expect(screen.getByRole('tab', { name: /^Health/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('closes the open column on a press outside it, not on one inside', async () => {
    vi.stubGlobal('innerWidth', 1280);
    await setup();
    const main = screen.getByRole('main');
    fireEvent.click(foldButtons()[0]!);
    fireEvent.pointerDown(screen.getByRole('tab', { name: /^Health/ }));
    expect(main).toHaveClass('side-open');
    fireEvent.pointerDown(document.body);
    expect(main).toHaveClass('side-open');
    fireEvent.pointerDown(main.querySelector('.run-tabs-line')!);
    expect(main).not.toHaveClass('side-open');
    fireEvent.pointerDown(main.querySelector('.run-tabs-line')!);
    expect(main).not.toHaveClass('side-open');
  });

  it('starts closed when the window narrows again after it widened with the column open', async () => {
    const reports: ((entries: { contentRect: DOMRectReadOnly }[]) => void)[] =
      [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(
          private readonly report: (
            entries: { contentRect: DOMRectReadOnly }[],
          ) => void,
        ) {
          reports.push(report);
        }
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const windowOf = (width: number) => {
      vi.stubGlobal('innerWidth', width);
      act(() => {
        for (const report of reports) {
          report([
            {
              contentRect: {
                width: width - 32,
                height: 900,
              } as DOMRectReadOnly,
            },
          ]);
        }
      });
    };
    await setup();
    const main = screen.getByRole('main');
    windowOf(1280);
    fireEvent.click(foldButtons()[0]!);
    expect(main).toHaveClass('side-open');
    windowOf(1920);
    expect(main).toHaveClass('run-view', { exact: true });
    windowOf(1280);
    expect(main).toHaveClass('run-view folded', { exact: true });
  });
});

describe('the Auto pad', () => {
  const pad = () => screen.getByRole('button', { name: 'Auto' });
  const redraw = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });

  it('turns on, names the next scene, and changes scene on its bar', async () => {
    const { at, shown, one, store } = await setup();
    expect(pad()).toHaveAttribute('aria-pressed', 'false');
    expect(pad()).not.toHaveAttribute('aria-disabled', 'true');
    expect(pad()).toHaveTextContent('Scenes in order · every 8 bars');
    expect(pad()).toHaveAttribute('data-tip', 'Turn Auto on');
    fireEvent.click(pad());
    expect(pad()).toHaveAttribute('aria-pressed', 'true');
    expect(pad()).toHaveAttribute('data-tip', 'Turn Auto off');
    expect(pad()).toHaveTextContent('Next: Scene 2 · in 8 bars');
    at(30);
    await redraw();
    expect(pad()).toHaveTextContent(/Next: Scene 2 · in 1 bar(?!s)/);
    at(31);
    at(32);
    const two = store.getState().project.scenes[1]!.id as string;
    expect(shown()[0]).toBe(two);
    await redraw();
    expect(pad()).toHaveTextContent('Next: Scene 1 · in 8 bars');
    fireEvent.click(pad());
    expect(pad()).toHaveAttribute('aria-pressed', 'false');
    at(64);
    expect(shown()[0]).toBe(two);
    expect(one).not.toBe(two);
  });

  it('can be bound: a key turns Auto on and off', async () => {
    const { key, run } = await setup({ controls: true });
    const bindOf = () => bindButton('Auto actions', 'Auto');
    expect(bindOf()).toHaveAccessibleName('Bind a control to Auto');
    bindKey(key, 'KeyA', 'Auto', () => {
      fireEvent.click(bindOf());
    });
    expect(run.auto.state.getState().on).toBe(false);
    expect(bindOf().querySelectorAll('.glyph')).toHaveLength(1);
    expect(pad().querySelector('.glyph')).toBeNull();
    key('KeyA');
    key('KeyA', false);
    expect(run.auto.state.getState().on).toBe(true);
    key('KeyA');
    key('KeyA', false);
    expect(run.auto.state.getState().on).toBe(false);
  });

  it('gives the focus back to its Bind button, though its name changed with the first control bound', async () => {
    const { key } = await setup({ controls: true });
    const bindOf = () => bindButton('Auto actions', 'Auto');
    bindKey(key, 'KeyA', 'Auto', () => {
      bindOf().focus();
      fireEvent.click(bindOf());
    });
    expect(bindOf()).toHaveAccessibleName('Controls for Auto');
    expect(bindOf()).toHaveFocus();
  });

  it('is grayed with one scene left in, and says why', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Auto setup' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Scene 2' }));
    expect(pad()).toHaveAttribute('aria-disabled', 'true');
    expect(pad()).toHaveAttribute(
      'data-tip',
      'Auto needs two items to go through',
    );
    fireEvent.click(pad());
    expect(pad()).toHaveAttribute('aria-pressed', 'false');
  });

  it('changes its setup unlocked; Editing Locked, it is grayed and says why', async () => {
    const { store, run } = await setup();
    act(() => {
      run.setOnAir(true);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Auto setup' }));
    const panel = () => screen.getByRole('group', { name: 'Auto setup' });
    expect(
      within(panel()).getByText(
        'Enable Editing to change the setup. Auto still turns on and off.',
      ),
    ).toBeInTheDocument();
    expect(
      within(panel()).getByRole('checkbox', { name: 'Scene 1' }),
    ).toBeDisabled();
    const random = () =>
      within(panel()).getByRole('button', { name: 'Random' });
    expect(random()).toBeDisabled();
    act(() => {
      run.setOnAir(false);
    });
    expect(random()).toBeDisabled();
    act(() => {
      run.setEditing('enabled');
    });
    expect(random()).toBeEnabled();
    expect(
      within(panel()).queryByText(/Enable Editing to change the setup/),
    ).toBeNull();
    expect(
      within(panel()).queryByRole('checkbox', { name: 'Scenes' }),
    ).toBeNull();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Random' }));
    chooseIn(
      within(panel()).getByRole('combobox', { name: 'Every' }),
      'seconds',
    );
    expect(store.getState().project.auto).toMatchObject({
      order: 'random',
      unit: 'seconds',
    });
    expect(pad()).toHaveTextContent('Scenes at random · every 8 s');
  });

  it('says 1 s left, not 0, while a late change still waits', async () => {
    const { store } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Auto setup' }));
    chooseIn(screen.getByRole('combobox', { name: 'Every' }), 'seconds');
    expect(store.getState().project.auto.unit).toBe('seconds');
    const late = performance.now() + 60_000;
    fireEvent.click(pad());
    const clock = vi.spyOn(performance, 'now').mockReturnValue(late);
    try {
      await redraw();
      expect(pad()).toHaveTextContent(/in 1 s$/);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('Run’s Timeline view (arrangements)', () => {
  const first = () => {
    fireEvent.click(screen.getByRole('button', { name: '+ Arrangement' }));
    fireEvent.keyDown(
      screen.getByRole('textbox', { name: 'Arrangement name' }),
      { key: 'Enter' },
    );
  };
  const track = (surface: string) =>
    screen.getByRole('group', { name: surface });
  const lane = (surface: string) =>
    track(surface).querySelector('.track-lane')!;
  const drag = (scene: string, surface: string, x: number) => {
    const row = screen.getByRole('listitem', { name: scene });
    const data = {
      effectAllowed: '',
      dropEffect: '',
      setData: () => undefined,
    };
    fireEvent.dragStart(row, { dataTransfer: data });
    const at = (event: Event) => {
      Object.defineProperty(event, 'clientX', { value: x });
      return event;
    };
    fireEvent(
      lane(surface),
      at(createEvent.dragOver(lane(surface), { dataTransfer: data })),
    );
    fireEvent(
      lane(surface),
      at(createEvent.drop(lane(surface), { dataTransfer: data })),
    );
    fireEvent.dragEnd(row, { dataTransfer: data });
  };

  it('draws the stage live Off Air while Run is on screen; hidden, nothing is asked', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(
          private readonly report: (
            entries: { contentRect: DOMRectReadOnly }[],
          ) => void,
        ) {}
        observe() {
          this.report([
            { contentRect: { width: 800, height: 240 } as DOMRectReadOnly },
          ]);
        }
        disconnect() {
          return undefined;
        }
      },
    );
    for (const shown of [true, false]) {
      const { store, client, services } = await setup({ shown });
      act(() => {
        store.commit(addArrangement(id(0xe1)));
      });
      const stage = screen.getByRole('group', { name: 'Stage' });
      expect(stage.querySelector('canvas.stage-canvas') !== null).toBe(shown);
      expect(
        client.calls.targets.some((target) => target.kind === 'stage'),
      ).toBe(shown);
      expect(services.stageScenes?.getState().size).toBe(0);
      cleanup();
    }
  });

  it('offers Back to its Map place on the stage for a picked surface moved there; no tab opens', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(
          private readonly report: (
            entries: { contentRect: DOMRectReadOnly }[],
          ) => void,
        ) {}
        observe() {
          this.report([
            { contentRect: { width: 800, height: 240 } as DOMRectReadOnly },
          ]);
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const { store, run } = await setup();
    const stage = screen.getByRole('group', { name: 'Stage' });
    const surface = () =>
      within(stage).getByRole('button', { name: 'Surface 1' });
    const reset = () =>
      within(stage).queryByRole('button', { name: 'Back to its Map place' });
    const places = () => store.getState().project.stagePlaces;
    fireEvent.pointerDown(surface(), { button: 0, pointerId: 1 });
    fireEvent.pointerUp(stage.querySelector('svg')!, { pointerId: 1 });
    expect(
      within(screen.getByRole('tablist', { name: 'Run tabs' })).getAllByRole(
        'tab',
      ),
    ).toHaveLength(2);
    expect(reset()).toBeNull();
    fireEvent.keyDown(surface(), { key: 'ArrowRight' });
    expect(places().map((place) => place.surface)).toEqual([
      store.getState().project.projectionArrangement.mappingSurfaces[0]!.id,
    ]);
    expect(reset()).toHaveAttribute('data-tip', 'Back to its Map place');
    act(() => {
      run.setOnAir(true);
    });
    expect(reset()).toBeNull();
    act(() => {
      run.setOnAir(false);
    });
    expect(reset()).toBeNull();
    act(() => {
      run.setEditing('enabled');
    });
    fireEvent.click(reset()!);
    expect(places()).toEqual([]);
    expect(reset()).toBeNull();
  });

  it('starts empty; + Arrangement adds Arrangement 1 as a tab, its name ready to type', async () => {
    const { store } = await setup();
    expect(screen.getByText('No arrangement yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Arrangement' }));
    const name = screen.getByRole('textbox', { name: 'Arrangement name' });
    expect(name).toHaveValue('Arrangement 1');
    fireEvent.change(name, { target: { value: 'Main set' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(store.getState().project.arrangements[0]?.name).toBe('Main set');
    expect(
      within(screen.getByRole('tablist', { name: 'Arrangements' })).getByRole(
        'tab',
        { name: 'Main set' },
      ),
    ).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('complementary', { name: 'Scenes' }),
    ).toBeInTheDocument();
  });

  it('keeps the stage on top with no arrangement, above the tabs and the one add button', async () => {
    await setup();
    const stage = screen.getByRole('separator', { name: 'Stage height' });
    const tabs = screen.getByRole('tablist', { name: 'Arrangements' });
    const add = screen.getByRole('button', { name: '+ Arrangement' });
    expect(
      stage.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      tabs.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Scenes' })).toBeNull();
  });

  it('lists the scenes at the right of the tracks, and Length left of the ruler', async () => {
    await setup();
    first();
    const scenes = screen.getByRole('complementary', { name: 'Scenes' });
    expect(
      within(scenes)
        .getAllByRole('listitem')
        .map((row) => row.getAttribute('aria-label')),
    ).toEqual(['Scene 1', 'Scene 2']);
    const length = screen.getByRole('textbox', { name: 'Length (bars)' });
    expect(length.closest('.arrange-head')).not.toBeNull();
    expect(
      length.compareDocumentPosition(
        screen.getByRole('group', { name: /^Ruler/ }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows one track per surface under its output, and drops a scene on the snapped bar', async () => {
    const { store } = await setup();
    first();
    expect(
      screen.getByRole('heading', { name: 'Output 1' }),
    ).toBeInTheDocument();
    expect(track('Surface 1')).toBeInTheDocument();
    expect(track('Surface 2')).toBeInTheDocument();
    drag('Scene 2', 'Surface 1', 330);
    const [clip] = store.getState().project.arrangements[0]!.clips;
    expect(clip).toMatchObject({ start: 32, length: 16, scene: id(0xa0) });
    expect(
      within(track('Surface 1')).getByRole('button', { name: 'Clip Scene 2' }),
    ).toBeInTheDocument();
  });

  it('opens no tab for a selected clip: the column keeps Show and Health', async () => {
    await setup();
    first();
    drag('Scene 1', 'Surface 1', 0);
    fireEvent.pointerDown(
      within(track('Surface 1')).getByRole('button', { name: 'Clip Scene 1' }),
      { button: 0, pointerId: 1 },
    );
    expect(
      within(screen.getByRole('tablist', { name: 'Run tabs' })).getAllByRole(
        'tab',
      ),
    ).toHaveLength(2);
    expect(screen.getByRole('tab', { name: 'Show' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('deletes the selected clip with Delete', async () => {
    const { store } = await setup();
    first();
    drag('Scene 1', 'Surface 2', 0);
    const clip = within(track('Surface 2')).getByRole('button', {
      name: 'Clip Scene 1',
    });
    fireEvent.pointerDown(clip, { button: 0, pointerId: 1 });
    fireEvent.keyDown(clip, { key: 'Delete' });
    expect(store.getState().project.arrangements[0]!.clips).toEqual([]);
  });

  it('counts in seconds: times convert at the tempo, Snap follows', async () => {
    const { store } = await setup();
    first();
    drag('Scene 1', 'Surface 1', 40);
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Time' })).getByRole('button', {
        name: 'Seconds',
      }),
    );
    const arrangement = store.getState().project.arrangements[0]!;
    expect(arrangement).toMatchObject({ unit: 'seconds', length: 32 });
    expect(arrangement.clips[0]).toMatchObject({ start: 2, length: 8 });
    expect(
      within(screen.getByRole('group', { name: 'Snap' }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['10 s', '1 s', '1/2 s', '1/10 s']);
    expect(screen.getByRole('textbox', { name: 'Length (s)' })).toHaveValue(
      '32',
    );
  });

  it('keeps the arrangement’s own settings and actions for Off Air', async () => {
    const { run } = await setup();
    first();
    act(() => {
      run.setOnAir(true);
    });
    unlockTo('Arrangement');
    const actions = screen.getByRole('group', {
      name: 'Actions for Arrangement 1',
    });
    expect(
      within(actions).getByRole('button', { name: 'Rename' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      within(screen.getByRole('group', { name: 'Time' })).getByRole('button', {
        name: 'Seconds',
      }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByRole('button', { name: 'Add arrangement' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('playing arrangements in Run', () => {
  const arranged = async () => {
    const made = await setup();
    const { store, surface1 } = made;
    act(() => {
      store.commit(setLaunchTiming('immediate'));
      store.commit(addArrangement(id(0xe1)));
      store.commit(
        dropClips(
          id(0xe1),
          {
            surfaces: [surface1],
            scene: id(0xa0),
            start: 0,
          },
          () => id(0xe2),
        ),
      );
    });
    return made;
  };
  const arrangementPad = () =>
    within(screen.getByRole('region', { name: 'Arrangements' })).getByRole(
      'button',
      { name: 'Play Arrangement 1' },
    );

  it('shows a pad per arrangement with its length and end; a press plays it, again stops it', async () => {
    const { run, at, shown, one } = await arranged();
    openTab('Show');
    expect(arrangementPad()).toHaveTextContent('Arrangement 116 bars · Loop');
    const region = screen.getByRole('region', { name: 'Arrangements' });
    expect(region.querySelector('.hint')).toBeNull();
    fireEvent.click(arrangementPad());
    at(0);
    expect(arrangementPad()).toHaveAttribute('aria-pressed', 'true');
    expect(shown()[0]).toBe(id(0xa0));
    expect(region.querySelector('.hint')).toBeNull();
    fireEvent.click(arrangementPad());
    expect(run.arrangements.state.getState().playing).toBeUndefined();
    expect(arrangementPad()).toHaveAttribute('aria-pressed', 'false');
    expect(shown()[0]).not.toBe(one);
  });

  it('says where it plays, on display frames; waiting, its countdown', async () => {
    const { store, at } = await arranged();
    act(() => {
      store.commit(setLaunchTiming('bar'));
    });
    openTab('Show');
    at(1);
    fireEvent.click(arrangementPad());
    expect(arrangementPad()).toHaveTextContent('Next bar · in 3 beats');
    expect(arrangementPad()).toHaveClass('waiting');
    at(2);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    expect(arrangementPad()).toHaveTextContent('Next bar · in 2 beats');
    at(9);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(arrangementPad()).toHaveTextContent('Bar 2 of 16');
  });

  it('draws the playhead in the Timeline view while it plays', async () => {
    const { at } = await arranged();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    at(4);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const line = document.querySelector<HTMLElement>('.arrange-head .playhead');
    expect(line?.hidden).toBe(false);
    expect(line?.style.transform).toBe('translateX(40px)');
  });

  it('plays from the cursor with Play in the Timeline view', async () => {
    const { run } = await arranged();
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).toHaveAttribute('data-tip', 'Play from the cursor');
    fireEvent.click(play);
    expect(run.arrangements.state.getState().playing).toMatchObject({
      id: id(0xe1),
      from: 0,
    });
    expect(screen.getByRole('button', { name: 'Playing' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('has no Arrangements section with no arrangement', async () => {
    await setup();
    expect(screen.queryByRole('region', { name: 'Arrangements' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Show presets' })).toBeVisible();
  });

  it('can be bound: a key plays the arrangement and stops it', async () => {
    const { key, run, store } = await setup({ controls: true });
    act(() => {
      store.commit(addArrangement(id(0xe1)));
    });
    bindKey(key, 'KeyP', 'Play Arrangement 1', () => {
      fireEvent.click(
        bindButton('Pad actions for Arrangement 1', 'Arrangement 1'),
      );
    });
    key('KeyP');
    key('KeyP', false);
    expect(run.arrangements.state.getState().playing?.id).toBe(id(0xe1));
    key('KeyP');
    key('KeyP', false);
    expect(run.arrangements.state.getState().playing).toBeUndefined();
  });
});

describe('arrangements On Air', () => {
  it('open protected; live editing on one, after a confirmation, takes clip changes; Review reverts them', async () => {
    const { run, store, surface1 } = await setup();
    act(() => {
      store.commit(addArrangement(id(0xe1)));
    });
    act(() => {
      run.setOnAir(true);
      run.setEditing('enabled');
    });
    expect(
      screen.getByText(
        'On Air: arrangements are protected. Enable live editing on one to change it.',
      ),
    ).toBeInTheDocument();
    const drop = () => {
      let done: { ok: boolean } = { ok: false };
      act(() => {
        done = store.commit(
          dropClips(
            id(0xe1),
            {
              surfaces: [surface1],
              scene: id(0xa0),
              start: 0,
            },
            () => id(0xe2),
          ),
        );
      });
      return done;
    };
    expect(drop().ok).toBe(false);

    fireEvent.click(
      screen.getByRole('button', { name: 'Enable live editing' }),
    );
    const ask = screen.getByRole('dialog', {
      name: 'Live editing on Arrangement 1',
    });
    fireEvent.click(
      within(ask).getByRole('button', { name: 'Enable live editing' }),
    );
    expect(run.getState().liveArrange).toBe(id(0xe1));
    expect(screen.getByText('LIVE EDIT')).toBeInTheDocument();
    expect(document.querySelector('.arrange-protected')).toBeNull();
    expect(drop().ok).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'Review live changes' }),
    );
    const review = screen.getByRole('dialog', { name: 'Live changes' });
    expect(review).toHaveTextContent('Add clip');
    fireEvent.click(
      within(review).getByRole('button', {
        name: 'Revert all session changes',
      }),
    );
    expect(store.getState().project.arrangements[0]!.clips).toEqual([]);
    fireEvent.click(within(review).getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: 'Lock arrangement' }));
    expect(run.getState().liveArrange).toBeUndefined();
    expect(document.querySelector('.arrange-protected')).not.toBeNull();
  });

  it('ends live editing Off Air', async () => {
    const { run, store } = await setup();
    act(() => {
      store.commit(addArrangement(id(0xe1)));
    });
    act(() => {
      run.setOnAir(true);
      run.setLiveArrange(id(0xe1));
    });
    act(() => {
      run.setLiveArrange(id(0xe1));
      run.setOnAir(false);
    });
    expect(run.getState().liveArrange).toBeUndefined();
    act(() => {
      run.setLiveArrange(id(0xe1));
    });
    expect(run.getState().liveArrange).toBeUndefined();
  });
});

describe('Preset mode in Run', () => {
  const frame = () => screen.getByRole('region', { name: 'Show preset' });
  const view = (name: string) =>
    within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
      name,
    });
  const tabs = () =>
    within(screen.getByRole('tablist', { name: 'Show presets' })).getAllByRole(
      'tab',
    );
  const scene = (name: string) => within(frame()).getByRole('button', { name });
  const sized = () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(
          private readonly report: (
            entries: { contentRect: DOMRectReadOnly }[],
          ) => void,
        ) {}
        observe() {
          this.report([
            { contentRect: { width: 800, height: 240 } as DOMRectReadOnly },
          ]);
        }
        disconnect() {
          return undefined;
        }
      },
    );
  };

  it('opens on Arrangement; the switch then the fold button end the tab line; Preset starts with one add button, the stage still on top', async () => {
    await setup();
    expect(view('Arrangement')).toHaveAttribute('aria-pressed', 'true');
    const line = document.querySelector('.run-tabs-line')!;
    expect([...line.children].slice(-2)).toEqual([
      screen.getByRole('group', { name: 'View' }),
      screen.getAllByRole('button', { name: 'Show and Health' })[0],
    ]);
    fireEvent.click(view('Preset'));
    expect(view('Preset')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('tablist', { name: 'Arrangements' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Arrangement' })).toBeNull();
    expect(
      screen.getByRole('tablist', { name: 'Show presets' }),
    ).toBeInTheDocument();
    expect(frame()).toHaveTextContent('No preset yet.+ Preset');
    expect(
      screen
        .getByRole('separator', { name: 'Stage height' })
        .compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(view('Arrangement'));
    expect(screen.queryByRole('region', { name: 'Show preset' })).toBeNull();
  });

  it('has one tab per preset: a new one opens, a click opens another; a tab never recalls', async () => {
    const { run } = await withPreset();
    addPreset();
    expect(tabs().map((tab) => tab.textContent)).toEqual([
      'Preset 1',
      'Preset 2',
    ]);
    expect(tabs()[1]).toHaveAttribute('aria-selected', 'true');
    expect(
      within(frame()).getByRole('group', { name: 'Actions for Preset 2' }),
    ).toBeInTheDocument();
    fireEvent.click(tabs()[0]!);
    expect(tabs()[0]).toHaveAttribute('aria-selected', 'true');
    expect(
      within(frame()).getByRole('group', { name: 'Actions for Preset 1' }),
    ).toBeInTheDocument();
    expect(run.getState().pending).toEqual([]);
    expect(run.getState().lastPreset).toBeUndefined();
  });

  it('opens the next preset left when the open one is deleted', async () => {
    const { presets: saved } = await withPreset();
    act_('Preset 1', 'Duplicate');
    fireEvent.click(tabs()[1]!);
    const remove = groupAction(frame(), 'Actions for Preset 1 copy', 'Delete');
    fireEvent.click(remove);
    fireEvent.click(remove);
    expect(saved().map((preset) => preset.name)).toEqual(['Preset 1']);
    expect(tabs()[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('lists each output with its surfaces, every scene then Off on one line, the preset’s pressed in; a click changes it in one step', async () => {
    const { store, presets: saved, surface2 } = await withPreset();
    expect(
      within(frame()).getByRole('heading', { name: 'Output 1' }),
    ).toBeInTheDocument();
    const rows = [...frame().querySelectorAll('.preset-surface')];
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Surface 1',
      'Surface 2',
    ]);
    const first = within(rows[0] as HTMLElement).getAllByRole('button');
    expect(first.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Scene 1 on Surface 1',
      'Scene 2 on Surface 1',
      'Off on Surface 1',
    ]);
    expect(first.map((button) => button.textContent)).toEqual([
      'Scene 1',
      'Scene 2',
      'Off',
    ]);
    expect(
      first.map((button) => button.querySelector('.preset-picture') !== null),
    ).toEqual([true, true, false]);
    expect(first.map((button) => button.parentElement?.className)).toEqual([
      'preset-cell edge-t edge-b edge-l',
      'preset-cell edge-t edge-b',
      'preset-cell edge-t edge-r edge-b',
    ]);
    expect(first[2]).toHaveClass('preset-off');
    expect(first[0]).not.toHaveClass('preset-off');
    expect(
      first.map((button) =>
        [...button.querySelectorAll('.clip-side')].map((side) =>
          side.getAttribute('data-tip'),
        ),
      ),
    ).toEqual([['Start: Cut'], [], []]);
    expect(scene('Off on Surface 2').querySelector('.clip-side')).toBeNull();
    act(() => {
      store.commit(setTransition('start', { kind: 'crossfade', beats: 2 }));
    });
    expect(first[0]!.querySelector('.clip-side')).toHaveAttribute(
      'data-tip',
      'Start: Crossfade',
    );
    expect(first[0]!.querySelector('.clip-side')).not.toHaveClass('own');
    expect(first.map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect(scene('Off on Surface 2')).toHaveAttribute('aria-pressed', 'true');
    const steps = store.getState().undoStack.length;
    fireEvent.click(scene('Scene 2 on Surface 2'));
    expect(saved()[0]!.surfaces[1]).toEqual({ id: surface2, scene: id(0xa0) });
    expect(scene('Scene 2 on Surface 2')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(scene('Off on Surface 2')).toHaveAttribute('aria-pressed', 'false');
    expect(store.getState().undoStack).toHaveLength(steps + 1);
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.scene');
  });

  it('shows a change to the preset in use at once, whatever the launch timing; Undo puts the scene back', async () => {
    const { store, run, shown, one, presets: saved } = await withPreset();
    fireEvent.click(scene('Off on Surface 1'));
    expect(shown()).toEqual([one, null]);
    act(() => {
      store.undo();
      run.recall(saved()[0]!.id, 'immediate');
    });
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(scene('Scene 2 on Surface 1'));
    expect(shown()).toEqual([id(0xa0), null]);
    expect(run.getState().pending).toEqual([]);
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true');
    act(() => {
      store.undo();
    });
    expect(shown()).toEqual([one, null]);
    expect(pad('Preset 1')).toHaveAttribute('aria-pressed', 'true');
  });

  it('includes outputs with check boxes; a cleared output’s rows are dimmed and wait; the last one stays', async () => {
    const view = await setup();
    act(() => {
      view.store.commit(addOutput(id(0x93), id(0x94)));
    });
    addPreset();
    const preset = () => view.store.getState().project.showPresets[0]!;
    const outputs = () =>
      within(
        within(frame()).getByRole('group', { name: 'Outputs' }),
      ).getAllByRole('checkbox');
    expect(outputs().map((box) => (box as HTMLInputElement).checked)).toEqual([
      true,
      true,
    ]);
    expect(outputs().every((box) => !(box as HTMLInputElement).disabled)).toBe(
      true,
    );
    expect(frame().querySelector('.left-out')).toBeNull();
    fireEvent.click(outputs()[1]!);
    expect(preset().destinations).toEqual([view.output]);
    expect(preset().surfaces.map((entry) => entry.id)).toEqual([
      view.surface1,
      view.surface2,
    ]);
    expect(view.store.getState().undoStack.at(-1)?.label).toBe('preset.output');
    const out = frame().querySelector<HTMLElement>('.left-out')!;
    expect(within(out).getByRole('heading')).toHaveTextContent('Output 2');
    const waiting = within(out).getAllByRole('button');
    expect(
      waiting.every((b) => b.getAttribute('aria-disabled') === 'true'),
    ).toBe(true);
    expect(
      waiting.every((b) => b.getAttribute('aria-pressed') === 'false'),
    ).toBe(true);
    fireEvent.click(waiting[0]!);
    expect(preset().surfaces).toHaveLength(2);
    expect(outputs()[0]).toBeDisabled();
    fireEvent.click(outputs()[1]!);
    expect(preset().destinations).toEqual([view.output, id(0x93)]);
    expect(preset().surfaces.at(-1)).toEqual({ id: id(0x94), scene: null });
    expect(frame().querySelector('.left-out')).toBeNull();
    expect(outputs()[0]).not.toBeDisabled();
  });

  it('says how many manual values are stored; clearing the box drops them', async () => {
    const { store, presets: saved } = await withPreset();
    const box = () =>
      within(frame()).getByRole('checkbox', { name: 'Live controller values' });
    expect(box()).not.toBeChecked();
    expect(box()).toBeDisabled();
    expect(frame()).toHaveTextContent('None stored');
    const layer = store.getState().project.scenes[0]!.layers[0]!.id;
    act(() => {
      store.commit(
        updatePreset(saved()[0]!.id, {
          destinations: saved()[0]!.destinations,
          surfaces: saved()[0]!.surfaces,
          values: [
            { target: { kind: 'visibility', layer }, value: 1 },
            {
              target: { kind: 'setting', owner: layer, key: 'opacity' },
              value: 1,
            },
          ],
        }),
      );
    });
    expect(box()).toBeChecked();
    expect(frame()).toHaveTextContent('2 stored');
    act(() => {
      store.commit(
        updatePreset(saved()[0]!.id, {
          destinations: saved()[0]!.destinations,
          surfaces: saved()[0]!.surfaces,
          values: [{ target: { kind: 'visibility', layer }, value: 1 }],
        }),
      );
    });
    expect(box()).toBeChecked();
    expect(frame()).toHaveTextContent('1 stored');
    fireEvent.click(box());
    expect(saved()[0]!.values).toEqual([]);
    expect(store.getState().undoStack.at(-1)?.label).toBe('preset.values');
  });

  it('recalls from the toolbar at the launch timing; a second click cancels; it reads In use while it is', async () => {
    const { store, run, presets: saved } = await withPreset();
    const recall = () =>
      within(frame()).getByRole('button', { name: 'Recall' });
    expect(recall()).toHaveAttribute('aria-pressed', 'false');
    expect(recall()).toHaveAttribute('data-tip', 'Recall at the launch timing');
    fireEvent.click(recall());
    expect(run.getState().pending).toHaveLength(1);
    expect(recall()).toHaveClass('waiting');
    fireEvent.click(recall());
    expect(run.getState().pending).toEqual([]);
    expect(recall()).not.toHaveClass('waiting');
    act(() => {
      store.commit(setLaunchTiming('immediate'));
    });
    fireEvent.click(recall());
    expect(run.getState().lastPreset).toBe(saved()[0]!.id);
    expect(
      within(frame()).getByRole('button', { name: 'In use' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('can’t recall a preset whose surface is gone from the toolbar either', async () => {
    const { store, run } = await withPreset();
    act(() => {
      store.commit({
        label: 'preset.update',
        change(project) {
          project.showPresets[0]!.surfaces.push({ id: id(0xfe), scene: null });
        },
      });
    });
    const recall = within(frame()).getByRole('button', { name: 'Recall' });
    expect(recall).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(recall);
    expect(run.getState().pending).toEqual([]);
  });

  it('ends an arrangement’s live editing when it opens; a playing arrangement keeps playing', async () => {
    const { store, run } = await setup();
    act(() => {
      store.commit(addArrangement(id(0xe1)));
      run.arrangements.toggle(id(0xe1));
      run.setOnAir(true);
      run.setEditing('enabled');
      run.setLiveArrange(id(0xe1));
    });
    expect(run.getState().liveArrange).toBe(id(0xe1));
    fireEvent.click(view('Preset'));
    expect(run.getState().liveArrange).toBeUndefined();
    expect(run.arrangements.state.getState().playing?.id).toBe(id(0xe1));
  });

  it('shows the open preset’s scenes on the stage, stopped Off Air; what projects in Arrangement with none open', async () => {
    sized();
    const { services, surface1, surface2, one } = await withPreset();
    expect([...services.stageScenes!.getState()]).toEqual([
      [surface1, one],
      [surface2, null],
    ]);
    fireEvent.click(scene('Scene 2 on Surface 2'));
    expect([...services.stageScenes!.getState()]).toEqual([
      [surface1, one],
      [surface2, id(0xa0)],
    ]);
    fireEvent.click(view('Arrangement'));
    expect(services.stageScenes!.getState().size).toBe(0);
  });

  async function fromPad() {
    sized();
    const made = await withPreset();
    fireEvent.click(view('Arrangement'));
    fireEvent.click(pad('Preset 1'));
    expect(screen.getByRole('tab', { name: 'Preset 1' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const held = () => [...made.services.stageScenes!.getState()];
    return { ...made, held };
  }

  it('opened from its pad, the stage stays on what projects until a scene of the preset changes', async () => {
    const { held, surface1, surface2, one } = await fromPad();
    expect(held()).toEqual([]);
    fireEvent.click(scene('Scene 2 on Surface 2'));
    expect(held()).toEqual([
      [surface1, one],
      [surface2, id(0xa0)],
    ]);
  });

  it('opened from its pad, a click on another preset’s tab holds it on the stage, and the first one after it', async () => {
    const { held } = await fromPad();
    addPreset();
    fireEvent.click(view('Arrangement'));
    fireEvent.click(pad('Preset 1'));
    expect(held()).toEqual([]);
    fireEvent.click(screen.getByRole('tab', { name: 'Preset 2' }));
    expect(held()).toHaveLength(2);
    fireEvent.click(screen.getByRole('tab', { name: 'Preset 1' }));
    expect(held()).toHaveLength(2);
  });

  it('opened from its pad, Update and + hold the open preset on the stage', async () => {
    const { held } = await fromPad();
    pressGroupAction(document.body, 'Actions for Preset 1', 'Update');
    expect(held()).toHaveLength(2);
    fireEvent.click(pad('Preset 1'));
    expect(held()).toEqual([]);
    pressAddPreset();
    expect(held()).toHaveLength(2);
  });
});

describe('a pad of the Show tab opens its tab under the stage', () => {
  const selected = (name: string) =>
    screen.queryByRole('tab', { name, selected: true });
  const arrangementPad = (name: string) =>
    screen.getByRole('button', { name: `Play ${name}` });
  async function withBoth() {
    const made = await setup({ controls: true });
    addPreset();
    addPreset();
    act(() => {
      made.store.commit(addArrangement(id(0xe1)));
      made.store.commit(addArrangement(id(0xe2)));
    });
    fireEvent.click(
      within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
        name: 'Arrangement',
      }),
    );
    expect(selected('Arrangement 1')).not.toBeNull();
    return made;
  }

  it('Off Air with Editing Enabled: a pad runs and opens its tab, of its kind', async () => {
    const { run } = await withBoth();
    fireEvent.click(pad('Preset 2'));
    expect(selected('Preset 2')).not.toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Preset name' })).toBeNull();
    fireEvent.click(arrangementPad('Arrangement 2'));
    expect(run.arrangements.state.getState().playing?.id).toBe(id(0xe2));
    expect(selected('Arrangement 2')).not.toBeNull();
    expect(selected('Preset 2')).toBeNull();
  });

  it('On Air, a pad runs only', async () => {
    const { run } = await withBoth();
    act(() => {
      run.setOnAir(true);
      run.setEditing('enabled');
    });
    fireEvent.click(arrangementPad('Arrangement 2'));
    fireEvent.click(pad('Preset 2'));
    expect(run.arrangements.state.getState().playing?.id).toBe(id(0xe2));
    expect(selected('Arrangement 1')).not.toBeNull();
  });

  it('with Editing locked, a pad runs only: the view is the same once unlocked', async () => {
    const { run } = await withBoth();
    act(() => {
      run.setEditing('locked');
    });
    fireEvent.click(pad('Preset 2'));
    fireEvent.click(arrangementPad('Arrangement 2'));
    act(() => {
      run.setEditing('enabled');
    });
    expect(selected('Arrangement 1')).not.toBeNull();
  });

  it('a bound control and the Auto pad change no view', async () => {
    const { key, run, button } = await withBoth();
    bindKey(key, 'KeyP', 'Play Arrangement 2', () => {
      fireEvent.click(
        bindButton('Pad actions for Arrangement 2', 'Arrangement 2'),
      );
    });
    key('KeyP');
    key('KeyP', false);
    expect(run.arrangements.state.getState().playing?.id).toBe(id(0xe2));
    fireEvent.click(button('Auto'));
    expect(selected('Arrangement 1')).not.toBeNull();
  });
});
