import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStore } from 'zustand';
import { addBinding, addController } from '../../domain/binding-edits';
import { allTargets, newBinding, targetKey } from '../../domain/bindings';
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
import { addEffect } from '../../domain/effect-edits';
import { setLayerSetting } from '../../domain/edits';
import type { EffectId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import type { PointId } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import { sequentialIds } from '../../domain/test-ids';
import { ControlsProvider, type ControlsScope } from './controls-scope';
import { BindingCard } from './BindingSettings';
import { controllerName } from './binding-words';
import { rawAt, stepRaw } from './BindingTest';
import { createControlsRuntime } from '../controls/controls-runtime';
import { fakeDevices } from '../controls/test-devices';
import { newProject, quietPairingApi, chooseIn } from '../test-kit';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIDI = id(60) as ControllerId;

function Shown({
  id: shown,
  scope,
}: {
  id: BindingId | undefined;
  scope: ControlsScope;
}) {
  const binding = useStore(scope.store, (state) =>
    state.project.bindings.find((entry) => entry.id === shown),
  );
  return binding ? (
    <BindingCard
      binding={binding}
      scope={scope}
      open
      onToggle={() => undefined}
    />
  ) : null;
}

function open() {
  const store = createProjectStore(newProject());
  const devices = fakeDevices({ midi: 'grant' });
  const runtime = createControlsRuntime({
    store,
    api: quietPairingApi(),
    devices: devices.devices,
    client: { live: () => undefined },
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
    act(() => {
      store.commit(addBinding(binding));
    });
    return binding;
  };
  const scope: ControlsScope = {
    runtime,
    store,
    newId: sequentialIds(500),
    shownBinding: undefined,
    showBinding: () => undefined,
  };
  const view = (binding?: BindingId) => (
    <ControlsProvider value={scope}>
      <Shown id={binding} scope={scope} />
    </ControlsProvider>
  );
  const rendered = render(view());
  const region = (name: string | RegExp) => screen.getByRole('group', { name });
  const labels = () => store.getState().undoStack.map((entry) => entry.label);
  return {
    store,
    devices,
    runtime,
    project,
    spec,
    bind,
    region,
    labels,
    rerender: (binding?: BindingId) => {
      rendered.rerender(view(binding));
    },
  };
}

describe('binding settings in the inspector', () => {
  it('edits behavior, range (refusing a reversed one), Invert, and Reset range', () => {
    const { region, bind, rerender, project, labels } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity');
    rerender(binding.id);
    const inspector = region('Binding A → Layer 1 › Opacity (%)');
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Behavior' }),
      'step',
    );
    expect(project().bindings[0]!.behavior).toBe('step');
    const min = within(inspector).getByRole('textbox', { name: 'Minimum (%)' });
    fireEvent.change(min, { target: { value: '20' } });
    fireEvent.keyDown(min, { key: 'Enter' });
    expect(project().bindings[0]!.min).toBe(0.2);
    const max = within(inspector).getByRole('textbox', { name: 'Maximum (%)' });
    fireEvent.change(max, { target: { value: '10' } });
    fireEvent.keyDown(max, { key: 'Enter' });
    expect(within(inspector).getByRole('alert')).toHaveTextContent(
      'Minimum must not be more than maximum.',
    );
    expect(project().bindings[0]!.max).toBe(1);
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Reset range' }),
    );
    expect(project().bindings[0]!.min).toBe(0);
    const size = within(inspector).getByRole('textbox', {
      name: 'Step size (%)',
    });
    fireEvent.change(size, { target: { value: '25' } });
    fireEvent.keyDown(size, { key: 'Enter' });
    expect(project().bindings[0]!.step).toBe(0.25);
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Direction' }),
      'down',
    );
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'At the end' }),
      'loop',
    );
    expect(project().bindings[0]).toMatchObject({
      stepUp: false,
      stepEnd: 'loop',
    });
    expect(labels()).toContain('binding.range');
    expect(
      within(inspector).queryByRole('checkbox', {
        name: 'Send feedback to the controller',
      }),
    ).toBeNull();
    expect(inspector).not.toHaveTextContent(
      /A press|Feedback is only|Ready|Current value/,
    );
  });

  it('a card: its line shows the control and the behavior, the controller in the tooltip, and the actions', () => {
    const { region, bind, rerender } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity', {
      behavior: 'fixed',
    });
    rerender(binding.id);
    const card = region('Binding A → Layer 1 › Opacity (%)');
    const line = within(card).getByRole('button', {
      name: 'A (Computer keyboard) · Fixed value',
    });
    expect(line).toHaveAttribute('aria-expanded', 'true');
    expect(line).toHaveAttribute('data-tip', 'Computer keyboard');
    expect(line).toHaveTextContent('Fixed value');
    expect(line).not.toHaveTextContent('Computer keyboard');
    const actions = within(card).getByRole('group', {
      name: 'Actions for A → Layer 1 › Opacity (%)',
    });
    expect(
      within(actions)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Reassign control', 'Reassign target', 'Delete binding']);
    expect(within(line).getAllByRole('img')).toHaveLength(1);
    expect(within(card).queryByRole('status')).toBeNull();
    expect(within(card).queryByRole('group', { name: 'Test' })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Press' })).toBeVisible();
  });

  it('has sliders for the range and the fixed value, in the setting’s unit; a drag is one Undo step', () => {
    const { region, bind, rerender, project, labels } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity', {
      behavior: 'step',
    });
    rerender(binding.id);
    let inspector = region(/^Binding A →/);
    const before = labels().length;
    const min = within(inspector).getByRole('slider', { name: 'Minimum (%)' });
    expect(min).toHaveAttribute('max', '100');
    fireEvent.change(min, { target: { value: '30' } });
    fireEvent.change(min, { target: { value: '20' } });
    expect(project().bindings[0]!.min).toBe(0.2);
    expect(labels()).toHaveLength(before + 1);
    const max = within(inspector).getByRole('slider', { name: 'Maximum (%)' });
    fireEvent.change(max, { target: { value: '10' } });
    expect(project().bindings[0]!.max).toBe(1);
    expect(within(inspector).getAllByRole('alert')[0]).toHaveTextContent(
      'Minimum must not be more than maximum.',
    );
    const fixed = bind(KEYBOARD, { type: 'key', code: 'KeyB' }, '/opacity', {
      behavior: 'fixed',
    });
    rerender(fixed.id);
    inspector = region(/^Binding B →/);
    const bound = labels().length;
    const value = within(inspector).getByRole('slider', {
      name: 'Fixed value (%)',
    });
    fireEvent.change(value, { target: { value: '40' } });
    fireEvent.change(value, { target: { value: '60' } });
    expect(project().bindings[1]!.fixed).toBe(0.6);
    expect(labels()).toHaveLength(bound + 1);
  });

  it('Toggle on a number: chosen under Behavior, it shows Minimum and Maximum', () => {
    const { region, bind, rerender, project } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity');
    rerender(binding.id);
    const inspector = region(/^Binding A →/);
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Behavior' }),
      'toggle',
    );
    expect(project().bindings[0]!.behavior).toBe('toggle');
    const min = within(inspector).getByRole('textbox', { name: 'Minimum (%)' });
    fireEvent.change(min, { target: { value: '30' } });
    fireEvent.keyDown(min, { key: 'Enter' });
    expect(project().bindings[0]!.min).toBeCloseTo(0.3);
    expect(
      within(inspector).getByRole('slider', { name: 'Maximum (%)' }),
    ).toBeVisible();
    expect(
      within(inspector).queryByRole('slider', { name: 'Fixed value (%)' }),
    ).toBeNull();
  });

  it('a fixed value: a number for a setting, Show or Hide for visibility', () => {
    const { region, bind, rerender, project } = open();
    const opacity = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity');
    rerender(opacity.id);
    let inspector = region(/^Binding A →/);
    const fixed = within(inspector).getByRole('textbox', {
      name: 'Fixed value (%)',
    });
    fireEvent.change(fixed, { target: { value: '150' } });
    fireEvent.keyDown(fixed, { key: 'Enter' });
    expect(project().bindings[0]!.fixed).toBe(1);
    fireEvent.change(fixed, { target: { value: '30' } });
    fireEvent.keyDown(fixed, { key: 'Enter' });
    expect(project().bindings[0]!.fixed).toBeCloseTo(0.3);
    const visible = bind(KEYBOARD, { type: 'key', code: 'KeyB' }, '/visible', {
      behavior: 'fixed',
    });
    rerender(visible.id);
    inspector = region(/^Binding B →/);
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Fixed value' }),
      'hide',
    );
    expect(project().bindings[1]!.fixed).toBe(0);
  });

  it('Test runs Off Air through the normal path', () => {
    const { region, bind, rerender, runtime, project, spec } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible');
    rerender(binding.id);
    const inspector = region(/^Binding A →/);
    expect(runtime.engine.isLive(spec('/visible'))).toBe(false);
    fireEvent.click(within(inspector).getByRole('button', { name: 'Press' }));
    expect(runtime.engine.stable(project(), spec('/visible'))).toBe(0);
  });

  it('Test presses and lets go: a Hold ends hidden again', () => {
    const { region, bind, rerender, runtime, project, spec } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/visible', {
      behavior: 'hold',
    });
    rerender(binding.id);
    const inspector = region(/^Binding A →/);
    fireEvent.click(within(inspector).getByRole('button', { name: 'Press' }));
    expect(runtime.engine.stable(project(), spec('/visible'))).toBe(0);
  });

  it('a MIDI fader: input type, Invert, feedback, Send at a position', () => {
    const { region, bind, rerender, runtime, project, spec, store } = open();
    act(() => {
      store.commit(addController(MIDI, 'midi', 'Pads'));
    });
    const binding = bind(
      MIDI,
      { type: 'cc', channel: 1, number: 7 },
      '/opacity',
    );
    rerender(binding.id);
    const inspector = region(/^Binding CC 7/);
    const line = within(inspector).getByRole('button', { expanded: true });
    expect(
      within(line).getByRole('img', { name: 'Controller not connected' }),
    ).toBeVisible();
    expect(within(inspector).getByRole('status')).toHaveTextContent(
      'Controller not connected',
    );
    expect(
      within(inspector).getByText('Takes over once the control reaches 100%.'),
    ).toBeVisible();
    fireEvent.click(
      within(inspector).getByRole('checkbox', { name: 'Invert' }),
    );
    expect(project().bindings[0]!.invert).toBe(true);
    fireEvent.click(
      within(inspector).getByRole('checkbox', {
        name: 'Send feedback to the controller',
      }),
    );
    expect(project().bindings[0]!.feedback).toBe(true);
    expect(within(inspector).getByText('No output port paired')).toBeVisible();
    fireEvent.change(
      within(inspector).getByRole('slider', { name: 'Control position' }),
      { target: { value: '0' } },
    );
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Send 100%' }),
    );
    expect(runtime.engine.isLive(spec('/opacity'))).toBe(true);
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Reports as' }),
      'relative',
    );
    expect(project().bindings[0]).toMatchObject({
      input: 'relative',
      encoding: 'twos-complement',
    });
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Encoder type' }),
      'sign-bit',
    );
    expect(project().bindings[0]!.encoding).toBe('sign-bit');
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Step down' }),
    );
    expect(runtime.engine.stable(project(), spec('/opacity'))).toBe(1);
    fireEvent.click(
      within(inspector).getByRole('checkbox', { name: 'Invert' }),
    );
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Step down' }),
    );
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Step down' }),
    );
    fireEvent.click(within(inspector).getByRole('button', { name: 'Step up' }));
    expect(runtime.engine.stable(project(), spec('/opacity'))).toBeCloseTo(
      0.99,
    );
  });

  it('a stick: Mode, speed, Send and Release', () => {
    const { region, bind, rerender, runtime, project, spec, store } = open();
    act(() => {
      store.commit(addController(MIDI, 'gamepad', 'Pad'));
    });
    const binding = bind(MIDI, { type: 'axis', index: 0 }, '/opacity');
    rerender(binding.id);
    const inspector = region(/^Binding Left stick horizontal/);
    expect(inspector).not.toHaveTextContent(/Holding moves|Takes over/);
    const speed = within(inspector).getByRole('textbox', {
      name: 'Speed per second (%)',
    });
    fireEvent.change(speed, { target: { value: '100' } });
    fireEvent.keyDown(speed, { key: 'Enter' });
    expect(project().bindings[0]!.step).toBe(1);
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'Mode' }),
      'deflection',
    );
    fireEvent.change(
      within(inspector).getByRole('slider', { name: 'Control position' }),
      { target: { value: '100' } },
    );
    fireEvent.click(within(inspector).getByRole('button', { name: /^Send / }));
    expect(runtime.engine.live(project()).offsets).toEqual({
      [targetKey(spec('/opacity').target)]: 0.5,
    });
    fireEvent.click(within(inspector).getByRole('button', { name: 'Release' }));
    expect(runtime.engine.live(project()).offsets).toEqual({});
  });

  it('reassigns the target or the control at the top of the card, and removes the binding in two clicks', () => {
    const { region, bind, rerender, project, devices, labels } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity', {
      behavior: 'fixed',
    });
    rerender(binding.id);
    let inspector = region(/^Binding A →/);
    const target = () =>
      within(inspector).getByRole('button', { name: 'Reassign target' });
    expect(target()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(target());
    expect(target()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(target());
    expect(
      within(inspector).queryByRole('combobox', { name: 'New target' }),
    ).toBeNull();
    fireEvent.click(target());
    chooseIn(
      within(inspector).getByRole('combobox', { name: 'New target' }),
      `${project().scenes[0]!.layers[0]!.source.id}/angle`,
    );
    expect(project().bindings[0]).toMatchObject({
      target: { key: 'angle' },
      behavior: 'fixed',
      max: 360,
    });
    inspector = region(/^Binding A →/);
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Reassign control' }),
    );
    expect(
      within(inspector).queryByRole('button', { name: 'Press' }),
    ).toBeNull();
    act(() => {
      devices.key('KeyB');
    });
    expect(project().bindings).toHaveLength(1);
    expect(project().bindings[0]).toMatchObject({
      id: binding.id,
      control: { code: 'KeyB' },
    });
    inspector = region(/^Binding B →/);
    expect(
      within(inspector).getByRole('button', { name: 'Press' }),
    ).toBeVisible();
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Delete binding' }),
    );
    expect(project().bindings).toHaveLength(1);
    fireEvent.click(
      within(inspector).getByRole('button', { name: 'Confirm delete' }),
    );
    expect(project().bindings).toEqual([]);
    expect(labels().at(-1)).toBe('binding.remove');
  });
});

describe('Test helpers', () => {
  const project = newProject();
  const specs = allTargets(project);
  const spec = (key: string) =>
    specs.find((entry) => targetKey(entry.target).endsWith(key))!;
  const make = (
    key: string,
    change: Partial<Binding>,
    control: Control = { type: 'cc', channel: 1, number: 1 },
  ) => ({
    ...newBinding({
      id: id(90) as BindingId,
      controller: MIDI,
      control,
      spec: spec(key),
    }),
    ...change,
  });

  it('turns a position into each control’s raw reading', () => {
    expect(rawAt({ type: 'cc', channel: 1, number: 1 }, 0.5)).toBe(64);
    expect(rawAt({ type: 'note', channel: 1, number: 1 }, 1)).toBe(127);
    expect(rawAt({ type: 'pitch', channel: 1 }, 1)).toBe(16383);
    expect(rawAt({ type: 'axis', index: 0 }, 0)).toBe(-1);
    expect(rawAt({ type: 'button', index: 7 }, 0.25)).toBe(0.25);
    expect(rawAt({ type: 'key', code: 'KeyA' }, 1)).toBe(1);
  });

  it('finds the raw value of one encoder step each way', () => {
    const encoder = (
      encoding: 'twos-complement' | 'binary-offset' | 'sign-bit',
    ) =>
      make('/opacity', { input: 'relative', behavior: 'relative', encoding });
    expect(stepRaw(encoder('twos-complement'), true)).toBe(1);
    expect(stepRaw(encoder('twos-complement'), false)).toBe(127);
    expect(stepRaw(encoder('binary-offset'), true)).toBe(65);
    expect(stepRaw(encoder('binary-offset'), false)).toBe(63);
    expect(stepRaw(encoder('sign-bit'), false)).toBe(65);
    expect(stepRaw({ ...encoder('sign-bit'), encoding: null }, true)).toBe(1);
  });
});

describe('the Timeline note in the inspector', () => {
  it('says the Timeline drives the setting only while a lane drives it', () => {
    const { store, region, bind, rerender, project } = open();
    const binding = bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity');
    rerender(binding.id);
    const inspector = () => region('Binding A → Layer 1 › Opacity (%)');
    const note = 'Timeline drives this setting.';
    expect(within(inspector()).queryByText(note)).toBeNull();
    const layer = project().scenes[0]!.layers[0]!;
    act(() => {
      store.commit(
        addPoint(
          project().scenes[0]!.id,
          { owner: layer.id, key: 'opacity' },
          { id: id(90) as PointId, beat: 0, value: 0.5 },
        ),
      );
    });
    expect(within(inspector()).getByText(note)).toBeVisible();
  });

  it('says it on a Visible binding and on an on/off effect setting too', () => {
    const { store, region, bind, rerender, project } = open();
    const scene = () => project().scenes[0]!;
    const layer = () => scene().layers[0]!;
    const effect = id(70) as EffectId;
    act(() => {
      store.commit(addEffect(layer().id, 'color.invert', effect));
    });
    const lane = (owner: string, key: string, point: number) => {
      act(() => {
        const added = store.commit(
          addPoint(
            scene().id,
            { owner, key },
            { id: id(point) as PointId, beat: 0, value: true, shape: 'step' },
          ),
        );
        expect(added).toMatchObject({ ok: true });
      });
    };
    const note = 'Timeline drives this setting.';
    const visible = bind(KEYBOARD, { type: 'key', code: 'KeyV' }, '/visible');
    rerender(visible.id);
    const card = (name: RegExp) => region(name);
    expect(within(card(/^Binding V → /)).queryByText(note)).toBeNull();
    lane(layer().id, 'visible', 91);
    expect(within(card(/^Binding V → /)).getByText(note)).toBeVisible();
    const invert = bind(
      KEYBOARD,
      { type: 'key', code: 'KeyI' },
      '/invert-alpha',
    );
    rerender(invert.id);
    expect(within(card(/^Binding I → /)).queryByText(note)).toBeNull();
    lane(effect, 'invert-alpha', 92);
    expect(within(card(/^Binding I → /)).getByText(note)).toBeVisible();
  });
});

describe('the step size row', () => {
  const key = (code: string) => ({ type: 'key', code }) as const;

  const PAD = id(61) as ControllerId;
  const STICK: Control = { type: 'axis', index: 1 };

  it('shows only where the binding steps', () => {
    const { store, region, bind, rerender } = open();
    act(() => {
      store.commit(addController(MIDI, 'midi', 'Pads'));
      store.commit(addController(PAD, 'gamepad', 'Pad'));
    });
    const cases: [ControllerRef, Control, Partial<Binding>, Input?][] = [
      [KEYBOARD, key('KeyT'), { behavior: 'toggle' }],
      [KEYBOARD, key('KeyS'), { behavior: 'step' }],
      [
        MIDI,
        { type: 'cc', channel: 1, number: 7 },
        { behavior: 'relative', encoding: 'twos-complement' },
        'relative',
      ],
      [PAD, STICK, { mode: 'absolute' }],
      [PAD, STICK, { mode: 'rate' }],
    ];
    const rows = cases.map(([controller, control, change, input]) => {
      const binding = bind(controller, control, '/opacity', change, input);
      rerender(binding.id);
      const card = region(/^Binding .* → Layer 1 › Opacity \(%\)$/);
      return within(card)
        .queryAllByRole('textbox', { name: /^(Step size|Speed per second)/ })
        .map((box) => box.getAttribute('aria-label'));
    });
    expect(rows).toEqual([
      [],
      ['Step size (%)'],
      ['Step size (%)'],
      [],
      ['Speed per second (%)'],
    ]);
  });

  it('keeps a Rate speed between a hundredth of the range and ten ranges', () => {
    const { store, region, bind, rerender, project } = open();
    const layer = () => project().scenes[0]!.layers[0]!;
    act(() => {
      store.commit(addController(PAD, 'gamepad', 'Pad'));
      store.commit(
        addEffect(layer().id, 'color.hue-shift', id(70) as EffectId, () =>
          id(71),
        ),
      );
    });
    const binding = bind(PAD, STICK, '/hue', { mode: 'rate' });
    rerender(binding.id);
    const box = () =>
      within(region(/^Binding .* → .*Hue \(°\)$/)).getByRole('textbox', {
        name: 'Speed per second (°)',
      });
    const type = (value: string) => {
      fireEvent.change(box(), { target: { value } });
      fireEvent.keyDown(box(), { key: 'Enter' });
    };
    const step = () => project().bindings.at(-1)!.step;
    type('3600');
    expect(step()).toBe(3600);
    expect(box()).toHaveAttribute('aria-invalid', 'false');
    type('3601');
    expect(step()).toBe(3600);
    expect(box()).toHaveAttribute('aria-invalid', 'true');
    type('3.6');
    expect(step()).toBe(3.6);
    type('3.5');
    expect(step()).toBe(3.6);
    expect(box()).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('rows that show only where they fit', () => {
  const key = (code: string) => ({ type: 'key', code }) as const;
  const CC: Control = { type: 'cc', channel: 1, number: 7 };

  it('lists Reports as and Behavior only when there is a choice', () => {
    const { store, region, bind, rerender } = open();
    act(() => {
      store.commit(addController(MIDI, 'midi', 'Pads'));
    });
    const lists = (letter: RegExp) =>
      ['Reports as', 'Behavior'].filter(
        (name) =>
          within(region(letter)).queryByRole('combobox', { name }) !== null,
      );
    rerender(bind(KEYBOARD, key('KeyK'), '/opacity').id);
    expect(lists(/^Binding K → /)).toEqual(['Behavior']);
    rerender(bind(MIDI, CC, '/opacity').id);
    expect(lists(/^Binding CC 7/)).toEqual(['Reports as']);
    rerender(bind(MIDI, { ...CC, number: 8 }, '/visible', {}, 'momentary').id);
    expect(lists(/^Binding CC 8/)).toEqual(['Behavior']);
  });

  it('shows Minimum only for a number with a range to keep', () => {
    const { region, bind, rerender } = open();
    const minimum = (letter: string) =>
      within(region(new RegExp(`^Binding ${letter} → `))).queryByRole(
        'textbox',
        { name: /^Minimum/ },
      );
    rerender(
      bind(KEYBOARD, key('KeyT'), '/opacity', { behavior: 'toggle' }).id,
    );
    expect(minimum('T')).not.toBeNull();
    rerender(bind(KEYBOARD, key('KeyF'), '/opacity', { behavior: 'fixed' }).id);
    expect(minimum('F')).toBeNull();
    rerender(
      bind(KEYBOARD, key('KeyV'), '/visible', { behavior: 'toggle' }).id,
    );
    expect(minimum('V')).toBeNull();
  });

  it('a fixed Show or Hide: half way reads Show; Show sets it on', () => {
    const { region, bind, rerender, project } = open();
    const binding = bind(KEYBOARD, key('KeyB'), '/visible', {
      behavior: 'fixed',
      fixed: 0.5,
    });
    rerender(binding.id);
    const list = () =>
      within(region(/^Binding B →/)).getByRole('combobox', {
        name: 'Fixed value',
      });
    expect(list()).toHaveValue('show');
    chooseIn(list(), 'hide');
    expect(project().bindings[0]!.fixed).toBe(0);
    chooseIn(list(), 'show');
    expect(project().bindings[0]!.fixed).toBe(1);
  });

  it('says nothing of the output port once one is paired', () => {
    const { store, region, bind, rerender, runtime } = open();
    act(() => {
      store.commit(addController(MIDI, 'midi', 'Pads'));
    });
    rerender(bind(MIDI, CC, '/opacity', { feedback: true }).id);
    const missing = () =>
      within(region(/^Binding CC 7/)).queryByText('No output port paired');
    expect(missing()).not.toBeNull();
    act(() => {
      runtime.state.setState((state) => ({
        pairings: {
          ...state.pairings,
          [MIDI]: {
            kind: 'midi',
            input: { id: 'in', name: 'Pads' },
            output: { id: 'out', name: 'Pads' },
          },
        },
      }));
    });
    expect(missing()).toBeNull();
  });

  it('names the takeover point for an absolute control only, from the saved value', () => {
    const { store, region, bind, rerender, project } = open();
    act(() => {
      store.commit(addController(MIDI, 'midi', 'Pads'));
      store.commit(addController(id(61) as ControllerId, 'gamepad', 'Pad'));
      store.commit(
        setLayerSetting(project().scenes[0]!.layers[0]!.id, 'opacity', 0),
      );
    });
    const takeover = /^Takes over once/;
    rerender(bind(MIDI, CC, '/opacity', { min: 0.2 }).id);
    expect(
      within(region(/^Binding CC 7/)).getByText(takeover),
    ).toHaveTextContent('Takes over once the control reaches 0%.');
    rerender(
      bind(id(61) as ControllerId, { type: 'axis', index: 1 }, '/opacity', {
        mode: 'absolute',
      }).id,
    );
    expect(
      within(region(/^Binding .*vertical/)).queryByText(takeover),
    ).toBeNull();
    rerender(bind(KEYBOARD, key('KeyF'), '/opacity', { behavior: 'fixed' }).id);
    expect(within(region(/^Binding F → /)).queryByText(takeover)).toBeNull();
  });
});

describe('an OSC binding in the inspector', () => {
  const fader = { type: 'osc', address: '/fader1' } as const;

  it('says OSC is off, edits its address, and offers no feedback', () => {
    const { region, bind, rerender, project, labels } = open();
    rerender(bind(OSC, fader, '/opacity').id);
    const card = region(/^Binding \/fader1 → /);
    expect(within(card).getByRole('status')).toHaveTextContent('OSC is off');
    expect(
      within(card).getByRole('combobox', { name: 'Reports as' }),
    ).toBeVisible();
    expect(
      within(card).queryByRole('checkbox', { name: /feedback/ }),
    ).toBeNull();
    const address = within(card).getByRole('textbox', { name: 'Address' });
    fireEvent.change(address, { target: { value: '/mixer/2' } });
    fireEvent.keyDown(address, { key: 'Enter' });
    expect(project().bindings[0]!.control).toEqual({
      type: 'osc',
      address: '/mixer/2',
    });
    expect(labels()).toContain('binding.address');
  });

  it('refuses an address that does not start with a slash', () => {
    const { region, bind, rerender, project } = open();
    rerender(bind(OSC, fader, '/opacity').id);
    const card = region(/^Binding \/fader1 → /);
    const address = within(card).getByRole('textbox', { name: 'Address' });
    fireEvent.change(address, { target: { value: 'mixer' } });
    fireEvent.keyDown(address, { key: 'Enter' });
    expect(within(card).getByRole('alert')).toHaveTextContent(
      'Start with a slash, with no spaces.',
    );
    expect(project().bindings[0]!.control).toEqual(fader);
  });

  it('has no address field on a key', () => {
    const { region, bind, rerender } = open();
    rerender(bind(KEYBOARD, { type: 'key', code: 'KeyA' }, '/opacity').id);
    expect(
      within(region(/^Binding A → /)).queryByRole('textbox', {
        name: 'Address',
      }),
    ).toBeNull();
  });
});

describe('the name of a controller', () => {
  it('names the keyboard and OSC, and a missing controller', () => {
    const project = newProject();
    expect(controllerName(project, KEYBOARD)).toBe('Computer keyboard');
    expect(controllerName(project, OSC)).toBe('OSC');
    expect(controllerName(project, id(99) as ControllerId)).toBe(
      'Missing controller',
    );
  });
});
