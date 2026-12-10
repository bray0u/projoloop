import { describe, expect, it } from 'vitest';
import {
  addBinding,
  addController,
  removeBinding,
  setBindingSetting,
} from '../../domain/binding-edits';
import {
  allTargets,
  newBinding,
  targetKey,
  type TargetSpec,
} from '../../domain/bindings';
import {
  KEYBOARD,
  type Binding,
  type BindingId,
  type BindingTarget,
  type Control,
  type ControllerId,
  type ControllerRef,
  type Input,
  type ValueTarget,
} from '../../domain/definitions/controls';
import { setLayerSetting } from '../../domain/edits';
import { addEffect, setEffectParameter } from '../../domain/effect-edits';
import type { EffectId } from '../../domain/project';
import { createNewProject } from '../../domain/new-project';
import { setDeadZone } from '../../domain/dead-zones';
import { createProjectStore } from '../../domain/project-store';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import {
  createEngine,
  encoderSteps,
  isPress,
  mapped,
  outsideDeadZone,
  pickedUp,
  position,
} from './engine';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIDI = id(60) as ControllerId;
const PAD = id(61) as ControllerId;

function setup() {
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
  ): Binding => {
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
  const engine = createEngine();
  const send = (controller: ControllerRef, control: Control, raw: number) =>
    engine.input(project(), { controller, control, raw });
  const value = (key: string) => engine.stable(project(), spec(key));
  return { store, project, layer, spec, bind, engine, send, value };
}

const cc = (number: number): Control => ({ type: 'cc', channel: 1, number });
const key = (code: string): Control => ({ type: 'key', code });

describe('readings', () => {
  it('decodes endless encoders in each encoding', () => {
    expect(encoderSteps('twos-complement', 1)).toBe(1);
    expect(encoderSteps('twos-complement', 127)).toBe(-1);
    expect(encoderSteps('twos-complement', 64)).toBe(-64);
    expect(encoderSteps('binary-offset', 65)).toBe(1);
    expect(encoderSteps('binary-offset', 63)).toBe(-1);
    expect(encoderSteps('sign-bit', 1)).toBe(1);
    expect(encoderSteps('sign-bit', 65)).toBe(-1);
    expect(encoderSteps('sign-bit', 64 + 3)).toBe(-3);
  });

  it('treats a stick or trigger inside its dead zone as rest, and rescales outside', () => {
    expect(outsideDeadZone(0.1, 0.15)).toBe(0);
    expect(outsideDeadZone(-0.15, 0.15)).toBe(0);
    expect(outsideDeadZone(1, 0.15)).toBe(1);
    expect(outsideDeadZone(-1, 0.15)).toBe(-1);
    expect(outsideDeadZone(0.575, 0.15)).toBeCloseTo(0.5);
    expect(position({ type: 'axis', index: 0 }, 0.1)).toBe(0);
    expect(position({ type: 'button', index: 7 }, 0.04)).toBe(0);
    expect(position({ type: 'button', index: 7 }, 1)).toBe(1);
    expect(position(cc(1), 127)).toBe(1);
    expect(position({ type: 'pitch', channel: 1 }, 16383)).toBe(1);
    expect(position({ type: 'pitch', channel: 1 }, 0)).toBe(0);
  });

  it('reads presses', () => {
    expect(isPress({ type: 'note', channel: 1, number: 1 }, 1)).toBe(true);
    expect(isPress({ type: 'note', channel: 1, number: 1 }, 0)).toBe(false);
    expect(isPress(cc(1), 64)).toBe(true);
    expect(isPress(cc(1), 63)).toBe(false);
    expect(isPress(key('KeyA'), 1)).toBe(true);
    expect(isPress(key('KeyA'), 0.5)).toBe(false);
  });

  it('maps through the range, inverted when asked', () => {
    const binding = { min: 0.2, max: 0.6, invert: false } as Binding;
    expect(mapped(binding, 0)).toBe(0.2);
    expect(mapped(binding, 1)).toBeCloseTo(0.6);
    expect(mapped({ ...binding, invert: true }, 1)).toBe(0.2);
  });

  it('maps a fader along the curve of a Log setting, between the binding’s ends', () => {
    const binding = { min: 0.001, max: 0.5, invert: false } as Binding;
    const log = { range: { min: 0.001, max: 0.5 }, curve: 'log' } as const;
    expect(mapped(binding, 0, log)).toBe(0.001);
    expect(mapped(binding, 1, log)).toBe(0.5);
    expect(mapped(binding, 0.5, log)).toBeCloseTo(Math.sqrt(0.0005), 12);
    expect(mapped({ ...binding, invert: true }, 0.5, log)).toBeCloseTo(
      Math.sqrt(0.0005),
      12,
    );
    expect(mapped({ ...binding, min: 0.01, max: 0.1 }, 0.5, log)).toBeCloseTo(
      Math.sqrt(0.001),
      12,
    );
    expect(mapped(binding, 0.5, { ...log, curve: 'linear' })).toBeCloseTo(
      0.2505,
      12,
    );
  });

  it('picks up only on reaching or crossing the stable value', () => {
    expect(pickedUp({ picked: true }, 0, 1, 1)).toBe(true);
    expect(pickedUp({ picked: false }, 0.5, 0.501, 1)).toBe(true);
    expect(pickedUp({ picked: false }, 0.3, 0.5, 1)).toBe(false);
    expect(pickedUp({ picked: false, last: 0.3 }, 0.4, 0.5, 1)).toBe(false);
    expect(pickedUp({ picked: false, last: 0.4 }, 0.6, 0.5, 1)).toBe(true);
    expect(pickedUp({ picked: false, last: 0.7 }, 0.5, 0.5, 1)).toBe(true);
  });
});

describe('edges of the readings', () => {
  it('picks up within a two-hundredth of the range', () => {
    expect(pickedUp({ picked: false }, 0.5, 0, 100)).toBe(true);
    expect(pickedUp({ picked: false }, 0.4, 0, 100)).toBe(true);
    expect(pickedUp({ picked: false }, 0.6, 0, 100)).toBe(false);
  });

  it('reads an unknown binding as not picked up', () => {
    expect(createEngine().pickup(id(999) as BindingId)).toEqual({
      picked: false,
    });
  });
});

describe('an absolute fader', () => {
  it('never jumps: it takes over once it crosses the saved value, then follows', () => {
    const { bind, send, value, engine, project, spec } = setup();
    bind(MIDI, cc(7), '/opacity', { min: 0, max: 1 });
    expect(send(MIDI, cc(7), 0)).toBe(false);
    expect(send(MIDI, cc(7), 64)).toBe(false);
    expect(value('/opacity')).toBe(1);
    expect(engine.isLive(spec('/opacity'))).toBe(false);
    expect(send(MIDI, cc(7), 127)).toBe(true);
    expect(value('/opacity')).toBe(1);
    expect(send(MIDI, cc(7), 0)).toBe(true);
    expect(value('/opacity')).toBe(0);
    const binding = project().bindings[0]!;
    expect(engine.pickup(binding.id)).toEqual({ picked: true });
    expect(engine.live(project()).values).toEqual({
      [targetKey(spec('/opacity').target)]: 0,
    });
  });

  it('waits for a fader far from a setting saved at 0', () => {
    const { bind, send, store, layer, value } = setup();
    store.commit(setLayerSetting(layer().id, 'opacity', 0));
    bind(MIDI, cc(7), '/opacity', { min: 0, max: 1 });
    expect(send(MIDI, cc(7), 127)).toBe(false);
    expect(value('/opacity')).toBe(0);
  });

  it('judges near by the binding’s own range', () => {
    const { bind, send, store, layer } = setup();
    store.commit(setLayerSetting(layer().id, 'opacity', 0.75));
    bind(MIDI, cc(7), '/opacity', { min: 0.5, max: 1 });
    expect(send(MIDI, cc(7), 65)).toBe(false);
  });

  it('judges near along a linear setting as it is', () => {
    const { bind, send, store, layer } = setup();
    store.commit(setLayerSetting(layer().id, 'opacity', 0.003));
    bind(MIDI, cc(7), '/opacity', { min: 0, max: 1 });
    expect(send(MIDI, cc(7), 0)).toBe(true);
  });

  it('judges near along the slider on a Log setting, not by the value', () => {
    const blur = { id: id(73) as EffectId, definitionId: 'distort.blur' };
    const near = (radius: number, raw: number) => {
      const { bind, send, store, layer } = setup();
      store.commit(addEffect(layer().id, blur.definitionId, blur.id));
      store.commit(setEffectParameter(blur, 'radius', radius));
      bind(MIDI, cc(7), `${blur.id}/radius`);
      return send(MIDI, cc(7), raw);
    };
    expect(near(0.0915, 125)).toBe(true);
    expect(near(0.0004, 0)).toBe(false);
  });

  it('hands ownership to the newest control: the other picks up again', () => {
    const { bind, send, value, engine } = setup();
    const a = bind(MIDI, cc(1), '/opacity');
    bind(MIDI, cc(2), '/opacity');
    send(MIDI, cc(1), 127);
    send(MIDI, cc(1), 64);
    send(MIDI, cc(2), 127);
    send(MIDI, cc(2), 30);
    expect(value('/opacity')).toBeCloseTo(30 / 127);
    expect(engine.pickup(a.id).picked).toBe(false);
    expect(send(MIDI, cc(1), 70)).toBe(false);
    expect(send(MIDI, cc(1), 20)).toBe(true);
  });

  it('drives every setting bound to one control, each picking up on its own', () => {
    const { bind, send, value } = setup();
    expect(send(MIDI, cc(9), 127)).toBe(false);
    bind(MIDI, cc(1), '/opacity');
    bind(MIDI, cc(1), '/angle');
    send(MIDI, cc(1), 0);
    expect(send(MIDI, cc(1), 64)).toBe(true);
    expect(value('/angle')).toBeGreaterThan(0);
    expect(value('/opacity')).toBe(1);
    expect(send(MIDI, cc(1), 127)).toBe(true);
    expect(send(MIDI, cc(1), 32)).toBe(true);
    expect(value('/opacity')).toBeCloseTo(32 / 127);
  });

  it('does nothing for an unbound control or a missing target', () => {
    const other = setup();
    other.bind(KEYBOARD, key('KeyA'), '/visible');
    other.store.commit({
      label: 'layer.delete',
      change: (draft) => {
        draft.scenes[0]!.layers = [];
      },
    });
    expect(other.send(KEYBOARD, key('KeyA'), 1)).toBe(false);
  });
});

describe('press behaviors', () => {
  it('a fixed half shows a layer and turns a switch on; Toggle then turns them off', () => {
    const { store, bind, send, engine, project, layer } = setup();
    const effect = id(72) as EffectId;
    store.commit(addEffect(layer().id, 'color.invert', effect));
    bind(KEYBOARD, key('KeyF'), '/visible', { behavior: 'fixed', fixed: 0.5 });
    bind(KEYBOARD, key('KeyY'), '/visible', { behavior: 'toggle' });
    bind(KEYBOARD, key('KeyG'), '/invert-alpha', {
      behavior: 'fixed',
      fixed: 0.5,
    });
    send(KEYBOARD, key('KeyF'), 1);
    send(KEYBOARD, key('KeyG'), 1);
    expect(engine.live(project())).toMatchObject({
      visible: { [layer().id]: true },
      switches: { [`${effect}/invert-alpha`]: true },
    });
    send(KEYBOARD, key('KeyY'), 1);
    expect(engine.live(project()).visible).toEqual({ [layer().id]: false });
  });

  it('Toggle on a number goes back to Minimum from a thousandth of the range below Maximum', () => {
    const { store, bind, send, value, layer } = setup();
    const maxExactInBinary = 125 / 128;
    const thousandthOfRange = 2 ** -10;
    expect(thousandthOfRange).toBe(maxExactInBinary / 1000);
    store.commit(
      setLayerSetting(
        layer().id,
        'opacity',
        maxExactInBinary - thousandthOfRange,
      ),
    );
    bind(KEYBOARD, key('KeyY'), '/opacity', {
      behavior: 'toggle',
      min: 0,
      max: maxExactInBinary,
    });
    send(KEYBOARD, key('KeyY'), 1);
    expect(value('/opacity')).toBe(0);
  });

  it('Toggle flips a layer’s visibility on each press, not on release', () => {
    const { bind, send, engine, project, layer } = setup();
    bind(KEYBOARD, key('KeyA'), '/visible');
    expect(send(KEYBOARD, key('KeyA'), 1)).toBe(true);
    expect(engine.live(project()).visible).toEqual({ [layer().id]: false });
    expect(send(KEYBOARD, key('KeyA'), 1)).toBe(false);
    expect(send(KEYBOARD, key('KeyA'), 0)).toBe(false);
    send(KEYBOARD, key('KeyA'), 1);
    expect(engine.live(project()).visible).toEqual({ [layer().id]: true });
  });

  it('Toggle freezes and releases a Freeze effect', () => {
    const { store, bind, send, engine, project, layer } = setup();
    const effect = id(70) as EffectId;
    store.commit(addEffect(layer().id, 'time.freeze', effect));
    bind(KEYBOARD, key('KeyF'), '/frozen');
    send(KEYBOARD, key('KeyF'), 1);
    expect(engine.live(project()).switches).toEqual({
      [`${effect}/frozen`]: true,
    });
    send(KEYBOARD, key('KeyF'), 0);
    send(KEYBOARD, key('KeyF'), 1);
    expect(engine.live(project()).switches).toEqual({
      [`${effect}/frozen`]: false,
    });
    expect(engine.live(project()).values).toEqual({});
  });

  it('Toggle switches any on/off setting, not only Freeze', () => {
    const { store, bind, send, engine, project, layer } = setup();
    const effect = id(71) as EffectId;
    store.commit(addEffect(layer().id, 'color.invert', effect));
    bind(KEYBOARD, key('KeyI'), '/invert-alpha');
    send(KEYBOARD, key('KeyI'), 1);
    expect(engine.live(project()).switches).toEqual({
      [`${effect}/invert-alpha`]: true,
    });
    expect(engine.live(project()).values).toEqual({});
  });

  it('Hold shows while pressed and hides on release', () => {
    const { bind, send, engine, project, layer } = setup();
    bind(KEYBOARD, key('KeyA'), '/visible', { behavior: 'hold' });
    send(KEYBOARD, key('KeyA'), 1);
    expect(engine.live(project()).visible[layer().id]).toBe(true);
    expect(send(KEYBOARD, key('KeyA'), 1)).toBe(false);
    send(KEYBOARD, key('KeyA'), 0);
    expect(engine.live(project()).visible[layer().id]).toBe(false);
  });

  it('Fixed value sets the value on press', () => {
    const { bind, send, value } = setup();
    bind(KEYBOARD, key('KeyA'), '/opacity', { behavior: 'fixed', fixed: 0.25 });
    send(KEYBOARD, key('KeyA'), 1);
    expect(value('/opacity')).toBe(0.25);
  });

  it('Toggle on a number goes to Maximum, or back to Minimum when already there', () => {
    const { bind, send, value, store, layer, engine, project } = setup();
    bind(KEYBOARD, key('KeyA'), '/opacity', {
      behavior: 'toggle',
      min: 0.3,
      max: 1,
    });
    const press = () => {
      send(KEYBOARD, key('KeyA'), 1);
      send(KEYBOARD, key('KeyA'), 0);
    };
    const type = (opacity: number) => {
      const before = project();
      store.commit(setLayerSetting(layer().id, 'opacity', opacity));
      engine.saved(before, project());
    };
    press();
    expect(value('/opacity')).toBe(0.3);
    press();
    expect(value('/opacity')).toBe(1);
    type(0.5);
    press();
    expect(value('/opacity')).toBe(1);
    type(0.9995);
    press();
    expect(value('/opacity')).toBe(0.3);
  });

  it('Step moves by the step and stops at the end, or loops when asked', () => {
    const { bind, send, value, store, project } = setup();
    const binding = bind(KEYBOARD, key('KeyA'), '/opacity', {
      behavior: 'step',
      step: 0.4,
      min: 0,
      max: 1,
    });
    const press = () => {
      send(KEYBOARD, key('KeyA'), 1);
      send(KEYBOARD, key('KeyA'), 0);
    };
    store.commit(
      setLayerSetting(project().scenes[0]!.layers[0]!.id, 'opacity', 0.5),
    );
    press();
    expect(value('/opacity')).toBeCloseTo(0.9);
    press();
    expect(value('/opacity')).toBe(1);
    store.commit(setBindingSetting(binding.id, 'stepEnd', 'loop'));
    press();
    expect(value('/opacity')).toBe(0);
    store.commit(setBindingSetting(binding.id, 'stepUp', false));
    press();
    expect(value('/opacity')).toBe(1);
    store.commit(setBindingSetting(binding.id, 'stepEnd', 'stop'));
    press();
    press();
    press();
    expect(value('/opacity')).toBeCloseTo(0);
  });

  it('Step lands on either end exactly, even when it loops', () => {
    const { bind, send, value, store, project } = setup();
    const binding = bind(KEYBOARD, key('KeyA'), '/opacity', {
      behavior: 'step',
      step: 0.5,
      min: 0,
      max: 1,
      stepEnd: 'loop',
    });
    const press = () => {
      send(KEYBOARD, key('KeyA'), 1);
      send(KEYBOARD, key('KeyA'), 0);
    };
    store.commit(
      setLayerSetting(project().scenes[0]!.layers[0]!.id, 'opacity', 0.5),
    );
    press();
    expect(value('/opacity')).toBe(1);
    store.commit(setBindingSetting(binding.id, 'stepUp', false));
    press();
    press();
    expect(value('/opacity')).toBe(0);
  });

  it('Toggle counts Maximum by a thousandth of the binding’s range', () => {
    const { bind, send, value, store, layer } = setup();
    store.commit(setLayerSetting(layer().id, 'opacity', 0.999));
    bind(KEYBOARD, key('KeyA'), '/opacity', {
      behavior: 'toggle',
      min: 0.5,
      max: 1,
    });
    send(KEYBOARD, key('KeyA'), 1);
    expect(value('/opacity')).toBe(1);
  });

  it('says a Hold press changed a value', () => {
    const { bind, send } = setup();
    bind(KEYBOARD, key('KeyH'), '/visible', { behavior: 'hold' });
    expect(send(KEYBOARD, key('KeyH'), 1)).toBe(true);
  });

  it('Velocity maps the press strength into the range', () => {
    const { bind, send, value } = setup();
    const note: Control = { type: 'note', channel: 1, number: 36 };
    bind(MIDI, note, '/opacity', { min: 0, max: 0.5 });
    send(MIDI, note, 127);
    expect(value('/opacity')).toBe(0.5);
    send(MIDI, note, 0);
    send(MIDI, note, 0);
    send(MIDI, note, 64);
    expect(value('/opacity')).toBeCloseTo(64 / 254);
  });

  it('a Control Change can press like a button', () => {
    const { bind, send, value } = setup();
    bind(
      MIDI,
      cc(20),
      '/opacity',
      { behavior: 'fixed', fixed: 0.3 },
      'momentary',
    );
    send(MIDI, cc(20), 0);
    expect(value('/opacity')).toBe(1);
    send(MIDI, cc(20), 127);
    expect(value('/opacity')).toBe(0.3);
  });
});

describe('an endless encoder', () => {
  it('adds its steps to the stable value at once, within the setting’s range', () => {
    const { bind, send, value } = setup();
    bind(MIDI, cc(30), '/angle', { step: 10 }, 'relative');
    send(MIDI, cc(30), 3);
    expect(value('/angle')).toBe(30);
    send(MIDI, cc(30), 127);
    expect(value('/angle')).toBe(20);
    send(MIDI, cc(30), 125);
    expect(value('/angle')).toBe(350);
    expect(send(MIDI, cc(30), 0)).toBe(false);
  });

  it('counts from 0, not Minimum, when the setting is at 0', () => {
    const { bind, send, value } = setup();
    bind(MIDI, cc(30), '/angle', { step: 10, min: 90 }, 'relative');
    expect(send(MIDI, cc(30), 1)).toBe(true);
    expect(value('/angle')).toBe(10);
  });

  it('turns the other way when inverted, and makes absolutes pick up again', () => {
    const { bind, send, value, engine } = setup();
    const fader = bind(MIDI, cc(1), '/opacity');
    bind(MIDI, cc(30), '/opacity', { step: 0.1, invert: true }, 'relative');
    send(MIDI, cc(1), 127);
    expect(engine.pickup(fader.id).picked).toBe(true);
    send(MIDI, cc(30), 2);
    expect(value('/opacity')).toBeCloseTo(0.8);
    expect(engine.pickup(fader.id).picked).toBe(false);
  });
});

describe('a game controller stick or trigger', () => {
  const stick: Control = { type: 'axis', index: 0 };
  const trigger: Control = { type: 'button', index: 7 };

  it('Rate: holding moves the value over time, letting go keeps it', () => {
    const { bind, send, value, engine, project } = setup();
    bind(PAD, stick, '/angle', { step: 100 });
    expect(send(PAD, stick, 1)).toBe(false);
    expect(engine.moving()).toBe(true);
    expect(engine.tick(project(), 0.5)).toBe(true);
    expect(value('/angle')).toBe(50);
    send(PAD, stick, -1);
    engine.tick(project(), 0.1);
    expect(value('/angle')).toBe(40);
    send(PAD, stick, 0.05);
    expect(engine.moving()).toBe(false);
    expect(engine.tick(project(), 1)).toBe(false);
    expect(value('/angle')).toBe(40);
  });

  it('Rate: inverted, moves the other way by how far the stick is out', () => {
    const { bind, send, value, engine, project } = setup();
    bind(PAD, stick, '/angle', { step: 100, invert: true });
    send(PAD, stick, 0.575);
    engine.tick(project(), 0.1);
    expect(value('/angle')).toBeCloseTo(355);
  });

  it('Deflection swings half the binding’s range for a stick', () => {
    const { bind, send, engine, project, spec } = setup();
    bind(PAD, stick, '/opacity', { mode: 'deflection', min: 0.2, max: 0.6 });
    send(PAD, stick, 0.575);
    expect(
      engine.live(project()).offsets[targetKey(spec('/opacity').target)],
    ).toBeCloseTo(0.1);
  });

  it('Absolute: a stick’s middle is the middle of the range', () => {
    const { bind, send, engine, project, spec } = setup();
    bind(PAD, stick, '/opacity', { mode: 'absolute', min: 0, max: 1 });
    send(PAD, stick, 0.575);
    expect(
      engine.live(project()).values[targetKey(spec('/opacity').target)],
    ).toBe(0.75);
  });

  it('reads the stick inside the controller’s own dead zone as rest', () => {
    const { bind, send, store, engine, project, spec } = setup();
    store.commit(setDeadZone(PAD, [stick], 0.4));
    bind(PAD, stick, '/angle', { mode: 'absolute' });
    expect(send(PAD, stick, 0.3)).toBe(false);
    expect(send(PAD, stick, 0.7)).toBe(true);
    expect(
      engine.live(project()).values[targetKey(spec('/angle').target)],
    ).toBe(270);
  });

  it('Deflection: moves away while held, comes back on release', () => {
    const { bind, send, engine, project, spec } = setup();
    bind(PAD, stick, '/opacity', { mode: 'deflection' });
    bind(PAD, trigger, '/angle', {}, 'absolute');
    const opacity = targetKey(spec('/opacity').target);
    const angle = targetKey(spec('/angle').target);
    send(PAD, stick, -1);
    send(PAD, trigger, 1);
    expect(engine.live(project()).offsets).toEqual({
      [opacity]: -0.5,
      [angle]: 360,
    });
    expect(send(PAD, stick, 0)).toBe(true);
    send(PAD, trigger, 0);
    expect(engine.live(project()).offsets).toEqual({});
    expect(send(PAD, trigger, 0)).toBe(false);
  });

  it('Absolute: follows the position while held, goes back on release', () => {
    const { bind, send, engine, project, spec, value } = setup();
    bind(PAD, stick, '/angle', { mode: 'absolute' });
    bind(
      PAD,
      trigger,
      '/opacity',
      { mode: 'absolute', min: 0, max: 0.5 },
      'absolute',
    );
    const angle = targetKey(spec('/angle').target);
    const opacity = targetKey(spec('/opacity').target);
    send(PAD, stick, 0.575);
    send(PAD, trigger, 1);
    expect(engine.live(project()).values).toEqual({
      [angle]: 270,
      [opacity]: 0.5,
    });
    send(PAD, stick, -1);
    expect(engine.live(project()).values[angle]).toBe(0);
    send(PAD, stick, 0);
    send(PAD, trigger, 0);
    expect(engine.live(project()).values).toEqual({});
    expect(value('/opacity')).toBe(1);
  });

  it('Absolute: a held stick shows over a fader’s live value, which comes back on release', () => {
    const { bind, send, engine, project, spec } = setup();
    bind(MIDI, cc(7), '/opacity', { min: 0, max: 1 });
    bind(PAD, stick, '/opacity', { mode: 'absolute', min: 0, max: 1 });
    const opacity = targetKey(spec('/opacity').target);
    send(MIDI, cc(7), 127);
    send(MIDI, cc(7), 0);
    expect(engine.live(project()).values).toEqual({ [opacity]: 0 });
    send(PAD, stick, 0.575);
    expect(engine.live(project()).values).toEqual({ [opacity]: 0.75 });
    send(PAD, stick, 0);
    expect(engine.live(project()).values).toEqual({ [opacity]: 0 });
  });

  it('a removed Rate binding stops, even when another binding keeps its target', () => {
    const { bind, send, engine, store, project, value } = setup();
    const rate = bind(PAD, stick, '/angle', { step: 100 });
    bind(MIDI, cc(1), '/angle');
    send(PAD, stick, 1);
    engine.tick(project(), 0.5);
    const before = project();
    store.commit(removeBinding(rate.id));
    engine.saved(before, project());
    expect(engine.moving()).toBe(false);
    expect(engine.tick(project(), 1)).toBe(false);
    expect(value('/angle')).toBe(50);
  });

  it('a Rate binding whose target is gone stops', () => {
    const { bind, send, engine, store } = setup();
    bind(PAD, stick, '/angle');
    send(PAD, stick, 1);
    store.commit({
      label: 'layer.delete',
      change: (draft) => {
        draft.scenes[0]!.layers = [];
      },
    });
    expect(engine.tick(store.getState().project, 1)).toBe(false);
    expect(engine.moving()).toBe(false);
  });
});

describe('color components', () => {
  function solid() {
    const context = setup();
    const { store, layer } = context;
    store.commit({
      label: 'layer.add',
      change(draft) {
        const source = newGeneratedSource(
          'generated.solid-color',
          layer().source.id,
        );
        draft.scenes[0]!.layers[0]!.source = source;
      },
    });
    return context;
  }

  it('writes a component into the live color, keeping the others', () => {
    const { bind, send, engine, project, layer, value } = solid();
    bind(
      MIDI,
      cc(1),
      '/color#green',
      { behavior: 'relative', step: 0.25 },
      'relative',
    );
    send(MIDI, cc(1), 127);
    expect(engine.live(project()).colors).toEqual({
      [`${layer().source.id}/color`]: [1, 0.75, 1, 1],
    });
    expect(value('/color#green')).toBe(0.75);
    expect(engine.live(project()).values).toEqual({});
  });

  it('captures and restores a color component for a show preset', () => {
    const { bind, send, engine, project, layer, spec, value } = solid();
    bind(
      MIDI,
      cc(1),
      '/color#green',
      { behavior: 'relative', step: 0.25 },
      'relative',
    );
    send(MIDI, cc(1), 127);
    const green = spec('/color#green');
    const red = spec('/color#red');
    expect(engine.capture(project(), [green, red])).toEqual([
      { target: green.target, value: 0.75 },
      { target: red.target, value: 1 },
    ]);
    engine.restore(
      project(),
      [green],
      [
        { target: green.target as ValueTarget, value: 0.5 },
        { target: red.target as ValueTarget, value: 0 },
      ],
    );
    expect(value('/color#green')).toBe(0.5);
    expect(value('/color#red')).toBe(1);
    expect(engine.live(project()).colors).toEqual({
      [`${layer().source.id}/color`]: [1, 0.5, 1, 1],
    });
  });

  it('shows no live color for a binding that holds nothing', () => {
    const { bind, engine, project } = solid();
    bind(
      MIDI,
      cc(1),
      '/color#green',
      { behavior: 'relative', step: 0.25 },
      'relative',
    );
    expect(engine.live(project()).colors).toEqual({});
  });

  it('folds a held or deflected component into the shown color only', () => {
    const { bind, send, engine, project, layer, value } = solid();
    bind(PAD, { type: 'axis', index: 1 }, '/color#red', { mode: 'absolute' });
    bind(
      PAD,
      { type: 'button', index: 6 },
      '/color#blue',
      { mode: 'deflection' },
      'absolute',
    );
    send(PAD, { type: 'axis', index: 1 }, -1);
    send(PAD, { type: 'button', index: 6 }, 1);
    expect(engine.live(project()).colors).toEqual({
      [`${layer().source.id}/color`]: [0, 1, 1, 1],
    });
    expect(engine.live(project()).offsets).toEqual({});
    expect(value('/color#red')).toBe(1);
  });
  it('two bindings on one color component deflect it once', () => {
    const one = solid();
    one.bind(
      PAD,
      { type: 'button', index: 6 },
      '/color#blue',
      { mode: 'deflection', invert: true },
      'absolute',
    );
    one.send(PAD, { type: 'button', index: 6 }, 0.5);
    const two = solid();
    two.bind(
      PAD,
      { type: 'button', index: 6 },
      '/color#blue',
      { mode: 'deflection', invert: true },
      'absolute',
    );
    two.bind(
      PAD,
      { type: 'button', index: 5 },
      '/color#blue',
      { mode: 'deflection', invert: true },
      'absolute',
    );
    two.send(PAD, { type: 'button', index: 6 }, 0.5);
    expect(two.engine.live(two.project()).colors).toEqual(
      one.engine.live(one.project()).colors,
    );
  });
});

describe('saved changes and disconnection', () => {
  it('a typed edit of the saved value drops the live value and restarts pickup', () => {
    const { bind, send, value, engine, store, project, layer } = setup();
    const fader = bind(MIDI, cc(7), '/opacity');
    send(MIDI, cc(7), 127);
    send(MIDI, cc(7), 50);
    const before = project();
    store.commit(setLayerSetting(layer().id, 'opacity', 0.9));
    engine.saved(before, project());
    expect(value('/opacity')).toBe(0.9);
    expect(engine.pickup(fader.id).picked).toBe(false);
    expect(send(MIDI, cc(7), 51)).toBe(false);
  });

  it('an unrelated edit keeps live values', () => {
    const { bind, send, value, engine, store, project, layer } = setup();
    bind(MIDI, cc(7), '/opacity');
    send(MIDI, cc(7), 127);
    send(MIDI, cc(7), 50);
    const before = project();
    store.commit(setLayerSetting(layer().id, 'name', 'Other'));
    engine.saved(before, project());
    expect(value('/opacity')).toBeCloseTo(50 / 127);
  });

  it('removing the last binding on a setting drops its live value, so a hand edit shows', () => {
    const { bind, send, value, engine, store, project, layer, spec } = setup();
    const fader = bind(MIDI, cc(7), '/opacity');
    send(MIDI, cc(7), 127);
    send(MIDI, cc(7), 50);
    let before = project();
    store.commit(removeBinding(fader.id));
    engine.saved(before, project());
    expect(engine.isLive(spec('/opacity'))).toBe(false);
    expect(value('/opacity')).toBe(1);
    before = project();
    store.commit(setLayerSetting(layer().id, 'opacity', 0.4));
    engine.saved(before, project());
    expect(value('/opacity')).toBe(0.4);
  });

  it('removing one of two bindings on a setting keeps the live value', () => {
    const { bind, send, value, engine, store, project } = setup();
    const fader = bind(MIDI, cc(7), '/opacity');
    bind(KEYBOARD, key('KeyA'), '/opacity', { behavior: 'fixed', fixed: 0.3 });
    send(KEYBOARD, key('KeyA'), 1);
    const before = project();
    store.commit(removeBinding(fader.id));
    engine.saved(before, project());
    expect(value('/opacity')).toBeCloseTo(0.3);
  });

  it('removing a binding lets go of a stick it holds', () => {
    const { bind, send, engine, store, project } = setup();
    const stick = bind(PAD, { type: 'axis', index: 0 }, '/angle', {
      mode: 'deflection',
    });
    send(PAD, { type: 'axis', index: 0 }, 1);
    expect(engine.live(project()).offsets).not.toEqual({});
    const before = project();
    store.commit(removeBinding(stick.id));
    engine.saved(before, project());
    expect(engine.live(project()).offsets).toEqual({});
  });

  it('a disconnected controller lets go of what it holds and picks up again', () => {
    const { bind, send, engine, project } = setup();
    const fader = bind(MIDI, cc(7), '/opacity');
    bind(PAD, { type: 'axis', index: 0 }, '/angle', { mode: 'deflection' });
    send(MIDI, cc(7), 127);
    send(PAD, { type: 'axis', index: 0 }, 1);
    engine.disconnected(PAD);
    expect(engine.live(project()).offsets).toEqual({});
    expect(engine.pickup(fader.id).picked).toBe(true);
    engine.disconnected(MIDI);
    expect(engine.pickup(fader.id).picked).toBe(false);
  });

  it('clear forgets every live value', () => {
    const { bind, send, engine, project } = setup();
    bind(KEYBOARD, key('KeyA'), '/visible');
    send(KEYBOARD, key('KeyA'), 1);
    engine.clear();
    expect(engine.live(project())).toEqual({
      values: {},
      offsets: {},
      visible: {},
      switches: {},
      colors: {},
    });
  });
});

describe('Run actions and show preset values', () => {
  it('runs a Run action once per press and changes no live value', () => {
    const { store, project, engine } = setup();
    const actions: string[][] = [];
    const runs = createEngine((targets) =>
      actions.push(targets.map((target) => target.kind)),
    );
    const binding = newBinding({
      id: id(90) as BindingId,
      controller: KEYBOARD,
      control: { type: 'key', code: 'KeyB' },
      spec: {
        target: { kind: 'blackout' },
        range: { min: 0, max: 1 },
        scale: 1,
      },
    });
    store.commit(addBinding(binding));
    const key = (raw: number) =>
      runs.input(project(), {
        controller: KEYBOARD,
        control: binding.control,
        raw,
      });
    expect(key(1)).toBe(false);
    key(1);
    key(0);
    key(1);
    expect(actions).toEqual([['blackout'], ['blackout']]);
    expect(engine.live(project()).values).toEqual({});
  });

  it('sends the Run actions of one press together, in project order', () => {
    const { store, project } = setup();
    const actions: unknown[] = [];
    const runs = createEngine((targets) => actions.push(targets));
    const control = { type: 'key', code: 'KeyB' } as const;
    const bound = (n: number, target: BindingTarget) =>
      newBinding({
        id: id(n) as BindingId,
        controller: KEYBOARD,
        control,
        spec: { target, range: { min: 0, max: 1 }, scale: 1 },
      });
    store.commit(addBinding(bound(90, { kind: 'auto' })));
    store.commit(addBinding(bound(91, { kind: 'blackout' })));
    runs.input(project(), { controller: KEYBOARD, control, raw: 1 });
    expect(actions).toEqual([[{ kind: 'auto' }, { kind: 'blackout' }]]);
  });

  it('captures only live manual values, and restores a preset’s', () => {
    const { project, bind, engine, send, spec, value } = setup();
    const opacity = spec('/opacity');
    const control: Control = { type: 'cc', channel: 1, number: 7 };
    const fader = bind(MIDI, control, '/opacity');
    expect(engine.capture(project(), [opacity])).toEqual([]);
    send(MIDI, control, 127);
    send(MIDI, control, 64);
    expect(engine.pickup(fader.id).picked).toBe(true);
    const live = engine.capture(project(), [opacity]);
    expect(live).toHaveLength(1);
    engine.restore(
      project(),
      [opacity],
      [{ target: opacity.target as ValueTarget, value: 0.25 }],
    );
    expect(value('/opacity')).toBe(0.25);
    expect(engine.pickup(fader.id).picked).toBe(false);
    engine.restore(project(), [opacity], []);
    expect(value('/opacity')).toBe(1);
    expect(engine.isLive(opacity)).toBe(false);
  });
});

describe('bug fixes', () => {
  it('releasing a trigger lets go of its deflection while a stick holds the same target', () => {
    const { bind, send, engine, project, spec } = setup();
    const stick: Control = { type: 'axis', index: 0 };
    const trigger: Control = { type: 'button', index: 7 };
    bind(PAD, stick, '/angle', { mode: 'absolute' });
    bind(PAD, trigger, '/angle', { mode: 'deflection' }, 'absolute');
    send(PAD, stick, 1);
    send(PAD, trigger, 1);
    send(PAD, trigger, 0);
    expect(engine.live(project()).offsets).toEqual({});
    expect(
      targetKey(spec('/angle').target) in engine.live(project()).values,
    ).toBe(true);
  });
});

describe('a value set without a controller', () => {
  function shader() {
    const made = setup();
    made.store.commit({
      label: 'layer.add',
      change(draft) {
        const source = newGeneratedSource(
          'generated.shader',
          made.layer().source.id,
        );
        if (source.definitionId !== 'generated.shader')
          throw new Error('Kind.');
        source.parameters.code =
          'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';
        draft.scenes[0]!.layers[0]!.source = source;
      },
    });
    const id = made.layer().source.id;
    return {
      ...made,
      id,
      x: made.spec('/mouseX'),
      down: made.spec('/mouseDown'),
    };
  }

  it('is live at once, inside the range, and reads as a switch when it is one', () => {
    const { engine, project, id, x, down } = shader();
    expect(engine.set(project(), x.target, 0.4)).toBe(true);
    expect(engine.set(project(), down.target, 1)).toBe(true);
    expect(engine.live(project()).values).toEqual({ [`${id}/mouseX`]: 0.4 });
    expect(engine.live(project()).switches).toEqual({
      [`${id}/mouseDown`]: true,
    });
    engine.set(project(), x.target, 7);
    engine.set(project(), down.target, 0);
    expect(engine.live(project()).values).toEqual({ [`${id}/mouseX`]: 1 });
    expect(engine.live(project()).switches).toEqual({
      [`${id}/mouseDown`]: false,
    });
  });

  it('says nothing changed for the same value again, or for a target that is gone', () => {
    const { engine, project, x } = shader();
    engine.set(project(), x.target, 0.4);
    expect(engine.set(project(), x.target, 0.4)).toBe(false);
    expect(
      engine.set(
        project(),
        { kind: 'setting', owner: 'gone', key: 'mouseX' },
        1,
      ),
    ).toBe(false);
    expect(engine.live(project()).values).toEqual({
      [targetKey(x.target)]: 0.4,
    });
  });

  it('makes a fader on the same setting pick up again', () => {
    const { engine, project, bind, send, x, value } = shader();
    const fader = bind(MIDI, cc(7), '/mouseX');
    send(MIDI, cc(7), 0);
    send(MIDI, cc(7), 64);
    expect(engine.pickup(fader.id).picked).toBe(true);
    engine.set(project(), x.target, 0.9);
    expect(engine.pickup(fader.id).picked).toBe(false);
    expect(value('/mouseX')).toBe(0.9);
  });

  it('gives way to a typed edit of the saved value, and only to that', () => {
    const { engine, project, store, layer, id, x, down } = shader();
    engine.set(project(), x.target, 0.4);
    engine.set(project(), down.target, 1);
    const before = project();
    store.commit(setLayerSetting(layer().id, 'opacity', 0.5));
    engine.saved(before, project());
    expect(engine.isLive(x)).toBe(true);
    const then = project();
    store.commit({
      label: 'layer.add',
      change(draft) {
        const { source } = draft.scenes[0]!.layers[0]!;
        if (source.definitionId !== 'generated.shader')
          throw new Error('Kind.');
        source.parameters.mouseX = 0.7;
      },
    });
    engine.saved(then, project());
    expect(engine.isLive(x)).toBe(false);
    expect(engine.live(project()).switches).toEqual({
      [`${id}/mouseDown`]: true,
    });
  });

  it('lets go when its setting is gone from the project', () => {
    const { engine, project, store, id, x, down } = shader();
    engine.set(project(), x.target, 0.4);
    engine.set(project(), down.target, 1);
    const before = project();
    store.commit({
      label: 'layer.add',
      change(draft) {
        draft.scenes[0]!.layers[0]!.source = newGeneratedSource(
          'generated.solid-color',
          id,
        );
      },
    });
    engine.saved(before, project());
    expect(engine.live(project())).toMatchObject({ values: {}, switches: {} });
  });

  it('lets go when the code stops reading the mouse, the saved place kept', () => {
    const { engine, project, store, x } = shader();
    engine.set(project(), x.target, 0.4);
    const before = project();
    store.commit({
      label: 'layer.add',
      change(draft) {
        const { source } = draft.scenes[0]!.layers[0]!;
        if (source.definitionId !== 'generated.shader')
          throw new Error('Kind.');
        source.parameters.code =
          'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';
      },
    });
    engine.saved(before, project());
    expect(engine.live(project()).values).toEqual({});
  });

  it('still lets a removed binding go while a set value is live', () => {
    const { engine, project, store, bind, send, x } = shader();
    const first = bind(MIDI, cc(7), '/opacity');
    bind(MIDI, cc(8), '/opacity');
    send(MIDI, cc(7), 127);
    expect(engine.pickup(first.id).picked).toBe(true);
    engine.set(project(), x.target, 0.4);
    const before = project();
    store.commit(removeBinding(first.id));
    engine.saved(before, project());
    expect(engine.pickup(first.id).picked).toBe(false);
    expect(engine.isLive(x)).toBe(true);
  });

  it('is kept by a show preset like a fader’s value', () => {
    const { engine, project, x } = shader();
    engine.set(project(), x.target, 0.4);
    expect(engine.capture(project(), [x])).toEqual([
      { target: x.target, value: 0.4 },
    ]);
  });
});
