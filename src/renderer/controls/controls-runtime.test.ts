import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addBinding, addController } from '../../domain/binding-edits';
import {
  allTargets,
  newBinding,
  targetKey,
  type TargetSpec,
} from '../../domain/bindings';
import {
  KEYBOARD,
  OSC,
  type Binding,
  type BindingId,
  type Control,
  type ControllerId,
  type ControllerRef,
  type Input,
} from '../../domain/definitions/controls';
import { setLayerSetting } from '../../domain/edits';
import { addEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { DEFAULT_DEAD_ZONE, setDeadZone } from '../../domain/dead-zones';
import type { EffectId } from '../../domain/project';
import { sequentialIds, testId } from '../../domain/test-ids';
import type { Live } from '../../runtime/apply-offsets';
import { quietPairingApi } from '../test-kit';
import {
  availability,
  connectedDevices,
  createControlsRuntime,
  devicePairing,
  learnable,
  strongestAxis,
  MIDI_CLOCK_KEY,
  midiClockDevice,
} from './controls-runtime';
import { fakeDevices, fakeOsc, moved, pad } from './test-devices';
import type { OscStatus } from '../../domain/osc';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIDI = id(60) as ControllerId;
const PAD = id(61) as ControllerId;
const cc = (number: number): Control => ({ type: 'cc', channel: 1, number });
const HALFWAY_OUT_OF_DEAD_ZONE =
  DEFAULT_DEAD_ZONE.axis + (1 - DEFAULT_DEAD_ZONE.axis) / 2;

async function setup(
  midi: 'grant' | 'deny' | 'none' = 'grant',
  osc?: ReturnType<typeof fakeOsc>,
) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(addController(MIDI, 'midi'));
  store.commit(addController(PAD, 'gamepad'));
  const project = () => store.getState().project;
  const layer = () => project().scenes[0]!.layers[0]!;
  const spec = (key: string): TargetSpec =>
    allTargets(project()).find((entry) =>
      targetKey(entry.target).endsWith(key),
    )!;
  let next = 80;
  const bind = (
    controller: ControllerRef,
    control: Control,
    key: string,
    change: Partial<Binding> = {},
    input?: Input,
  ) => {
    const binding = {
      ...newBinding({
        id: id(next++) as BindingId,
        controller,
        control,
        input,
        spec: spec(key),
      }),
      ...change,
    };
    store.commit(addBinding(binding));
    return binding;
  };
  const fake = fakeDevices({ midi });
  const api = quietPairingApi();
  const lives: Live[] = [];
  const runtime = createControlsRuntime({
    store,
    api,
    devices: fake.devices,
    ...(osc ? { osc: osc.api } : {}),
    client: { live: (live) => lives.push(live) },
    now: () => Date.now(),
  });
  await flush();
  const state = () => runtime.state.getState();
  const last = () => lives.at(-1);
  return {
    store,
    project,
    layer,
    spec,
    bind,
    fake,
    api,
    runtime,
    state,
    last,
    lives,
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function tick() {
  await vi.advanceTimersByTimeAsync(1);
}

describe('the keyboard', () => {
  it('drives a bound layer’s visibility, and the preview gets the live value', async () => {
    const context = setup();
    await tick();
    const { bind, fake, last, layer, state } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    fake.key('KeyA');
    expect(last()?.visible).toEqual({ [layer().id]: false });
    expect(state().liveVersion).toBeGreaterThan(0);
    expect(state().lastInputAt[KEYBOARD]).toBeTypeOf('number');
  });

  it('never plays while typing, repeated, or with Ctrl', async () => {
    const context = setup();
    await tick();
    const { bind, fake, last } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    const before = last();
    fake.key('KeyA', true, { typing: true });
    fake.key('KeyA', true, { repeat: true });
    fake.key('KeyA', true, { ctrlKey: true });
    expect(last()).toBe(before);
  });
});

const listening: OscStatus = {
  on: true,
  port: 8000,
  state: 'listening',
  address: '192.168.1.20',
};
const fader: Control = { type: 'osc', address: '/fader1' };

describe('OSC', () => {
  it('drives a bound setting from the messages of its address, and nothing else', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, last, spec } = await context;
    bind(OSC, fader, '/opacity');
    const { range } = spec('/opacity');
    const opacity = targetKey(spec('/opacity').target);
    osc.send('/fader1', 1);
    osc.send('/fader1', 0.5);
    expect(last()?.values[opacity]).toBeCloseTo(
      range.min + 0.5 * (range.max - range.min),
    );
    const before = last();
    osc.send('/other', 0);
    expect(last()).toBe(before);
    osc.send('/fader1', 9);
    expect(last()?.values[opacity]).toBeCloseTo(range.max);
  });

  it('reads a bound address with a star as it is, never as a pattern', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, last } = await context;
    bind(OSC, { type: 'osc', address: '/a/*' }, '/opacity');
    const before = last();
    osc.send('/a/b', 1);
    osc.send('/a/b', 0.5);
    expect(last()).toBe(before);
    osc.send('/a/*', 1);
    osc.send('/a/*', 0.5);
    expect(last()).not.toBe(before);
  });

  it('presses a bound switch with a press message', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, last, layer } = await context;
    bind(OSC, { type: 'osc', address: '/go' }, '/visible', {}, 'momentary');
    osc.send('/go', 1, true);
    osc.send('/go', 0, true);
    expect(last()?.visible).toEqual({ [layer().id]: false });
  });

  it('is available only while it listens, and lets go of a held control when it stops', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, runtime, state } = await context;
    const held = bind(OSC, fader, '/opacity');
    expect(state().osc).toBe('listening');
    expect(availability(state(), OSC)).toEqual({
      state: 'connected',
      standard: true,
    });
    osc.send('/fader1', 1);
    osc.send('/fader1', 0.5);
    expect(runtime.engine.pickup(held.id).picked).toBe(true);
    osc.status({ ...listening, on: false, state: 'off', address: null });
    expect(state().osc).toBe('off');
    expect(availability(state(), OSC)).toEqual({ state: 'disconnected' });
    expect(runtime.engine.pickup(held.id).picked).toBe(false);
  });

  it('keeps what a sender holds while OSC goes on listening', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, runtime } = await context;
    const held = bind(OSC, fader, '/opacity');
    osc.send('/fader1', 1);
    osc.send('/fader1', 0.5);
    osc.status({ ...listening, port: 9001 });
    expect(runtime.engine.pickup(held.id).picked).toBe(true);
  });

  it('starts as main says, and stops hearing when closed', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { runtime, state } = await context;
    expect(state().osc).toBe('listening');
    expect(osc.listeners()).toBe(2);
    runtime.dispose();
    expect(osc.listeners()).toBe(0);
  });

  it('is Learn’s first input, with how the sender says it reports', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, runtime, state, last } = await context;
    bind(OSC, fader, '/opacity');
    const before = last();
    runtime.startLearn();
    osc.send('/go', 1, true);
    expect(state().learn?.captured).toEqual({
      device: { kind: 'osc' },
      controller: OSC,
      standard: true,
      control: { type: 'osc', address: '/go' },
      raw: 1,
      reports: 'momentary',
      trigger: false,
    });
    expect(last()).toBe(before);
  });

  it('drives nothing while the Controllers window listens only', async () => {
    const osc = fakeOsc(listening);
    const context = setup('grant', osc);
    await tick();
    const { bind, runtime, last } = await context;
    bind(OSC, { type: 'osc', address: '/go' }, '/visible', {}, 'momentary');
    runtime.listenOnly(true);
    const before = last();
    osc.send('/go', 1, true);
    expect(last()).toBe(before);
  });
});

describe('Learn', () => {
  it('captures the first eligible control of any device, and does not run it', async () => {
    const context = setup();
    await tick();
    const { bind, fake, runtime, state, last } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    const before = last();
    runtime.startLearn();
    fake.key('KeyA');
    expect(state().learn?.captured).toEqual({
      device: { kind: 'keyboard' },
      controller: KEYBOARD,
      standard: true,
      control: { type: 'key', code: 'KeyA' },
      raw: 1,
      trigger: false,
    });
    expect(last()).toBe(before);
    fake.key('KeyB');
    expect(state().learn?.captured?.control).toEqual({
      type: 'key',
      code: 'KeyA',
    });
    runtime.relearn();
    fake.key('KeyB');
    expect(state().learn?.captured?.control).toEqual({
      type: 'key',
      code: 'KeyB',
    });
    runtime.cancelLearn();
    expect(state().learn).toBeUndefined();
  });

  it('Escape cancels', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    runtime.startLearn();
    expect(state().learn?.captured).toBeUndefined();
    fake.key('Escape');
    expect(state().learn).toBeUndefined();
    fake.key('Escape');
    expect(state().learn).toBeUndefined();
  });

  it('captures from a MIDI port no controller is paired with yet', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1', 'Launchpad');
    runtime.startLearn();
    fake.midi('in-1', [0xf8]);
    fake.midi('in-1', [0x90, 36, 0]);
    expect(state().learn?.captured).toBeUndefined();
    fake.midi('in-1', [0x90, 36, 100]);
    expect(state().learn?.captured).toEqual({
      device: { kind: 'midi', port: 'in-1', name: 'Launchpad' },
      controller: undefined,
      standard: true,
      control: { type: 'note', channel: 1, number: 36 },
      raw: 100,
      trigger: false,
    });
  });

  it('captures from a game controller no controller is paired with yet', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    runtime.startLearn();
    fake.setPads([moved(pad(0), { button: [7, 0.8] })]);
    fake.frame(0);
    expect(state().learn?.captured).toEqual({
      device: {
        kind: 'gamepad',
        slot: 0,
        model: 'Xbox Controller',
        standard: true,
      },
      controller: undefined,
      standard: true,
      control: { type: 'button', index: 7 },
      raw: 0.8,
      trigger: true,
    });
  });

  it('names the controller a paired device feeds', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    runtime.startLearn();
    fake.setPads([moved(pad(0), { button: [0, 1] })]);
    fake.frame(0);
    expect(state().learn?.captured?.controller).toBe(PAD);
  });

  it('takes only presses, moved knobs, and sticks out of rest', () => {
    const note = { type: 'note', channel: 1, number: 1 } as const;
    expect(learnable({ control: note, raw: 0 }, false)).toBe(false);
    expect(learnable({ control: note, raw: 1 }, false)).toBe(true);
    expect(
      learnable({ control: { type: 'axis', index: 0 }, raw: 0.1 }, false),
    ).toBe(false);
    expect(
      learnable({ control: { type: 'axis', index: 0 }, raw: -0.5 }, false),
    ).toBe(true);
    expect(
      learnable({ control: { type: 'button', index: 7 }, raw: 0.3 }, true),
    ).toBe(true);
    expect(
      learnable({ control: { type: 'button', index: 7 }, raw: 0.03 }, true),
    ).toBe(false);
    expect(
      learnable({ control: { type: 'button', index: 0 }, raw: 0.3 }, false),
    ).toBe(false);
    expect(learnable({ control: cc(1), raw: 0 }, false)).toBe(true);
  });

  it('uses the controller’s own dead zones for sticks and triggers', () => {
    const wide = {
      deadZones: [
        { type: 'axis' as const, index: 0, zone: 0.6 },
        { type: 'button' as const, index: 7, zone: 0.4 },
      ],
    };
    const axis = { control: { type: 'axis', index: 0 }, raw: -0.5 } as const;
    const trigger = {
      control: { type: 'button', index: 7 },
      raw: 0.3,
    } as const;
    expect(learnable(axis, false, wide)).toBe(false);
    expect(learnable(trigger, true, wide)).toBe(false);
    expect(learnable({ ...trigger, raw: 0.5 }, true, wide)).toBe(true);
  });

  it('keeps the axis that moved furthest while learning', () => {
    const a = { control: { type: 'axis', index: 0 } as const, raw: 0.4 };
    const b = { control: { type: 'axis', index: 1 } as const, raw: -0.9 };
    const button = { control: { type: 'button', index: 0 } as const, raw: 1 };
    expect(strongestAxis([a, b, button], true)).toEqual([b, button]);
    expect(strongestAxis([a, b], false)).toEqual([a, b]);
    expect(strongestAxis([a, button], true)).toEqual([a, button]);
  });
});

describe('the listen-only test', () => {
  it('shows a controller’s input without running its bindings', async () => {
    const context = setup();
    await tick();
    const { bind, fake, runtime, state, last } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    runtime.listenOnly(true);
    const before = last();
    runtime.startTest({ kind: 'keyboard' });
    fake.key('KeyA');
    fake.key('KeyA', false);
    fake.key('KeyB');
    expect(state().test?.rows).toEqual([
      { control: { type: 'key', code: 'KeyA' }, raw: 0, pressed: false },
      { control: { type: 'key', code: 'KeyB' }, raw: 1, pressed: true },
    ]);
    expect(last()).toBe(before);
    runtime.listenOnly(false);
    fake.key('KeyA');
    expect(last()).not.toBe(before);
  });
});

describe('listening only (the Controllers window, Off Air)', () => {
  it('drives nothing from any device, shown or not, until it ends', async () => {
    const context = setup();
    await tick();
    const { bind, fake, runtime, state, last } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1', 'Launchpad');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'Launchpad' },
      output: null,
    });
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    bind(MIDI, cc(7), '/opacity');
    runtime.listenOnly(true);
    expect(state().listenOnly).toBe(true);
    const before = last();
    runtime.startTest({ kind: 'keyboard' });
    fake.key('KeyA');
    fake.midi('in-1', [0xb0, 7, 64]);
    expect(state().test?.rows).toEqual([
      { control: { type: 'key', code: 'KeyA' }, raw: 1, pressed: true },
    ]);
    expect(last()).toBe(before);
    expect(state().lastInputAt).toEqual({});
    runtime.stopTest();
    fake.key('KeyA', false);
    fake.key('KeyA');
    expect(last()).toBe(before);
    runtime.listenOnly(false);
    expect(state().listenOnly).toBe(false);
    fake.key('KeyA', false);
    fake.key('KeyA');
    expect(last()).not.toBe(before);
    expect(state().lastInputAt[KEYBOARD]).toBeTypeOf('number');
  });

  it('shows a controller’s input and still runs its bindings without it (On Air)', async () => {
    const context = setup();
    await tick();
    const { bind, fake, runtime, state, last, layer } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    const before = last();
    runtime.startTest({ kind: 'keyboard' });
    fake.key('KeyA');
    expect(state().test?.rows).toEqual([
      { control: { type: 'key', code: 'KeyA' }, raw: 1, pressed: true },
    ]);
    expect(last()).not.toBe(before);
    expect(last()?.visible).toEqual({ [layer().id]: false });
  });

  it('lets go of what is held when it starts, and keeps the live values', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind, project, spec } = await context;
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    bind(PAD, { type: 'axis', index: 0 }, '/angle', { step: 100 });
    fake.setPads([moved(pad(0), { axis: [0, 1] })]);
    fake.frame(1000);
    fake.frame(1100);
    expect(runtime.engine.moving()).toBe(true);
    const held = runtime.engine.stable(project(), spec('/angle'));
    expect(held).toBeCloseTo(10);
    runtime.listenOnly(true);
    expect(runtime.engine.moving()).toBe(false);
    fake.frame(1200);
    fake.frame(1300);
    expect(runtime.engine.stable(project(), spec('/angle'))).toBe(held);
    const count = runtime.state.getState().liveVersion;
    runtime.listenOnly(true);
    expect(runtime.state.getState().liveVersion).toBe(count);
  });

  it('gives Learn the input first', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    runtime.listenOnly(true);
    runtime.startLearn();
    fake.key('KeyA');
    expect(state().learn?.captured?.control).toEqual({
      type: 'key',
      code: 'KeyA',
    });
    expect(state().listenOnly).toBe(true);
  });
});

describe('devices', () => {
  it('tests an unpaired MIDI port by device', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1', 'Launchpad');
    runtime.startTest({ kind: 'midi', port: 'in-1', name: 'Launchpad' });
    fake.midi('in-1', [0xb0, 7, 64]);
    expect(state().test?.rows).toEqual([
      { control: cc(7), raw: 64, pressed: true },
    ]);
  });

  it('lists connected devices with the controller each feeds', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state, project } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1', 'Launchpad');
    fake.plugInput('in-2', 'Faders');
    fake.unplug('in-2');
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    expect(connectedDevices(state(), project())).toEqual([
      {
        device: { kind: 'midi', port: 'in-1', name: 'Launchpad' },
        controller: undefined,
      },
      {
        device: {
          kind: 'gamepad',
          slot: 0,
          model: 'Xbox Controller',
          standard: true,
        },
        controller: PAD,
      },
    ]);
  });

  it('proposes a pairing: the input, and the output of the same name', () => {
    const state = {
      midi: {
        permission: 'granted' as const,
        inputs: [{ id: 'in-1', name: 'Launchpad', connected: true }],
        outputs: [
          { id: 'out-9', name: 'Other', connected: true },
          { id: 'out-1', name: 'Launchpad', connected: true },
        ],
      },
    };
    expect(
      devicePairing(state, { kind: 'midi', port: 'in-1', name: 'Launchpad' }),
    ).toEqual({
      kind: 'midi',
      input: { id: 'in-1', name: 'Launchpad' },
      output: { id: 'out-1', name: 'Launchpad' },
    });
    expect(
      devicePairing(state, {
        kind: 'gamepad',
        slot: 0,
        model: 'Pad',
        standard: false,
      }),
    ).toEqual({ kind: 'gamepad', model: 'Pad' });
  });

  it('pairs no output of a similar name only', () => {
    const state = {
      midi: {
        permission: 'granted' as const,
        inputs: [{ id: 'in-1', name: 'Launchpad', connected: true }],
        outputs: [
          { id: 'out-1', name: 'Launchpad MIDI 2', connected: true },
          { id: 'out-2', name: 'launchpad', connected: true },
        ],
      },
    };
    expect(
      devicePairing(state, { kind: 'midi', port: 'in-1', name: 'Launchpad' }),
    ).toEqual({
      kind: 'midi',
      input: { id: 'in-1', name: 'Launchpad' },
      output: null,
    });
  });
});

describe('MIDI', () => {
  it('asks for access only when a paired MIDI controller needs it or the user asks', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    expect(fake.requests()).toBe(0);
    expect(state().midi.permission).toBe('required');
    await runtime.connectMidi();
    expect(state().midi.permission).toBe('granted');
    await runtime.connectMidi();
    expect(fake.requests()).toBe(1);
  });

  it('reports denied or unavailable access', async () => {
    const denied = setup('deny');
    await tick();
    const a = await denied;
    await a.runtime.connectMidi();
    expect(a.state().midi.permission).toBe('denied');
    const none = setup('none');
    await tick();
    const b = await none;
    await b.runtime.connectMidi();
    expect(b.state().midi.permission).toBe('unavailable');
  });

  it('routes a paired input port to its controller’s bindings, and lets go when it is unplugged', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state, bind, last, spec } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1', 'Launch Control');
    fake.plugOutput('out-1', 'Launch Control');
    expect(state().midi.inputs).toEqual([
      { id: 'in-1', name: 'Launch Control', connected: true },
    ]);
    expect(availability(state(), MIDI)).toEqual({ state: 'not-paired' });
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'Launch Control' },
      output: { id: 'out-1', name: 'Launch Control' },
    });
    expect(availability(state(), MIDI)).toEqual({
      state: 'connected',
      standard: true,
    });
    expect(fake.listening('in-1')).toBe(true);
    const fader = bind(MIDI, cc(7), '/opacity');
    fake.midi('in-1', [0xb0, 7, 127]);
    fake.midi('in-1', [0xb0, 7, 0]);
    const opacity = targetKey(spec('/opacity').target);
    expect(last()?.values[opacity]).toBe(0);
    fake.midi('in-1', [0xf8]);
    fake.unplug('in-1');
    expect(availability(state(), MIDI)).toEqual({ state: 'disconnected' });
    expect(fake.listening('in-1')).toBe(false);
    expect(runtime.engine.pickup(fader.id).picked).toBe(false);
  });

  it('sends feedback to the paired output, coalesced, changes only, and ignores its echo', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind, last } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1');
    fake.plugOutput('out-1');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: { id: 'out-1', name: 'out' },
    });
    bind(MIDI, { type: 'note', channel: 1, number: 36 }, '/visible', {
      feedback: true,
      behavior: 'toggle',
    });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([{ port: 'out-1', data: [0x90, 36, 127] }]);
    fake.midi('in-1', [0x90, 36, 100]);
    fake.midi('in-1', [0x90, 36, 0]);
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent.at(-1)).toEqual({ port: 'out-1', data: [0x90, 36, 0] });
    const count = fake.sent.length;
    const before = last();
    fake.midi('in-1', [0x90, 36, 0]);
    expect(last()).toBe(before);
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toHaveLength(count);
  });

  it('sends nothing once closed', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1');
    fake.plugOutput('out-1');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: { id: 'out-1', name: 'out' },
    });
    bind(MIDI, { type: 'note', channel: 1, number: 36 }, '/visible', {
      feedback: true,
      behavior: 'toggle',
    });
    await vi.advanceTimersByTimeAsync(40);
    const shown = { port: 'out-1', data: [0x90, 36, 127] };
    expect(fake.sent).toEqual([shown]);
    const off = { port: 'out-1', data: [0x90, 36, 0] };
    fake.midi('in-1', [0x90, 36, 100]);
    fake.midi('in-1', [0x90, 36, 0]);
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([shown, off]);
    fake.midi('in-1', [0x90, 36, 100]);
    runtime.dispose();
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([shown, off]);
  });

  it('sends nothing asked for after closing', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1');
    fake.plugOutput('out-1');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: { id: 'out-1', name: 'out' },
    });
    bind(MIDI, { type: 'note', channel: 1, number: 36 }, '/visible', {
      feedback: true,
      behavior: 'toggle',
    });
    await vi.advanceTimersByTimeAsync(40);
    fake.midi('in-1', [0x90, 36, 100]);
    await vi.advanceTimersByTimeAsync(40);
    const before = [...fake.sent];
    runtime.dispose();
    runtime.refresh();
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual(before);
  });

  it('sends feedback along the slider on a Log setting', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind, store, layer } = await context;
    store.commit(addEffect(layer().id, 'distort.blur', testId(90) as EffectId));
    await runtime.connectMidi();
    fake.plugInput('in-1');
    fake.plugOutput('out-1');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: { id: 'out-1', name: 'out' },
    });
    bind(MIDI, cc(7), `${testId(90)}/radius`, { feedback: true });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([{ port: 'out-1', data: [0xb0, 7, 85] }]);
  });

  it('does not send feedback without an output or a feedback binding', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: null,
    });
    bind(MIDI, cc(1), '/opacity', { feedback: true });
    bind(MIDI, cc(2), '/opacity');
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([]);
  });

  it('sends the feedback paired before access once access comes, its input unplugged', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind } = await context;
    fake.plugOutput('out-1');
    await runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: { id: 'out-1', name: 'out' },
    });
    bind(MIDI, { type: 'note', channel: 1, number: 36 }, '/visible', {
      feedback: true,
      behavior: 'toggle',
    });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([]);
    await runtime.connectMidi();
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([{ port: 'out-1', data: [0x90, 36, 127] }]);
  });

  it('connects MIDI by itself when the project has a paired MIDI controller', async () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    store.commit(addController(MIDI, 'midi'));
    const api = quietPairingApi();
    await api.pairController(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output: null,
    });
    const fake = fakeDevices();
    const runtime = createControlsRuntime({
      store,
      api,
      devices: fake.devices,
      client: { live: () => undefined },
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.requests()).toBe(1);
    expect(runtime.state.getState().pairings[MIDI]?.kind).toBe('midi');
    await runtime.pair(MIDI, null);
    expect(runtime.state.getState().pairings).toEqual({});
    expect(await api.controllerPairings([MIDI])).toEqual({});
    runtime.dispose();
  });
});

describe('the MIDI clock device', () => {
  it('hands on the clock messages of the paired device only, never as control input', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    await runtime.connectMidi();
    fake.plugInput('clock-in', 'Clock box');
    fake.plugInput('other', 'Pads');
    const heard: number[] = [];
    const stop = runtime.onClock((status) => heard.push(status));
    fake.midi('clock-in', [0xf8]);
    expect(heard).toEqual([]);
    await runtime.pair(MIDI_CLOCK_KEY, {
      kind: 'midi',
      input: { id: 'clock-in', name: 'Clock box' },
      output: null,
    });
    expect(midiClockDevice(state())).toEqual({
      id: 'clock-in',
      name: 'Clock box',
      connected: true,
    });
    runtime.startLearn();
    fake.midi('clock-in', [0xfa]);
    fake.midi('clock-in', [0xf8]);
    fake.midi('other', [0xf8]);
    fake.midi('clock-in', [0x90, 36, 100]);
    expect(heard).toEqual([0xfa, 0xf8]);
    expect(state().learn?.captured?.control).toEqual({
      type: 'note',
      channel: 1,
      number: 36,
    });
    stop();
    fake.midi('clock-in', [0xf8]);
    expect(heard).toHaveLength(2);
    fake.unplug('clock-in');
    expect(midiClockDevice(state())?.connected).toBe(false);
  });

  it('loads the device kept for this computer with the controllers, and connects MIDI', async () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const api = quietPairingApi();
    await api.pairController(MIDI_CLOCK_KEY, {
      kind: 'midi',
      input: { id: 'clock-in', name: 'Clock box' },
      output: null,
    });
    const fake = fakeDevices();
    const runtime = createControlsRuntime({
      store,
      api,
      devices: fake.devices,
      client: { live: () => undefined },
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.requests()).toBe(1);
    expect(midiClockDevice(runtime.state.getState())).toEqual({
      id: 'clock-in',
      name: 'Clock box',
      connected: false,
    });
    runtime.dispose();
  });
});

describe('game controllers', () => {
  it('are revealed by a press, pair by model, and drive a Rate stick each frame', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state, bind, project, spec } = await context;
    fake.setPads([pad(0)]);
    expect(state().pads).toEqual([
      { slot: 0, model: 'Xbox Controller', standard: true },
    ]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    expect(availability(state(), PAD)).toEqual({
      state: 'connected',
      standard: true,
    });
    bind(PAD, { type: 'axis', index: 0 }, '/angle', { step: 100 });
    fake.setPads([moved(pad(0), { axis: [0, 1] })]);
    fake.frame(1000);
    fake.frame(1100);
    fake.frame(1200);
    expect(runtime.engine.stable(project(), spec('/angle'))).toBeCloseTo(20);
    fake.frame(5000);
    expect(runtime.engine.stable(project(), spec('/angle'))).toBeCloseTo(30);
    expect(fake.waitingFrames()).toBe(1);
    fake.setPads([pad(0)]);
    fake.frame(1600);
    expect(runtime.engine.moving()).toBe(false);
  });

  it('read up as up on a standard layout’s vertical sticks only', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind, last, spec } = await context;
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    bind(PAD, { type: 'axis', index: 1 }, '/opacity', { mode: 'absolute' });
    bind(PAD, { type: 'axis', index: 2 }, '/angle', { mode: 'absolute' });
    const opacity = () => last()?.values[targetKey(spec('/opacity').target)];
    const angle = () => last()?.values[targetKey(spec('/angle').target)];
    fake.setPads([
      moved(moved(pad(0), { axis: [1, -1] }), {
        axis: [2, HALFWAY_OUT_OF_DEAD_ZONE],
      }),
    ]);
    fake.frame(0);
    expect(opacity()).toBeCloseTo(1);
    expect(angle()).toBeCloseTo(270);
    const plain = { ...pad(0), mapping: '' };
    fake.setPads([plain]);
    fake.frame(100);
    fake.setPads([moved(plain, { axis: [1, -1] })]);
    fake.frame(200);
    expect(opacity()).toBeCloseTo(0);
  });

  it('two of the same model need a slot chosen before bindings follow', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state, bind, last, layer } = await context;
    fake.setPads([pad(0), pad(1)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    expect(availability(state(), PAD)).toEqual({
      state: 'ambiguous',
      slots: [0, 1],
    });
    bind(PAD, { type: 'button', index: 0 }, '/visible');
    const before = last();
    fake.setPads([moved(pad(0), { button: [0, 1] }), pad(1)]);
    fake.frame(0);
    expect(last()).toBe(before);
    runtime.chooseSlot(PAD, 1);
    expect(availability(state(), PAD)).toEqual({
      state: 'connected',
      standard: true,
    });
    fake.setPads([pad(0), moved(pad(1), { button: [0, 1] })]);
    fake.frame(16);
    expect(last()?.visible).toEqual({ [layer().id]: false });
    fake.setPads([]);
    expect(availability(state(), PAD)).toEqual({ state: 'disconnected' });
  });

  it('has no access on a runtime without game controllers', () => {
    const base = {
      midi: { permission: 'granted' as const, inputs: [], outputs: [] },
      osc: 'off' as const,
      pads: [],
      slots: {},
      gamepadAccess: false,
    };
    expect(
      availability(
        { ...base, pairings: { [PAD]: { kind: 'gamepad', model: 'X' } } },
        PAD,
      ),
    ).toEqual({ state: 'no-access' });
    expect(
      availability(
        {
          ...base,
          midi: { ...base.midi, permission: 'denied' },
          pairings: {
            [MIDI]: {
              kind: 'midi',
              input: { id: 'a', name: 'a' },
              output: null,
            },
          },
        },
        MIDI,
      ),
    ).toEqual({ state: 'no-access' });
    expect(availability({ ...base, pairings: {} }, KEYBOARD)).toEqual({
      state: 'connected',
      standard: true,
    });
  });
});

describe('saved changes, Execute, and closing', () => {
  it('a typed edit drops the live value, and the preview follows', async () => {
    const context = setup();
    await tick();
    const { fake, bind, store, layer, last, spec } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity', {
      behavior: 'fixed',
      fixed: 0.2,
    });
    fake.key('KeyA');
    const opacity = targetKey(spec('/opacity').target);
    expect(last()?.values[opacity]).toBe(0.2);
    store.commit(setLayerSetting(layer().id, 'opacity', 0.5));
    expect(last()?.values[opacity]).toBeUndefined();
  });

  it('Execute runs a binding through its normal path', async () => {
    const context = setup();
    await tick();
    const { runtime, bind, last, layer } = await context;
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    runtime.execute(binding.id, 1);
    expect(last()?.visible).toEqual({ [layer().id]: false });
    runtime.execute(id(99) as BindingId, 1);
  });

  it('closing lets go of every live value', async () => {
    const context = setup();
    await tick();
    const { runtime, bind, fake, last } = await context;
    bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    fake.key('KeyA');
    runtime.dispose();
    expect(last()).toEqual({
      values: {},
      offsets: {},
      visible: {},
      switches: {},
      colors: {},
    });
  });
});

describe('bug fixes', () => {
  it('Learn never takes a key release', () => {
    expect(
      learnable({ control: { type: 'key', code: 'Enter' }, raw: 0 }, false),
    ).toBe(false);
  });
});

describe('the device test, by device', () => {
  it('ignores another MIDI port and another game controller slot', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state } = await context;
    await runtime.connectMidi();
    fake.plugInput('in-1');
    fake.plugInput('in-2');
    runtime.startTest({ kind: 'midi', port: 'in-1', name: 'in-1' });
    fake.midi('in-2', [0xb0, 7, 64]);
    expect(state().test?.rows).toEqual([]);
    fake.setPads([pad(0), pad(1)]);
    runtime.startTest({
      kind: 'gamepad',
      slot: 0,
      model: 'Xbox Controller',
      standard: true,
    });
    fake.setPads([pad(0), moved(pad(1), { button: [0, 1] })]);
    fake.frame(0);
    expect(state().test?.rows).toEqual([]);
  });
});

describe('edges of availability and Learn', () => {
  it('reads a paired input missing from the list as disconnected', () => {
    expect(
      availability(
        {
          midi: { permission: 'granted', inputs: [], outputs: [] },
          osc: 'off',
          pads: [],
          slots: {},
          gamepadAccess: true,
          pairings: {
            [MIDI]: {
              kind: 'midi',
              input: { id: 'gone', name: 'gone' },
              output: null,
            },
          },
        },
        MIDI,
      ),
    ).toEqual({ state: 'disconnected' });
  });

  it('takes nothing exactly at a dead zone or at half a button', () => {
    const axis = { type: 'axis', index: 0 } as const;
    expect(learnable({ control: axis, raw: 0.15 }, false)).toBe(false);
    const trigger = { type: 'button', index: 7 } as const;
    expect(learnable({ control: trigger, raw: 0.05 }, true)).toBe(false);
    const button = { type: 'button', index: 0 } as const;
    expect(learnable({ control: button, raw: 0.5 }, false)).toBe(false);
  });

  it('learns with the dead zones of the controller the device feeds', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, state, store } = await context;
    store.commit(setDeadZone(PAD, [{ type: 'axis', index: 0 }], 0.45));
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    runtime.startLearn();
    fake.setPads([moved(pad(0), { axis: [0, 0.4] })]);
    fake.frame(0);
    expect(state().learn?.captured).toBeUndefined();
  });

  it('keeps the first of two axes moved as far', () => {
    const a = { control: { type: 'axis', index: 0 } as const, raw: 0.5 };
    const b = { control: { type: 'axis', index: 1 } as const, raw: -0.5 };
    expect(strongestAxis([a, b], true)).toEqual([a]);
  });

  it('runs two sticks moved in one frame, outside Learn', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind, last, spec } = await context;
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    bind(PAD, { type: 'axis', index: 0 }, '/opacity', { mode: 'absolute' });
    bind(PAD, { type: 'axis', index: 1 }, '/angle', { mode: 'absolute' });
    fake.setPads([
      moved(moved(pad(0), { axis: [0, HALFWAY_OUT_OF_DEAD_ZONE] }), {
        axis: [1, 1],
      }),
    ]);
    fake.frame(0);
    expect(Object.keys(last()?.values ?? {}).sort()).toEqual(
      [
        targetKey(spec('/opacity').target),
        targetKey(spec('/angle').target),
      ].sort(),
    );
  });
});

describe('MIDI, at the edges', () => {
  async function paired(output: { id: string; name: string } | null) {
    const pending = setup();
    await tick();
    const context = await pending;
    await context.runtime.connectMidi();
    context.fake.plugInput('in-1');
    context.fake.plugOutput('out-1');
    await context.runtime.pair(MIDI, {
      kind: 'midi',
      input: { id: 'in-1', name: 'in' },
      output,
    });
    return context;
  }
  const out = { id: 'out-1', name: 'out' };
  const note = { type: 'note', channel: 1, number: 36 } as const;

  it('ignores the echo of a press it sent, but not after ECHO', async () => {
    const { fake, bind, last } = await paired(out);
    bind(MIDI, note, '/visible', { feedback: true, behavior: 'toggle' });
    await vi.advanceTimersByTimeAsync(40);
    const before = last();
    fake.midi('in-1', [0x90, 36, 127]);
    expect(last()).toBe(before);
    fake.midi('in-1', [0x90, 36, 0]);
    await vi.advanceTimersByTimeAsync(90);
    fake.midi('in-1', [0x90, 36, 127]);
    expect(last()).not.toBe(before);
  });

  it('sends nothing for a binding without feedback, even with an output', async () => {
    const { fake, bind } = await paired(out);
    bind(MIDI, cc(1), '/opacity');
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([]);
  });

  it('sends nothing for a controller paired without an output', async () => {
    const { fake, bind } = await paired(null);
    bind(MIDI, cc(1), '/opacity', { feedback: true });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([]);
  });

  it('sends nothing for a controller not paired', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind } = await context;
    await runtime.connectMidi();
    fake.plugOutput('out-1');
    bind(MIDI, cc(1), '/opacity', { feedback: true });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([]);
  });

  it('sends nothing to a paired output that is not there', async () => {
    const { fake, bind } = await paired({ id: 'out-9', name: 'gone' });
    bind(MIDI, cc(1), '/opacity', { feedback: true });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toEqual([]);
  });

  it('sends only the feedback that changed', async () => {
    const { fake, bind } = await paired(out);
    bind(MIDI, note, '/visible', { feedback: true, behavior: 'toggle' });
    bind(MIDI, cc(1), '/opacity', { feedback: true });
    await vi.advanceTimersByTimeAsync(40);
    const count = fake.sent.length;
    fake.midi('in-1', [0x90, 36, 100]);
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent.slice(count)).toEqual([
      { port: 'out-1', data: [0x90, 36, 0] },
    ]);
  });

  it('sends changes at most once per gap', async () => {
    const { fake, bind } = await paired(out);
    bind(
      MIDI,
      cc(30),
      '/opacity',
      { feedback: true, step: 0.1, invert: true },
      'relative',
    );
    await vi.advanceTimersByTimeAsync(40);
    const count = fake.sent.length;
    const turn = () => {
      fake.midi('in-1', [0xb0, 30, 1]);
    };
    turn();
    await vi.advanceTimersByTimeAsync(10);
    turn();
    await vi.advanceTimersByTimeAsync(25);
    turn();
    await vi.advanceTimersByTimeAsync(10);
    expect(fake.sent.length - count).toBe(1);
  });

  it('sends feedback again when a controller comes back, and only then', async () => {
    const { fake, bind, runtime } = await paired(out);
    bind(MIDI, note, '/visible', { feedback: true, behavior: 'toggle' });
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toHaveLength(1);
    fake.setPads([pad(0, 'Other')]);
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toHaveLength(1);
    fake.setPads([pad(0), pad(1)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    runtime.chooseSlot(PAD, 1);
    await vi.advanceTimersByTimeAsync(40);
    expect(fake.sent).toHaveLength(2);
  });

  it('keeps what a controller holds when another one is paired', async () => {
    const { fake, bind, runtime } = await paired(out);
    const fader = bind(MIDI, cc(7), '/opacity');
    fake.midi('in-1', [0xb0, 7, 127]);
    expect(runtime.engine.pickup(fader.id).picked).toBe(true);
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    expect(runtime.engine.pickup(fader.id).picked).toBe(true);
  });

  it('listens to each port once, however often the ports change', async () => {
    const context = setup();
    await tick();
    const { fake, runtime } = await context;
    let listens = 0;
    const request = fake.devices.requestMidi.bind(fake.devices);
    fake.devices.requestMidi = async () => {
      const access = await request();
      return (
        access && {
          ...access,
          inputs: () =>
            access.inputs().map((port) => ({
              ...port,
              listen: (onMessage: (data: Uint8Array) => void) => {
                listens += 1;
                return port.listen(onMessage);
              },
            })),
        }
      );
    };
    fake.plugInput('in-1');
    await runtime.connectMidi();
    fake.plugInput('in-2');
    fake.plugOutput('out-1');
    expect(listens).toBe(2);
  });

  it('takes no MIDI access granted after closing', async () => {
    const context = setup();
    await tick();
    const { fake, runtime } = await context;
    fake.plugInput('in-1');
    const connecting = runtime.connectMidi();
    runtime.dispose();
    await connecting;
    expect(fake.listening('in-1')).toBe(false);
  });
});

describe('display frames', () => {
  it('keep polling while a game controller is there, and stop without one', async () => {
    const context = setup();
    await tick();
    const { fake } = await context;
    fake.setPads([pad(0)]);
    fake.frame(0);
    expect(fake.waitingFrames()).toBe(1);
    fake.setPads([]);
    fake.frame(16);
    expect(fake.waitingFrames()).toBe(0);
  });

  it('move a Rate stick by the time between them', async () => {
    const context = setup();
    await tick();
    const { fake, runtime, bind, project, spec } = await context;
    fake.setPads([pad(0)]);
    await runtime.pair(PAD, { kind: 'gamepad', model: 'Xbox Controller' });
    bind(PAD, { type: 'axis', index: 0 }, '/angle', { step: 100 });
    fake.setPads([moved(pad(0), { axis: [0, 1] })]);
    fake.frame(0);
    fake.frame(16);
    fake.frame(32);
    expect(runtime.engine.stable(project(), spec('/angle'))).toBeCloseTo(3.2);
  });

  it('close without error once they stopped', async () => {
    const context = setup();
    await tick();
    const { fake, runtime } = await context;
    fake.frame(0);
    expect(fake.waitingFrames()).toBe(0);
    expect(() => {
      runtime.dispose();
    }).not.toThrow();
  });
});
