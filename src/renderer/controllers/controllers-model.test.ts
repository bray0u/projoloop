import { describe, expect, it } from 'vitest';
import { allTargets, newBinding, targetKey } from '../../domain/bindings';
import {
  KEYBOARD,
  OSC,
  type Binding,
  type BindingId,
  type Control,
  type ControllerId,
  type ControllerRef,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { valueText } from '../bindings/binding-words';
import {
  ALL,
  behaviorText,
  bindingProblem,
  deviceOf,
  firstLine,
  lines,
  listedBindings,
  litKeys,
  needsConnection,
  noteOf,
  specOf,
} from './controllers-model';
import type { ControlsState } from '../controls/controls-runtime';
import { newProject } from '../test-kit';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PADS = id(60) as ControllerId;
const STICK = id(61) as ControllerId;

const state = (change: Partial<ControlsState> = {}): ControlsState => ({
  midi: { permission: 'granted', inputs: [], outputs: [] },
  osc: 'off',
  gamepadAccess: true,
  pads: [],
  pairings: {},
  slots: {},
  learn: undefined,
  test: undefined,
  listenOnly: false,
  lastInputAt: {},
  liveVersion: 0,
  ...change,
});

function base(): Project {
  return {
    ...newProject(),
    controllers: [
      { id: PADS, kind: 'midi', name: 'Pads', deadZones: [] },
      { id: STICK, kind: 'gamepad', name: 'Stick', deadZones: [] },
    ],
  };
}

let next = 80;
function bound(
  project: Project,
  controller: ControllerRef,
  control: Control,
  key: string,
  change: Partial<Binding> = {},
): Binding {
  const spec = allTargets(project).find((entry) =>
    targetKey(entry.target).endsWith(key),
  )!;
  return {
    ...newBinding({ id: id(next++) as BindingId, controller, control, spec }),
    ...change,
  };
}

const key = (code: string): Control => ({ type: 'key', code });
const cc = (number: number, channel = 1): Control => ({
  type: 'cc',
  channel,
  number,
});

const padsConnected = () =>
  state({
    midi: {
      permission: 'granted',
      inputs: [{ id: 'in', name: 'Pads In', connected: true }],
      outputs: [],
    },
    pairings: {
      [PADS]: {
        kind: 'midi',
        input: { id: 'in', name: 'Pads In' },
        output: null,
      },
    },
  });

describe('the lines on the left', () => {
  it('lists All bindings, the keyboard, the controllers, then new devices, each with its count and state', () => {
    const project = base();
    project.bindings = [
      bound(project, KEYBOARD, key('KeyA'), '/visible'),
      bound(project, PADS, cc(1), '/opacity'),
      bound(project, PADS, cc(2), '/opacity'),
    ];
    const listed = lines(
      {
        ...padsConnected(),
        pads: [{ slot: 0, model: 'Xbox Controller', standard: true }],
      },
      project,
    );
    expect(
      listed.map((line) => [
        line.kind,
        line.name,
        line.count,
        `${line.state.shape} ${line.state.label}`,
        line.state.tone,
      ]),
    ).toEqual([
      ['all', 'All bindings', 3, ' Every controller', 'plain'],
      ['keyboard', 'Computer keyboard', 1, '● Always available', 'ok'],
      ['osc', 'OSC', 0, '○ Off', 'off'],
      ['controller', 'Pads', 2, '● Connected', 'ok'],
      ['controller', 'Stick', 0, '○ Not paired', 'off'],
      ['device', 'Xbox Controller', 0, '● New', 'ok'],
    ]);
    expect(listed.map((line) => line.key)).toEqual([
      ALL,
      KEYBOARD,
      OSC,
      PADS,
      STICK,
      'gamepad:0',
    ]);
    expect(listed[3]!.entry?.controller?.id).toBe(PADS);
    expect(listed[5]!.entry?.device).toMatchObject({ kind: 'gamepad' });
  });

  it('says each way a controller is not ready', () => {
    const project = base();
    const stateOf = (controls: ControlsState, index: number) => {
      const { shape, label, tone } = lines(controls, project)[index]!.state;
      return `${shape} ${label} (${tone})`;
    };
    const unplugged = padsConnected();
    unplugged.midi.inputs[0]!.connected = false;
    expect(stateOf(unplugged, 3)).toBe('○ Not connected (off)');
    const two = state({
      pads: [
        { slot: 0, model: 'Xbox Controller', standard: true },
        { slot: 1, model: 'Xbox Controller', standard: true },
      ],
      pairings: { [STICK]: { kind: 'gamepad', model: 'Xbox Controller' } },
    });
    expect(stateOf(two, 4)).toBe('! Choose which one (problem)');
    const closed = state({
      gamepadAccess: false,
      pairings: { [STICK]: { kind: 'gamepad', model: 'Xbox Controller' } },
    });
    expect(stateOf(closed, 4)).toBe('! No access (problem)');
  });

  it('shows OSC as off, listening, or on a busy port, and counts its bindings', () => {
    const project = base();
    project.bindings = [
      bound(project, OSC, { type: 'osc', address: '/fader1' }, '/opacity'),
    ];
    const sign = (osc: ControlsState['osc']) => {
      const line = lines(state({ osc }), project)[2]!;
      return `${String(line.count)} ${line.state.shape} ${line.state.label} (${line.state.tone})`;
    };
    expect(sign('off')).toBe('1 ○ Off (off)');
    expect(sign('listening')).toBe('1 ● Listening (ok)');
    expect(sign('busy')).toBe('1 ! Port in use (problem)');
  });

  it('opens on the first controller or device, else on All bindings', () => {
    const project = base();
    expect(firstLine(lines(state(), project))).toBe(PADS);
    expect(firstLine(lines(state(), newProject()))).toBe(ALL);
    expect(
      firstLine(
        lines(
          state({
            pads: [{ slot: 2, model: 'Xbox Controller', standard: true }],
          }),
          newProject(),
        ),
      ),
    ).toBe('gamepad:2');
  });

  it('names the device each line shows: the keyboard, a connected device, or none', () => {
    const project = base();
    const [all, keyboard, osc, pads, stick] = lines(padsConnected(), project);
    expect(deviceOf(all)).toBeUndefined();
    expect(deviceOf(keyboard!)).toEqual({ kind: 'keyboard' });
    expect(deviceOf(osc!)).toEqual({ kind: 'osc' });
    expect(deviceOf(pads!)).toMatchObject({ kind: 'midi', port: 'in' });
    expect(deviceOf(stick!)).toBeUndefined();
  });
});

describe('the listed bindings', () => {
  const project = base();
  const bindings = [
    bound(project, STICK, { type: 'axis', index: 0 }, '/opacity'),
    bound(project, STICK, { type: 'button', index: 3 }, '/visible'),
    bound(project, STICK, { type: 'button', index: 1 }, '/visible'),
    bound(project, PADS, { type: 'pitch', channel: 2 }, '/opacity'),
    bound(project, PADS, { type: 'pitch', channel: 1 }, '/opacity'),
    bound(project, PADS, cc(1, 2), '/opacity'),
    bound(project, PADS, cc(9, 1), '/opacity'),
    bound(project, PADS, { type: 'note', channel: 1, number: 40 }, '/visible'),
    bound(project, KEYBOARD, key('KeyQ'), '/visible'),
    bound(project, KEYBOARD, key('KeyA'), '/visible'),
    bound(project, KEYBOARD, key('KeyA'), '/opacity'),
    bound(project, PADS, cc(3, 1), '/opacity'),
    bound(project, PADS, cc(0, 8), '/opacity'),
    bound(project, KEYBOARD, key('F10'), '/visible'),
    bound(project, KEYBOARD, key('F2'), '/visible'),
    bound(project, STICK, { type: 'button', index: 10 }, '/visible'),
  ];
  project.bindings = bindings;
  const at = (...indexes: number[]) => indexes.map((index) => bindings[index]);
  const [all, keyboard, osc, pads, stick] = lines(state(), project);

  it('lists every binding by controller, then by control', () => {
    expect(listedBindings(project, all)).toEqual(
      at(14, 13, 9, 10, 8, 7, 11, 6, 5, 12, 4, 3, 2, 1, 15, 0),
    );
  });

  it('lists one controller’s bindings, and none for a new device', () => {
    expect(listedBindings(project, keyboard!)).toEqual(at(14, 13, 9, 10, 8));
    expect(listedBindings(project, osc!)).toEqual([]);
    expect(listedBindings(project, pads!)).toEqual(at(7, 11, 6, 5, 12, 4, 3));
    expect(listedBindings(project, stick!)).toEqual(at(2, 1, 15, 0));
    const fresh = lines(
      state({ pads: [{ slot: 0, model: 'Other', standard: true }] }),
      project,
    ).at(-1)!;
    expect(fresh.kind).toBe('device');
    expect(listedBindings(project, fresh)).toEqual([]);
  });
});

describe('a binding’s behavior in a few words', () => {
  const project = base();
  const words = (
    control: Control,
    target: string,
    change: Partial<Binding> = {},
    controller: ControllerRef = KEYBOARD,
  ) => {
    const binding = bound(project, controller, control, target, change);
    return behaviorText(binding, specOf(project, binding), valueText);
  };
  const press = key('KeyA');

  it('names presses: Toggle, Hold, a set value, a step up or down', () => {
    expect(words(press, '/visible')).toBe('Toggle');
    expect(
      words(press, '/opacity', { behavior: 'toggle', min: 0.3, max: 1 }),
    ).toBe('Toggle · 30% to 100%');
    expect(words(press, '/visible', { behavior: 'hold' })).toBe('Hold');
    expect(words(press, '/visible', { behavior: 'fixed', fixed: 0 })).toBe(
      'Sets Hidden',
    );
    expect(words(press, '/opacity', { behavior: 'fixed', fixed: 0.25 })).toBe(
      'Sets 25%',
    );
    expect(
      words(press, '/opacity', { behavior: 'step', step: 0.1, stepUp: true }),
    ).toBe('Step · +10%');
    expect(
      words(press, '/opacity', { behavior: 'step', step: 0.1, stepUp: false }),
    ).toBe('Step · −10%');
  });

  it('names what follows a position, with its range', () => {
    const range = { min: 0.2, max: 0.8 };
    expect(words(cc(1), '/opacity', range, PADS)).toBe('Follows · 20% to 80%');
    const axis: Control = { type: 'axis', index: 0 };
    expect(words(axis, '/opacity', { ...range, mode: 'absolute' }, STICK)).toBe(
      'Follows · 20% to 80%',
    );
    expect(words(axis, '/opacity', { ...range, mode: 'rate' }, STICK)).toBe(
      'Moves while held · 20% to 80%',
    );
    expect(
      words(axis, '/opacity', { ...range, mode: 'deflection' }, STICK),
    ).toBe('Pushes while held · 20% to 80%');
    expect(
      words(
        { type: 'note', channel: 1, number: 40 },
        '/opacity',
        { ...range, behavior: 'velocity' },
        PADS,
      ),
    ).toBe('Follows how hard · 20% to 80%');
    expect(
      words(cc(1), '/opacity', { behavior: 'relative', step: 0.05 }, PADS),
    ).toBe('Turns · 5% a step');
  });

  it('names Run actions, and a trigger on anything else by its plain name', () => {
    const action = (kind: string) => {
      const spec = allTargets(project).find(
        (entry) => entry.target.kind === kind,
      )!;
      const binding = newBinding({
        id: id(next++) as BindingId,
        controller: KEYBOARD,
        control: press,
        spec,
      });
      expect(binding.behavior).toBe('trigger');
      return behaviorText(binding, spec, valueText);
    };
    expect(action('blackout')).toBe('Blackout');
    const odd = bound(project, KEYBOARD, press, '/visible', {
      behavior: 'trigger',
    });
    expect(behaviorText(odd, specOf(project, odd), valueText)).toBe('Trigger');
  });

  it('keeps the behavior’s plain name when the target is gone', () => {
    const lost = bound(project, KEYBOARD, press, '/opacity', {
      behavior: 'step',
      target: { kind: 'visibility', layer: id(999) },
    });
    expect(specOf(project, lost)).toBeUndefined();
    expect(behaviorText(lost, undefined, valueText)).toBe('Step');
    const stick = { ...lost, behavior: 'absolute', mode: 'rate' } as const;
    expect(behaviorText(stick, undefined, valueText)).toBe('Rate');
  });
});

describe('what stops a binding', () => {
  it('says a missing target or a key Projoloop keeps, and nothing when it is ready', () => {
    const project = base();
    const ready = bound(project, KEYBOARD, key('KeyA'), '/visible');
    expect(bindingProblem(project, ready)).toBeUndefined();
    expect(
      bindingProblem(project, {
        ...ready,
        target: { kind: 'visibility', layer: id(999) },
      }),
    ).toBe('Target missing');
    expect(bindingProblem(project, { ...ready, control: key('KeyT') })).toBe(
      'Key kept by Projoloop',
    );
  });
});

describe('the controls touched now', () => {
  it('holds pressed controls, and sticks outside their dead zone', () => {
    const rows = [
      { control: key('KeyA'), raw: 1, pressed: true },
      { control: key('KeyB'), raw: 0, pressed: false },
      {
        control: { type: 'axis', index: 0 } as Control,
        raw: 0.1,
        pressed: true,
      },
      {
        control: { type: 'axis', index: 1 } as Control,
        raw: -0.6,
        pressed: false,
      },
      {
        control: { type: 'axis', index: 2 } as Control,
        raw: 0.3,
        pressed: true,
      },
    ];
    expect([...litKeys(rows, undefined)]).toEqual([
      '{"type":"key","code":"KeyA"}',
      '{"type":"axis","index":1}',
      '{"type":"axis","index":2}',
    ]);
    const wide = {
      deadZones: [{ type: 'axis' as const, index: 2, zone: 0.3 }],
    };
    expect([...litKeys(rows, wide)]).toEqual([
      '{"type":"key","code":"KeyA"}',
      '{"type":"axis","index":1}',
    ]);
  });
});

describe('the note of a line', () => {
  const project = base();

  it('says the keyboard’s rule, and that a new device is not in the project', () => {
    const controls = state({
      pads: [{ slot: 0, model: 'Other', standard: true }],
    });
    const listed = lines(controls, project);
    expect(noteOf(controls, listed[0])).toBeUndefined();
    expect(noteOf(controls, listed[1]!)).toEqual({
      text: 'Single keys only. Ctrl, Alt, and Cmd combinations stay with Projoloop and the system.',
      tone: 'plain',
    });
    expect(noteOf(controls, listed[2]!)).toBeUndefined();
    expect(noteOf(controls, listed.at(-1)!)).toEqual({
      text: 'Not in the project yet: joins when you bind one of its controls',
      tone: 'plain',
    });
  });

  it('says why a controller is silent, and nothing once it is connected', () => {
    const connected = padsConnected();
    expect(noteOf(connected, lines(connected, project)[3]!)).toBeUndefined();
    const unplugged = padsConnected();
    unplugged.midi.inputs[0]!.connected = false;
    expect(noteOf(unplugged, lines(unplugged, project)[3]!)).toEqual({
      text: 'Pads is not connected: its bindings will not respond until it is plugged in.',
      tone: 'problem',
    });
    expect(noteOf(state(), lines(state(), project)[4]!)?.text).toBe(
      'Stick is not paired with a device on this computer: choose one under Connection.',
    );
  });

  it('asks for the connection when not paired, ambiguous, or without access', () => {
    expect(needsConnection({ state: 'not-paired' })).toBe(true);
    expect(needsConnection({ state: 'ambiguous', slots: [0, 1] })).toBe(true);
    expect(needsConnection({ state: 'no-access' })).toBe(true);
    expect(needsConnection({ state: 'disconnected' })).toBe(false);
    expect(needsConnection({ state: 'connected', standard: true })).toBe(false);
  });
});
