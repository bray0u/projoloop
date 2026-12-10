import { createOscStore } from '../app/osc-store';
import { createRemoteStore } from '../app/remote-store';
import { byTip } from '../test-kit';
import { createTooltipsStore } from '../app/tooltips-store';
import { createRenderQualityStore } from '../app/render-quality-store';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { addBinding, addController } from '../../domain/binding-edits';
import { allTargets, newBinding, targetKey } from '../../domain/bindings';
import {
  KEYBOARD,
  type Binding,
  type BindingId,
  type Control,
  type ControllerId,
  type ControllerRef,
} from '../../domain/definitions/controls';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import {
  padModels,
  portChoices,
  removeBlocked,
  withInput,
  withOutput,
} from '../controllers/ControllerConnection';
import { createAudioRuntime } from '../audio/audio-runtime';
import { createGlobalClock } from '../audio/global-clock';
import { createStartStore } from '../app/start-store';
import { createThemeStore } from '../app/theme-store';
import { SettingsDialog } from './SettingsDialog';
import { createControlsRuntime } from '../controls/controls-runtime';
import type { OscStatus } from '../../domain/osc';
import { fakeDevices, fakeOsc, moved, pad } from '../controls/test-devices';
import {
  fakeCapturer,
  fakeStartApi,
  fakeThemeApi,
  newProject,
  quietPairingApi,
  chooseIn,
} from '../test-kit';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIDI = id(60) as ControllerId;
const PAD = id(61) as ControllerId;

const settle = () =>
  act(async () => {
    await Promise.resolve();
  });

interface Options {
  midi?: 'grant' | 'deny';
  onAir?: boolean;
  noGamepads?: boolean;
  osc?: OscStatus;
  before?: (context: Before) => void;
}

function world(options: Options) {
  const store = createProjectStore(newProject());
  const devices = fakeDevices({ midi: options.midi ?? 'grant' });
  if (options.noGamepads) devices.devices.gamepadAccess = false;
  const lives: unknown[] = [];
  const osc = fakeOsc(options.osc);
  const runtime = createControlsRuntime({
    store,
    api: quietPairingApi(),
    devices: devices.devices,
    client: { live: (live) => lives.push(live) },
    osc: osc.api,
  });
  const oscStore = createOscStore({
    ...osc.api,
    setOsc: () => osc.api.oscStatus(),
  });
  const project = () => store.getState().project;
  const spec = (key: string) =>
    allTargets(project()).find((entry) =>
      targetKey(entry.target).endsWith(key),
    )!;
  let next = 80;
  const bind = (
    controller: ControllerRef,
    control: Control,
    key: string,
    change: Partial<Binding> = {},
  ) => {
    const binding = {
      ...newBinding({
        id: id(next++) as BindingId,
        controller,
        control,
        spec: spec(key),
      }),
      ...change,
    };
    act(() => {
      store.commit(addBinding(binding));
    });
    return binding;
  };
  const withPad = () => {
    act(() => {
      store.commit(addController(PAD, 'gamepad', 'Pad'));
      devices.setPads([pad(0)]);
    });
    void runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
  };
  return {
    store,
    devices,
    runtime,
    project,
    bind,
    lives,
    withPad,
    osc,
    oscStore,
  };
}
type Before = ReturnType<typeof world>;

function open(options: Options = {}) {
  const context = world(options);
  const { store, runtime, oscStore } = context;
  options.before?.(context);
  let closed = 0;
  const shown: BindingId[] = [];
  const theme = createThemeStore(fakeThemeApi().api, document.documentElement);
  const start = createStartStore(fakeStartApi().api);
  const audio = createAudioRuntime({
    store,
    api: quietPairingApi(),
    capture: fakeCapturer().capture,
  });
  const clock = createGlobalClock({ store });
  const window = (onAir: boolean) => (
    <SettingsDialog
      section="controllers"
      remote={createRemoteStore()}
      osc={oscStore}
      onSection={() => undefined}
      onClose={() => {
        closed++;
      }}
      theme={theme}
      start={start}
      tooltips={createTooltipsStore()}
      quality={createRenderQualityStore()}
      project={{
        store,
        audio,
        clock,
        onAir,
        controls: {
          runtime,
          store,
          newId: sequentialIds(300),
          shownBinding: undefined,
          showBinding: (binding) => shown.push(binding),
        },
      }}
    />
  );
  const view = render(window(options.onAir ?? false));
  const dialog = () => screen.getByRole('dialog', { name: 'Settings' });
  const list = () =>
    within(dialog()).getByRole('list', { name: 'Controllers' });
  const region = (name: string | RegExp) =>
    within(dialog()).getByRole('region', { name });
  const line = (name: RegExp) => button(list(), name);
  const choose = (name: RegExp) => {
    fireEvent.click(line(name));
  };
  const lineNames = () =>
    within(list())
      .getAllByRole('button')
      .filter((entry) => entry.classList.contains('device-row'))
      .map((entry) => entry.textContent);
  const rows = (name: string | RegExp) =>
    within(region(name))
      .queryAllByRole('listitem')
      .map((row) => row.textContent);
  const labels = () => store.getState().undoStack.map((entry) => entry.label);
  const allowMidi = async () => {
    fireEvent.click(button(dialog(), 'Allow MIDI access'));
    await settle();
  };
  return {
    ...context,
    view,
    dialog,
    list,
    region,
    line,
    choose,
    lineNames,
    rows,
    labels,
    shown,
    allowMidi,
    setOnAir: (onAir: boolean) => {
      view.rerender(window(onAir));
    },
    closed: () => closed,
  };
}

const stateOf = (line: HTMLElement) => {
  const sign = within(line).getByRole('img');
  expect(sign).toHaveAttribute('data-tip', sign.getAttribute('aria-label'));
  return sign.getAttribute('aria-label');
};

const button = (scope: HTMLElement, name: string | RegExp) =>
  within(scope).getByRole('button', { name });

const KEY_A: Control = { type: 'key', code: 'KeyA' };
const cc = (number: number): Control => ({ type: 'cc', channel: 1, number });

describe('the window', () => {
  it('opens on All bindings with the keyboard listed, the keys on the shown line', () => {
    const { dialog, lineNames, line, region } = open();
    expect(dialog()).toHaveAttribute('aria-modal', 'true');
    expect(
      within(dialog()).getByText(
        'Press or move a control to see it light up here. Nothing in the show changes while this section is shown.',
      ),
    ).toBeVisible();
    expect(lineNames()).toEqual([
      'All bindings0',
      'Computer keyboard0●',
      'OSC0○',
    ]);
    expect(stateOf(line(/^All bindings/))).toBe('Every controller');
    expect(stateOf(line(/^Computer keyboard/))).toBe('Always available');
    expect(stateOf(line(/^OSC/))).toBe('Off');
    expect(line(/^All bindings/)).toHaveAttribute('aria-pressed', 'true');
    expect(button(dialog(), 'Controllers')).toHaveFocus();
    expect(
      within(dialog()).getByText(
        'A new controller appears in the list as soon as you press one of its buttons.',
      ),
    ).toBeVisible();
    expect(
      within(region('All bindings')).getByText('No bindings yet.'),
    ).toBeVisible();
    expect(
      within(region('All bindings')).getByText(
        'To add one: the Bind icon beside a setting, or Bind controls in Run',
      ),
    ).toBeVisible();
  });

  it('closes with Close, Escape, or a press outside', () => {
    const { dialog, closed } = open();
    fireEvent.click(button(dialog(), 'Close'));
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    fireEvent.mouseDown(dialog().parentElement!);
    expect(closed()).toBe(3);
  });

  it('opens on the first controller, and says each line’s bindings in words', () => {
    const { line, region } = open({
      before: ({ store, bind }) => {
        store.commit(addController(MIDI, 'midi', 'Pads'));
        bind(KEYBOARD, KEY_A, '/visible');
      },
    });
    expect(line(/^Pads/)).toHaveAttribute('aria-pressed', 'true');
    expect(region('Bindings of Pads')).toBeVisible();
    expect(within(line(/^Pads/)).getByText('0')).toHaveAttribute(
      'data-tip',
      '0 bindings',
    );
    expect(within(line(/^Computer keyboard/)).getByText('1')).toHaveAttribute(
      'data-tip',
      '1 binding',
    );
  });

  it('says where game controllers are not available', () => {
    const { dialog } = open({ noGamepads: true });
    expect(
      within(dialog()).getByText(
        'Game controllers are not available on this computer.',
      ),
    ).toBeVisible();
  });

  it('says why MIDI access is needed, and offers to ask again after a refusal', async () => {
    const { dialog, allowMidi } = open({ midi: 'deny' });
    expect(
      within(dialog()).getByText(/Projoloop needs MIDI access/),
    ).toBeVisible();
    await allowMidi();
    expect(
      within(dialog()).getByText('MIDI access was refused.'),
    ).toBeVisible();
    expect(button(dialog(), 'Ask for MIDI access again')).toBeVisible();
  });
});

describe('the OSC line', () => {
  const listening: OscStatus = {
    on: true,
    port: 8000,
    state: 'listening',
    address: '192.168.1.20',
  };

  it('shows the newest message while OSC listens, and no switch', async () => {
    const { choose, dialog, osc } = open({ osc: listening });
    await settle();
    choose(/^OSC/);
    expect(within(dialog()).getByText('None yet')).toBeVisible();
    act(() => {
      osc.send('/first', 0.25);
      osc.send('/second', 0.5);
      osc.send('/third', 0.75);
    });
    expect(within(dialog()).getByText('/third · 0.75')).toBeVisible();
    expect(within(dialog()).queryByText('/second · 0.50')).toBeNull();
    expect(
      within(dialog()).queryByRole('group', { name: 'Listen for OSC' }),
    ).toBeNull();
  });

  it('opens On Air with no message yet', async () => {
    const { choose, dialog } = open({ osc: listening, onAir: true });
    await settle();
    choose(/^OSC/);
    expect(within(dialog()).getByText('None yet')).toBeVisible();
  });

  it('says where to turn it on while it is off', async () => {
    const { choose, dialog } = open();
    await settle();
    choose(/^OSC/);
    expect(
      within(dialog()).getByText('Off: turn it on in Settings > Remote.'),
    ).toBeVisible();
  });
});

describe('controls while the window is open', () => {
  it('Off Air they light up here and drive nothing; closing gives them back', () => {
    const { runtime, devices, lives, view, choose, rows } = open({
      before: ({ bind }) => {
        bind(KEYBOARD, KEY_A, '/visible');
      },
    });
    expect(runtime.state.getState().listenOnly).toBe(true);
    choose(/^Computer keyboard/);
    const before = lives.length;
    act(() => {
      devices.key('KeyA');
    });
    expect(lives).toHaveLength(before);
    const row = within(
      screen.getByRole('region', { name: 'Bindings of Computer keyboard' }),
    ).getByRole('listitem');
    expect(row).toHaveClass('on');
    act(() => {
      devices.key('KeyA', false);
    });
    expect(row).not.toHaveClass('on');
    expect(rows('Bindings of Computer keyboard')).toHaveLength(1);
    view.unmount();
    expect(runtime.state.getState().listenOnly).toBe(false);
    expect(runtime.state.getState().test).toBeUndefined();
    act(() => {
      devices.key('KeyA');
    });
    expect(lives.length).toBeGreaterThan(before);
  });

  it('On Air they keep driving the show, and the window says so', () => {
    const { runtime, devices, lives, dialog, region, choose, setOnAir } = open({
      onAir: true,
      before: ({ bind }) => {
        bind(KEYBOARD, KEY_A, '/visible');
      },
    });
    expect(runtime.state.getState().listenOnly).toBe(false);
    expect(
      within(dialog()).getByText(
        'Press or move a control to see it light up here. On Air: controls keep driving the show, and changes here wait until Off Air.',
      ),
    ).toBeVisible();
    choose(/^Computer keyboard/);
    const before = lives.length;
    act(() => {
      devices.key('KeyA');
    });
    expect(lives.length).toBeGreaterThan(before);
    expect(
      within(region('Bindings of Computer keyboard')).getByRole('listitem'),
    ).toHaveClass('on');
    setOnAir(false);
    expect(runtime.state.getState().listenOnly).toBe(true);
    setOnAir(true);
    expect(runtime.state.getState().listenOnly).toBe(false);
  });

  it('ends a Learn left listening behind it', () => {
    const { runtime } = open({
      before: ({ runtime: early }) => {
        early.startLearn();
      },
    });
    expect(runtime.state.getState().learn).toBeUndefined();
  });
});

describe('a new device', () => {
  it('does not take the shown line when it appears: All bindings stays shown', async () => {
    const { devices, line, allowMidi } = open();
    await allowMidi();
    expect(line(/^All bindings/)).toHaveAttribute('aria-pressed', 'true');
    act(() => {
      devices.plugInput('in', 'Launchpad');
    });
    expect(line(/^Launchpad/)).toHaveAttribute('aria-pressed', 'false');
    expect(line(/^All bindings/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('is listed as New with its touched controls, and joins the project only by a binding', async () => {
    const {
      region,
      devices,
      project,
      line,
      dialog,
      allowMidi,
      choose,
      labels,
    } = open();
    await allowMidi();
    act(() => {
      devices.plugInput('in', 'Launchpad');
    });
    expect(line(/^Launchpad/)).toHaveTextContent('Launchpad0●');
    expect(stateOf(line(/^Launchpad/))).toBe('New');
    choose(/^Launchpad/);
    expect(
      within(dialog()).getByText(
        'Not in the project yet: joins when you bind one of its controls',
      ),
    ).toBeVisible();
    expect(
      within(dialog()).getByText(/Touch a pad, knob, or fader/),
    ).toBeVisible();
    expect(
      within(dialog()).queryByRole('button', { name: /Connection|Dead zones/ }),
    ).toBeNull();
    act(() => {
      devices.midi('in', [0x90, 36, 100]);
      devices.midi('in', [0xb0, 7, 64]);
      devices.midi('in', [0xe0, 0, 96]);
    });
    const picture = within(dialog()).getByRole('group', {
      name: 'Controls of the MIDI controller',
    });
    expect(within(picture).getByText('Pads and keys')).toBeInTheDocument();
    expect(within(picture).getByText('Knobs and faders')).toBeInTheDocument();
    expect(byTip(picture, 'Note C2 (36), channel 1: not bound')).toHaveClass(
      'midi-pad',
      'on',
    );
    expect(byTip(picture, 'CC 7, channel 1: not bound')).toHaveClass(
      'midi-dial',
    );
    expect(byTip(picture, 'Pitch bend, channel 1: not bound')).toHaveClass(
      'midi-bend',
    );
    expect(within(picture).queryByRole('button')).toBeNull();
    expect(region('Bindings of Launchpad')).toHaveTextContent(
      'No bindings yet.',
    );
    expect(project().controllers).toEqual([]);
    expect(labels()).toEqual([]);
  });
});

describe('a controller’s connection', () => {
  it('starts open for a controller that is not paired, and pairs its ports', async () => {
    const { region, devices, runtime, dialog, line, allowMidi } = open({
      before: ({ store }) => {
        store.commit(addController(MIDI, 'midi', 'Pads'));
      },
    });
    expect(line(/^Pads/)).toHaveTextContent('Pads0○');
    expect(stateOf(line(/^Pads/))).toBe('Not paired');
    expect(
      within(dialog()).getByText(
        'Pads is not paired with a device on this computer: choose one under Connection.',
      ),
    ).toHaveClass('problem');
    expect(button(dialog(), 'Hide connection')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await allowMidi();
    act(() => {
      devices.plugInput('in', 'Pads In');
      devices.plugOutput('out', 'Pads Out');
    });
    const connection = () => region('Connection');
    expect(
      within(connection()).getByRole('combobox', { name: 'Output port' }),
    ).toBeDisabled();
    chooseIn(
      within(connection()).getByRole('combobox', { name: 'Input port' }),
      'in',
    );
    await settle();
    expect(runtime.state.getState().pairings[MIDI]).toMatchObject({
      input: { id: 'in' },
    });
    chooseIn(
      within(connection()).getByRole('combobox', { name: 'Output port' }),
      'out',
    );
    await settle();
    expect(runtime.state.getState().pairings[MIDI]).toMatchObject({
      output: { id: 'out', name: 'Pads Out' },
    });
    expect(line(/^Pads/)).toHaveTextContent('Pads0●');
    expect(stateOf(line(/^Pads/))).toBe('Connected');
    expect(connection()).toHaveTextContent('DeviceConnectedAccessOpen');
    expect(connection()).toHaveTextContent('PermissionGranted');
    expect(connection()).toHaveTextContent('Last inputNone yet');
    expect(within(dialog()).queryByText(/is not paired/)).toBeNull();
    act(() => {
      devices.unplug('in');
    });
    expect(
      within(connection()).getByRole('combobox', { name: 'Input port' }),
    ).toHaveTextContent('Pads In (not connected now)');
    expect(line(/^Pads/)).toHaveTextContent('Pads0○');
    expect(stateOf(line(/^Pads/))).toBe('Not connected');
    expect(
      within(dialog()).getByText(
        'Pads is not connected: its bindings will not respond until it is plugged in.',
      ),
    ).toBeVisible();
    expect(connection()).toHaveTextContent('DeviceNot connectedAccessClosed');
    fireEvent.click(button(dialog(), 'Hide connection'));
    expect(
      within(dialog()).queryByRole('region', { name: 'Connection' }),
    ).toBeNull();
    fireEvent.click(button(dialog(), 'Connection…'));
    expect(connection()).toBeVisible();
  });

  it('stays closed for a connected controller, one block open at a time', () => {
    const { dialog, region } = open({
      before: ({ withPad }) => {
        withPad();
      },
    });
    const closed = (name: string) => {
      expect(within(dialog()).queryByRole('region', { name })).toBeNull();
    };
    expect(button(dialog(), 'Connection…')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    closed('Connection');
    closed('Dead zones');
    fireEvent.click(button(dialog(), 'Dead zones…'));
    expect(region('Dead zones')).toBeVisible();
    fireEvent.click(button(dialog(), 'Connection…'));
    expect(region('Connection')).toBeVisible();
    closed('Dead zones');
    expect(button(dialog(), 'Dead zones…')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('tests the shown controller once while the list is built again around it', async () => {
    const tests: unknown[] = [];
    const { store } = open({
      before: ({ withPad, runtime }) => {
        withPad();
        const start = runtime.startTest.bind(runtime);
        runtime.startTest = (device) => {
          tests.push(device);
          start(device);
        };
      },
    });
    await settle();
    expect(tests).toHaveLength(1);
    act(() => {
      store.commit(addController(MIDI, 'midi', 'Pads'));
    });
    await settle();
    expect(tests).toHaveLength(1);
  });

  it('renames a controller, and removes it with its bindings after asking', () => {
    const { region, project, bind, dialog, line } = open({
      before: ({ store }) => {
        store.commit(addController(MIDI, 'midi', 'Pads'));
      },
    });
    const name = within(region('Connection')).getByRole('textbox', {
      name: 'Name',
    });
    fireEvent.change(name, { target: { value: 'Grid' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(project().controllers[0]!.name).toBe('Grid');
    const binding = bind(MIDI, cc(1), '/opacity');
    const remove = () => button(region('Connection'), 'Delete controller');
    expect(remove()).toHaveAttribute('aria-disabled', 'false');
    expect(remove()).not.toHaveAccessibleDescription();
    fireEvent.click(remove());
    const question = () => screen.getByRole('dialog', { name: 'Remove Grid?' });
    expect(question()).toHaveTextContent(
      'Removes the controller and its 1 binding.',
    );
    expect(question().querySelector('li')).toBeNull();
    fireEvent.click(within(question()).getByRole('button', { name: 'Cancel' }));
    expect(project().controllers).toHaveLength(1);
    fireEvent.click(remove());
    fireEvent.click(
      within(question()).getByRole('button', { name: 'Delete controller' }),
    );
    expect(project().controllers).toEqual([]);
    expect(project().bindings.some((entry) => entry.id === binding.id)).toBe(
      false,
    );
    expect(line(/^All bindings/)).toHaveAttribute('aria-pressed', 'true');
    expect(region('All bindings')).toBeVisible();
    expect(
      within(dialog()).queryByRole('region', { name: 'Connection' }),
    ).toBeNull();
  });

  it('asks which one when two game controllers of the paired model are connected', async () => {
    const { region, devices, runtime, dialog, line } = open({
      before: ({ store, devices: early }) => {
        store.commit(addController(PAD, 'gamepad', 'Pad'));
        early.setPads([pad(0), pad(1)]);
      },
    });
    const model = () =>
      within(region('Connection')).getByRole('combobox', {
        name: 'Game controller',
      });
    chooseIn(model(), 'Xbox Controller');
    await settle();
    expect(line(/^Pad/)).toHaveTextContent('Pad0!');
    expect(stateOf(line(/^Pad/))).toBe('Choose which one');
    expect(
      within(dialog()).getByText(
        'Two controllers like Pad are connected: choose which one under Connection.',
      ),
    ).toBeVisible();
    const which = within(region('Connection')).getByRole('combobox', {
      name: 'Which one',
    });
    chooseIn(which, '1');
    expect(runtime.state.getState().slots[PAD]).toBe(1);
    expect(
      within(region('Connection')).queryByRole('combobox', {
        name: 'Which one',
      }),
    ).toBeNull();
    chooseIn(model(), '');
    await settle();
    expect(runtime.state.getState().pairings[PAD]).toBeUndefined();
    act(() => {
      devices.setPads([]);
    });
    expect(
      within(region('Connection')).getByText(
        'Press a controller button to connect',
      ),
    ).toBeVisible();
  });

  it('lists ports and models to choose from, the paired one kept when it is gone', () => {
    const ports = [
      { id: 'a', name: 'A', connected: true },
      { id: 'b', name: 'B', connected: false },
    ];
    expect(portChoices(ports, { id: 'a', name: 'A' })).toEqual([
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B (not connected now)' },
    ]);
    expect(portChoices(ports, { id: 'c', name: 'C' }).at(-1)).toEqual({
      id: 'c',
      name: 'C (not connected now)',
    });
    expect(portChoices(ports, null)).toHaveLength(2);
    expect(withInput(undefined, null)).toBeNull();
    expect(withInput({ id: 'a', name: 'A' }, null)).toEqual({
      kind: 'midi',
      input: { id: 'a', name: 'A' },
      output: null,
    });
    const midi = withInput({ id: 'a', name: 'A' }, null);
    expect(withOutput(undefined, { id: 'o', name: 'O' })).toBeNull();
    expect(withOutput(midi as never, { id: 'o', name: 'O' })).toMatchObject({
      output: { id: 'o', name: 'O' },
    });
    expect(withOutput(midi as never, undefined)).toMatchObject({
      output: null,
    });
    const pads = { pads: [{ slot: 0, model: 'X', standard: true }] };
    expect(padModels(pads, undefined)).toEqual([{ id: 'X', name: 'X' }]);
    expect(padModels(pads, 'Y').map((entry) => entry.id)).toEqual(['X', 'Y']);
    expect(padModels(pads, 'X')).toHaveLength(1);
  });

  it('says why a controller can’t be removed', () => {
    expect(removeBlocked(false)).toBeUndefined();
    expect(removeBlocked(true)).toBe(
      'Off Air only: leave On Air to change this.',
    );
  });
});

describe('dead zones', () => {
  it('sit behind Dead zones…, as sliders: one drag is one Undo step', () => {
    const { region, dialog, store, labels } = open({
      before: ({ withPad }) => {
        withPad();
      },
    });
    fireEvent.click(button(dialog(), 'Dead zones…'));
    expect(button(dialog(), 'Hide dead zones')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const zones = region('Dead zones');
    const slider = (name: string) =>
      within(zones).getByRole('slider', { name: `${name} (%)` });
    const typed = (name: string) =>
      within(zones).getByRole('textbox', { name: `${name} (%)` });
    expect(within(zones).getAllByRole('slider')).toHaveLength(4);
    expect(slider('Left trigger')).toHaveValue('5');
    expect(slider('Right stick')).toHaveValue('15');
    expect(slider('Left stick')).toHaveAttribute('max', '50');
    fireEvent.change(slider('Left stick'), { target: { value: '20' } });
    fireEvent.change(slider('Left stick'), { target: { value: '30' } });
    fireEvent.pointerUp(slider('Left stick'));
    expect(store.getState().project.controllers[0]?.deadZones).toEqual([
      { type: 'axis', index: 0, zone: 0.3 },
      { type: 'axis', index: 1, zone: 0.3 },
    ]);
    expect(labels()).toEqual(['controller.add', 'controller.deadzone']);
    fireEvent.change(typed('Right trigger'), { target: { value: '80' } });
    fireEvent.keyDown(typed('Right trigger'), { key: 'Enter' });
    expect(within(zones).getByText('From 0 to 50.')).toBeVisible();
    fireEvent.click(button(dialog(), 'Hide dead zones'));
    expect(
      within(dialog()).queryByRole('region', { name: 'Dead zones' }),
    ).toBeNull();
  });

  it('are offered per axis for another game controller, once an axis shows', () => {
    const { region, dialog, devices, bind } = open({
      before: ({ store, devices: early, runtime }) => {
        store.commit(addController(PAD, 'gamepad', 'Odd'));
        early.setPads([{ ...pad(0), mapping: '' }]);
        void runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
      },
    });
    fireEvent.click(button(dialog(), 'Dead zones…'));
    expect(
      within(region('Dead zones')).getByText(
        'Move a stick to set its dead zone.',
      ),
    ).toBeVisible();
    bind(PAD, { type: 'axis', index: 2 }, '/opacity');
    act(() => {
      devices.setPads([moved({ ...pad(0), mapping: '' }, { axis: [0, 1] })]);
      devices.frame(0);
    });
    expect(
      within(region('Dead zones'))
        .getAllByRole('slider')
        .map((entry) => entry.getAttribute('aria-label')),
    ).toEqual(['Axis 1 (%)', 'Axis 3 (%)']);
    expect(
      within(dialog()).queryByRole('group', {
        name: 'Game controller picture',
      }),
    ).toBeNull();
  });

  it('are not offered for a MIDI controller', () => {
    const { dialog } = open({
      before: ({ store }) => {
        store.commit(addController(MIDI, 'midi', 'Pads'));
      },
    });
    expect(
      within(dialog()).queryByRole('button', { name: 'Dead zones…' }),
    ).toBeNull();
  });
});

describe('the controller picture', () => {
  it('marks bound controls, points at their rows, and goes to them', () => {
    const { dialog, region, bind, devices, lives } = open({
      before: ({ withPad }) => {
        withPad();
      },
    });
    bind(PAD, { type: 'button', index: 0 }, '/visible');
    bind(PAD, { type: 'button', index: 0 }, '/opacity', { behavior: 'fixed' });
    bind(PAD, { type: 'button', index: 1 }, '/visible');
    const picture = within(dialog()).getByRole('group', {
      name: 'Game controller picture',
    });
    expect(
      within(dialog()).getByText('Pad', { selector: '.controller-name' }),
    ).toBeVisible();
    expect(
      within(dialog()).getByText(
        'Bright with a white outline: bound. Dim: free. Hover a control to see what it drives.',
      ),
    ).toBeVisible();
    const a = within(picture).getByRole('button', {
      name: 'A → Layer 1 › Visible, Layer 1 › Opacity (%)',
    });
    expect(a).toHaveClass('bound');
    expect(within(picture).getAllByRole('button')).toHaveLength(2);
    const items = () =>
      within(region('Bindings of Pad')).getAllByRole('listitem');
    const pointed = () =>
      items().map((item) => item.classList.contains('pointed'));
    expect(pointed()).toEqual([false, false, false]);
    fireEvent.mouseEnter(a);
    expect(pointed()).toEqual([true, true, false]);
    fireEvent.mouseLeave(a);
    expect(pointed()).toEqual([false, false, false]);
    fireEvent.click(a);
    expect(
      within(items()[0]!).getByRole('button', { name: /^Go to/ }),
    ).toHaveFocus();
    const before = lives.length;
    act(() => {
      devices.setPads([moved(pad(0), { button: [0, 1] })]);
      devices.frame(0);
    });
    expect(a).toHaveClass('on');
    expect(items().map((item) => item.classList.contains('on'))).toEqual([
      true,
      true,
      false,
    ]);
    expect(lives).toHaveLength(before);
  });

  it('shows a project controller with no device here as its bound controls', () => {
    const { dialog } = open({
      before: ({ store, bind }) => {
        store.commit(addController(MIDI, 'midi', 'Pads'));
        bind(MIDI, cc(7), '/opacity');
      },
    });
    const picture = within(dialog()).getByRole('group', {
      name: 'Controls of the MIDI controller',
    });
    expect(
      within(picture).getByRole('button', {
        name: 'CC 7, channel 1 → Layer 1 › Opacity (%)',
      }),
    ).toHaveClass('midi-dial', 'bound');
  });
});

describe('the bindings list', () => {
  it('lists every binding with its glyph, controller, target, and behavior', () => {
    const { rows, region, choose } = open({
      before: ({ store, bind }) => {
        store.commit(addController(MIDI, 'midi', 'Pads'));
        bind(MIDI, cc(1), '/opacity');
        bind(KEYBOARD, KEY_A, '/visible');
      },
    });
    choose(/^All bindings/);
    expect(rows('All bindings')).toEqual([
      'AComputer keyboardLayer 1 › VisibleToggleGo to setting',
      'CC 1ch 1PadsLayer 1 › Opacity (%)Follows · 0% to 100%Go to setting',
    ]);
    const key = within(region('All bindings')).getByRole('img', { name: 'A' });
    expect(key).toHaveClass('glyph-key', 'glyph-size-tile');
    expect(key).not.toHaveClass('off');
    const knob = within(region('All bindings')).getByRole('img', {
      name: 'CC 1, channel 1',
    });
    expect(knob).toHaveClass('glyph-midi', 'off');
    expect(knob).toHaveAttribute(
      'data-tip',
      'CC 1, channel 1 (controller not connected)',
    );
    choose(/^Pads/);
    expect(rows('Bindings of Pads')).toEqual([
      'CC 1ch 1Layer 1 › Opacity (%)Follows · 0% to 100%Go to setting',
    ]);
  });

  it('goes to a binding’s setting, which a missing target does not offer', () => {
    const { region, bind, shown, store, project, rows, choose } = open();
    const binding = bind(KEYBOARD, KEY_A, '/visible');
    choose(/^Computer keyboard/);
    const list = () => region('Bindings of Computer keyboard');
    fireEvent.click(button(list(), 'Go to setting: A (Computer keyboard)'));
    expect(shown).toEqual([binding.id]);
    act(() => {
      store.commit({
        label: 'binding.add',
        change: (draft) => {
          draft.bindings[0]!.target = {
            kind: 'visibility',
            layer: id(999),
          };
        },
      });
    });
    expect(project().bindings[0]!.target).toMatchObject({ layer: id(999) });
    expect(
      within(list()).queryByRole('button', { name: /Go to setting/ }),
    ).toBeNull();
    expect(rows('Bindings of Computer keyboard')).toEqual([
      'AMissing targetTarget missingToggle',
    ]);
    const remove = button(
      list(),
      'Remove binding: A (Computer keyboard) to Missing target',
    );
    expect(remove).toHaveAttribute('data-tip', 'Remove binding');
    fireEvent.click(remove);
    expect(project().bindings).toEqual([]);
  });
});

describe('a control bound to several settings', () => {
  const name = 'Also bound in 1 other place';

  it('has a mark on each row; its list goes to the other setting, or removes that binding', () => {
    const { region, bind, shown, choose, project } = open();
    bind(KEYBOARD, KEY_A, '/visible');
    const second = bind(KEYBOARD, KEY_A, '/opacity');
    choose(/^Computer keyboard/);
    const list = region('Bindings of Computer keyboard');
    const marks = () => within(list).getAllByRole('button', { name });
    expect(marks()).toHaveLength(2);
    fireEvent.click(marks()[0]!);
    const places = within(list).getByRole('list', { name });
    expect(places.style.position).toBe('fixed');
    fireEvent.click(button(places, 'Layer 1 › Opacity (%)'));
    expect(shown).toEqual([second.id]);
    fireEvent.click(marks()[0]!);
    fireEvent.click(button(list, 'Remove binding: Layer 1 › Opacity (%)'));
    expect(project().bindings).toHaveLength(1);
    expect(within(list).queryByRole('button', { name })).toBeNull();
  });

  it('Escape closes the list only: Settings stays open', () => {
    const { region, bind, choose, closed, dialog } = open();
    bind(KEYBOARD, KEY_A, '/visible');
    bind(KEYBOARD, KEY_A, '/opacity');
    choose(/^Computer keyboard/);
    const list = region('Bindings of Computer keyboard');
    fireEvent.click(within(list).getAllByRole('button', { name })[0]!);
    fireEvent.keyDown(within(list).getByRole('list', { name }), {
      key: 'Escape',
    });
    expect(within(list).queryByRole('list', { name })).toBeNull();
    expect(closed()).toBe(0);
    expect(dialog()).toBeVisible();
  });

  it('lists a place that is gone, with no link to it', () => {
    const { region, bind, store, choose } = open();
    bind(KEYBOARD, KEY_A, '/visible');
    bind(KEYBOARD, KEY_A, '/opacity');
    act(() => {
      store.commit({
        label: 'binding.add',
        change: (draft) => {
          draft.bindings[1]!.target = { kind: 'visibility', layer: id(999) };
        },
      });
    });
    choose(/^Computer keyboard/);
    const list = region('Bindings of Computer keyboard');
    fireEvent.click(within(list).getAllByRole('button', { name })[0]!);
    const places = within(list).getByRole('list', { name });
    expect(button(places, 'Missing target')).toBeDisabled();
    expect(button(places, 'Remove binding: Missing target')).toBeEnabled();
  });

  it('On Air, the links and remove are off', () => {
    const { region } = open({
      onAir: true,
      before: ({ withPad, bind }) => {
        withPad();
        bind(PAD, { type: 'button', index: 0 }, '/visible');
        bind(PAD, { type: 'button', index: 0 }, '/opacity');
      },
    });
    const list = region('Bindings of Pad');
    fireEvent.click(within(list).getAllByRole('button', { name })[0]!);
    const places = within(list).getByRole('list', { name });
    expect(button(places, 'Layer 1 › Opacity (%)')).toBeDisabled();
    expect(
      button(places, 'Remove binding: Layer 1 › Opacity (%)'),
    ).toBeDisabled();
  });
});

describe('On Air', () => {
  it('keeps controller setup off: name, pairing, dead zones, remove, go to', () => {
    const { region, dialog, project, devices } = open({
      onAir: true,
      before: ({ withPad, bind }) => {
        withPad();
        bind(PAD, { type: 'button', index: 0 }, '/visible');
      },
    });
    const list = region('Bindings of Pad');
    expect(button(list, /^Go to setting/)).toBeDisabled();
    expect(button(list, /^Remove binding/)).toBeDisabled();
    fireEvent.click(button(dialog(), 'Dead zones…'));
    expect(
      within(region('Dead zones')).getAllByRole('slider')[0],
    ).toBeDisabled();
    fireEvent.click(button(dialog(), 'Connection…'));
    const connection = region('Connection');
    expect(
      within(connection).getByRole('textbox', { name: 'Name' }),
    ).toBeDisabled();
    expect(
      within(connection).getByRole('combobox', { name: 'Game controller' }),
    ).toBeDisabled();
    expect(connection).toHaveTextContent('DeviceConnected');
    expect(connection).toHaveTextContent('Last inputNone yet');
    act(() => {
      devices.setPads([moved(pad(0), { button: [0, 1] })]);
      devices.frame(0);
    });
    expect(connection).toHaveTextContent(/Last inputAt \d/);
    const remove = button(connection, 'Delete controller');
    expect(remove).toHaveAccessibleDescription(
      'Off Air only: leave On Air to change this.',
    );
    fireEvent.click(remove);
    expect(project().controllers).toHaveLength(1);
  });
});
