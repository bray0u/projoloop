import { describe, expect, it } from 'vitest';
import { bindingTargetSchema } from './definitions/controls';
import {
  addBinding,
  addController,
  addControllerWithBinding,
  deleteController,
  reassignControl,
  reassignTarget,
  removeBinding,
  removeBindings,
  renameController,
  replaceBinding,
  resetRange,
  setBindingInput,
  setOscAddress,
  setBindingSetting,
} from './binding-edits';
import {
  allTargets,
  bindingsOfControl,
  bindingsOn,
  bindingState,
  colorComponent,
  layerOwners,
  newBinding,
  rangeProblem,
  savedValue,
  sameControlAs,
  sameTarget,
  targetKey,
  targetOwner,
  actionExists,
  actionTargets,
  playbackActions,
  targetSpec,
  withColorComponent,
  type TargetSpec,
} from './bindings';
import {
  behaviorsFor,
  bindingShapeProblem,
  KEYBOARD,
  OSC,
  type BindingId,
  type ControllerId,
} from './definitions/controls';
import { losses } from './delete-losses';
import { addGradientStop, deleteLayer, removeGradientStop } from './edits';
import { stopId } from './values';
import { addEffect } from './effect-edits';
import { createNewProject } from './new-project';
import { addMask } from './mask-edits';
import {
  parseProject,
  type EffectId,
  type MaskId,
  type Project,
} from './project';
import { createProjectStore } from './project-store';
import { newGeneratedSource } from './sources';
import { sequentialIds } from './test-ids';
import { LINKED_ORIGINAL, LINKED_SOURCE, linkedProject } from './test-links';
import type { Color } from './values';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const layer = () => project().scenes[0]!.layers[0]!;
  const lastLabel = () => store.getState().undoStack.at(-1)?.label;
  const spec = (key: string): TargetSpec =>
    allTargets(project()).find((entry) =>
      targetKey(entry.target).endsWith(key),
    )!;
  return { store, project, layer, lastLabel, spec };
}

const keyT = { type: 'key', code: 'KeyA' } as const;

describe('binding targets', () => {
  it('lists a layer’s visibility, its settings, a solid color’s components, then Run actions', () => {
    const { project, layer } = setup();
    const gradient = allTargets(project()).map((spec) =>
      targetKey(spec.target),
    );
    expect(gradient).toEqual([
      `${layer().id}/visible`,
      `${layer().id}/opacity`,
      `${layer().source.id}/angle`,
      `${layer().source.id}/center-x`,
      `${layer().source.id}/center-y`,
      `${layer().source.id}/radius`,
      ...['s1', 's2'].flatMap((stop) =>
        ['red', 'green', 'blue', 'hue', 'saturation', 'brightness'].map(
          (part) => `${layer().source.id}/stops.${stop}#${part}`,
        ),
      ),
      'blackout',
      'auto',
    ]);
    const solid: Project = {
      ...project(),
      scenes: [
        {
          ...project().scenes[0]!,
          layers: [
            {
              ...layer(),
              source: newGeneratedSource(
                'generated.solid-color',
                layer().source.id,
              ),
            },
          ],
        },
      ],
    };
    expect(allTargets(solid).map((spec) => spec.label)).toEqual([
      'layer.visible',
      'layer.opacity',
      'solid.alpha',
      'binding.color.red',
      'binding.color.green',
      'binding.color.blue',
      'binding.color.hue',
      'binding.color.saturation',
      'binding.color.brightness',
      'binding.action.blackout',
      'binding.action.auto',
    ]);
  });

  it('names which color a part belongs to: a gradient stop, a mask’s color', () => {
    const { store, project, layer } = setup();
    store.commit(addEffect(layer().id, 'color.adjustment', id(70) as EffectId));
    store.commit(addMask(id(70) as EffectId, 'color-range', id(71) as MaskId));
    const parts = allTargets(project())
      .filter((spec) => spec.target.kind === 'color')
      .filter((spec) => spec.label === 'binding.color.hue')
      .map((spec) => [spec.target, spec.part]);
    expect(parts).toEqual([
      [
        {
          kind: 'color',
          owner: layer().source.id,
          key: 'stops.s1',
          component: 'hue',
        },
        'Stop 1',
      ],
      [
        {
          kind: 'color',
          owner: layer().source.id,
          key: 'stops.s2',
          component: 'hue',
        },
        'Stop 2',
      ],
      [
        { kind: 'color', owner: id(71), key: 'color', component: 'hue' },
        'Color adjustment · Color range mask › Color',
      ],
    ]);
  });

  it('a removed gradient stop takes the bindings on its color, and Undo brings them back', () => {
    const { store, project, layer, spec } = setup();
    const on = (n: number, key: string) =>
      newBinding({
        id: id(n) as BindingId,
        controller: KEYBOARD,
        control: {
          type: 'key',
          code: `Key${String.fromCharCode(64 + n - 49)}`,
        },
        spec: spec(key),
      });
    store.commit(addBinding(on(50, '/stops.s1#hue')));
    store.commit(addBinding(on(51, '/stops.s2#red')));
    store.commit(addGradientStop(layer().source.id, stopId('s1')));
    expect(
      losses(project(), {
        kind: 'stop',
        source: layer().source.id,
        stop: stopId('s1'),
      }).bindings.map((binding) => binding.id),
    ).toEqual([id(50)]);
    store.commit(removeGradientStop(layer().source.id, stopId('s1')));
    expect(project().bindings.map((binding) => binding.id)).toEqual([id(51)]);
    store.undo();
    expect(project().bindings.map((binding) => binding.id)).toEqual([
      id(50),
      id(51),
    ]);
  });

  it('reads no number from a mask’s color, and its number settings as saved', () => {
    const { store, project, layer } = setup();
    store.commit(addEffect(layer().id, 'color.adjustment', id(70) as EffectId));
    store.commit(addMask(id(70) as EffectId, 'color-range', id(71) as MaskId));
    const setting = (key: string) =>
      savedValue(project(), { kind: 'setting', owner: id(71), key });
    expect(setting('color')).toBeUndefined();
    expect(setting('softness')).toBeTypeOf('number');
    expect(setting('feather')).toBe(0);
  });

  it('shows the value of an on/off target as it is: its scale is 1', () => {
    const { store, project, layer } = setup();
    store.commit(addEffect(layer().id, 'color.adjustment', id(70) as EffectId));
    store.commit(addMask(id(70) as EffectId, 'color-range', id(71) as MaskId));
    const onOff = allTargets(project()).filter(
      (spec) =>
        spec.target.kind === 'switch' ||
        (spec.target.kind === 'visibility' && spec.target.layer === layer().id),
    );
    expect(new Set(onOff.map((spec) => spec.target.kind))).toEqual(
      new Set(['switch', 'visibility']),
    );
    expect(onOff.map((spec) => spec.scale)).toEqual(onOff.map(() => 1));
  });

  it('offers no scene on a surface: a preset or an arrangement shows scenes', () => {
    const { project } = setup();
    expect(actionTargets(project()).map((spec) => spec.target.kind)).toEqual([
      'blackout',
      'auto',
    ]);
    expect(
      bindingTargetSchema.safeParse({
        kind: 'show',
        surface: project().projectionArrangement.mappingSurfaces[0]!.id,
        scene: null,
      }).success,
    ).toBe(false);
  });

  it('reads saved values, and finds no spec for a target that is gone', () => {
    const { project, layer, spec } = setup();
    expect(savedValue(project(), spec('/opacity').target)).toBe(1);
    expect(savedValue(project(), spec('/visible').target)).toBe(1);
    expect(savedValue(project(), spec('/angle').target)).toBe(0);
    expect(savedValue(project(), spec('/center-y').target)).toBe(0.5);
    const gone = { kind: 'setting', owner: id(99), key: 'opacity' } as const;
    expect(targetSpec(project(), gone)).toBeUndefined();
    expect(savedValue(project(), gone)).toBeUndefined();
    expect(layerOwners(layer())).toEqual([layer().id, layer().source.id]);
  });

  it('reads and writes color components, hue and brightness through RGB', () => {
    const red: Color = [1, 0, 0, 0.5];
    expect(colorComponent(red, 'hue')).toBe(0);
    expect(colorComponent([0, 1, 0, 1], 'hue')).toBe(120);
    expect(colorComponent([0, 0, 1, 1], 'hue')).toBe(240);
    expect(colorComponent([1, 0, 1, 1], 'hue')).toBe(300);
    expect(colorComponent([0.5, 0.25, 0.25, 1], 'saturation')).toBe(0.5);
    expect(colorComponent([0.5, 0.25, 0.25, 1], 'brightness')).toBe(0.5);
    expect(colorComponent([0, 0, 0, 1], 'saturation')).toBe(0);
    expect(withColorComponent(red, 'green', 0.5)).toEqual([1, 0.5, 0, 0.5]);
    expect(withColorComponent(red, 'blue', 1)).toEqual([1, 0, 1, 0.5]);
    expect(withColorComponent(red, 'red', 0.25)).toEqual([0.25, 0, 0, 0.5]);
    const green = withColorComponent(red, 'hue', 120);
    expect(green.map((value) => Number(value.toFixed(6)))).toEqual([
      0, 1, 0, 0.5,
    ]);
    expect(withColorComponent(red, 'brightness', 0.5)).toEqual([
      0.5, 0, 0, 0.5,
    ]);
    expect(withColorComponent(red, 'saturation', 0)).toEqual([1, 1, 1, 0.5]);
    expect(withColorComponent([0, 1, 0, 1], 'hue', 360)).toEqual([1, 0, 0, 1]);
  });
});

describe('a new binding', () => {
  it('takes the declared defaults for a key on visibility: Toggle, show on Fixed', () => {
    const { spec } = setup();
    const binding = newBinding({
      id: id(50) as BindingId,
      controller: KEYBOARD,
      control: keyT,
      spec: spec('/visible'),
    });
    expect(binding).toMatchObject({
      input: 'momentary',
      behavior: 'toggle',
      encoding: null,
      mode: null,
      min: 0,
      max: 1,
      step: 1,
      fixed: 1,
      invert: false,
      feedback: false,
      stepEnd: 'stop',
      stepUp: true,
    });
  });

  it('maps a fader to the whole range, an encoder by the declared step, a Note by velocity', () => {
    const { spec } = setup();
    const make = (
      control: Parameters<typeof newBinding>[0]['control'],
      key: string,
      input?: 'relative',
    ) =>
      newBinding({
        id: id(50) as BindingId,
        controller: id(40) as ControllerId,
        control,
        input,
        spec: spec(key),
      });
    expect(
      make({ type: 'cc', channel: 1, number: 7 }, '/opacity'),
    ).toMatchObject({
      behavior: 'absolute',
      min: 0,
      max: 1,
      step: 0.01,
    });
    expect(
      make({ type: 'cc', channel: 1, number: 7 }, '/angle', 'relative'),
    ).toMatchObject({
      behavior: 'relative',
      encoding: 'twos-complement',
      step: 3.6,
    });
    expect(
      make({ type: 'cc', channel: 1, number: 7 }, '/center-x'),
    ).toMatchObject({ step: 1 });
    expect(
      make({ type: 'note', channel: 1, number: 60 }, '/opacity'),
    ).toMatchObject({
      input: 'velocity',
      behavior: 'velocity',
      fixed: 1,
    });
  });

  it('gives a stick Rate (half the range per second) and a trigger Deflection', () => {
    const { spec } = setup();
    const stick = newBinding({
      id: id(50) as BindingId,
      controller: id(40) as ControllerId,
      control: { type: 'axis', index: 0 },
      spec: spec('/angle'),
    });
    expect(stick).toMatchObject({ input: 'absolute', mode: 'rate', step: 180 });
    const trigger = newBinding({
      id: id(50) as BindingId,
      controller: id(40) as ControllerId,
      control: { type: 'button', index: 7 },
      input: 'absolute',
      spec: spec('/opacity'),
    });
    expect(trigger).toMatchObject({
      mode: 'deflection',
      behavior: 'absolute',
      step: 0.01,
    });
  });

  it('offers only compatible behaviors', () => {
    expect(behaviorsFor('absolute', 'continuous')).toEqual(['absolute']);
    expect(behaviorsFor('absolute', 'binary')).toEqual([]);
    expect(behaviorsFor('relative', 'continuous')).toEqual(['relative']);
    expect(behaviorsFor('relative', 'binary')).toEqual([]);
    expect(behaviorsFor('momentary', 'continuous')).toEqual([
      'fixed',
      'step',
      'toggle',
    ]);
    expect(behaviorsFor('momentary', 'binary')).toEqual([
      'toggle',
      'hold',
      'fixed',
    ]);
    expect(behaviorsFor('velocity', 'continuous')).toEqual([
      'velocity',
      'fixed',
      'step',
      'toggle',
    ]);
    expect(behaviorsFor('velocity', 'binary')).toEqual([
      'toggle',
      'hold',
      'fixed',
    ]);
  });

  it('rejects a range outside the setting’s, a reversed one, or a fixed value outside', () => {
    const range = { range: { min: 0, max: 1 } };
    const ok = { min: 0, max: 1, fixed: 0.5, behavior: 'fixed' } as const;
    expect(rangeProblem(ok, range)).toBeUndefined();
    expect(rangeProblem({ ...ok, min: -0.1 }, range)).toBe(
      'binding.problem.range',
    );
    expect(rangeProblem({ ...ok, max: 1.1 }, range)).toBe(
      'binding.problem.range',
    );
    expect(rangeProblem({ ...ok, min: 0.8, max: 0.2 }, range)).toBe(
      'binding.problem.order',
    );
    expect(rangeProblem({ ...ok, fixed: 2 }, range)).toBe(
      'binding.problem.fixed',
    );
    expect(
      rangeProblem({ ...ok, fixed: 2, behavior: 'step' }, range),
    ).toBeUndefined();
  });
});

describe('binding shape', () => {
  const { spec } = setup();
  const base = newBinding({
    id: id(50) as BindingId,
    controller: id(40) as ControllerId,
    control: { type: 'cc', channel: 1, number: 7 },
    spec: spec('/opacity'),
  });

  it('accepts a binding whose fields fit', () => {
    expect(bindingShapeProblem(base)).toBeUndefined();
  });

  it('names what does not fit', () => {
    expect(bindingShapeProblem({ ...base, input: 'velocity' })).toMatch(
      /can't report/,
    );
    expect(bindingShapeProblem({ ...base, behavior: 'toggle' })).toMatch(
      /can't have toggle/,
    );
    expect(bindingShapeProblem({ ...base, encoding: 'binary-offset' })).toMatch(
      /encoding/,
    );
    expect(
      bindingShapeProblem({
        ...base,
        input: 'relative',
        behavior: 'relative',
        encoding: null,
      }),
    ).toMatch(/encoding/);
    expect(bindingShapeProblem({ ...base, mode: 'rate' })).toMatch(/mode/);
    expect(
      bindingShapeProblem({
        ...base,
        control: { type: 'axis', index: 0 },
        mode: null,
      }),
    ).toMatch(/mode/);
  });
});

describe('binding edits', () => {
  function bound() {
    const context = setup();
    const binding = newBinding({
      id: id(50) as BindingId,
      controller: KEYBOARD,
      control: keyT,
      spec: context.spec('/opacity'),
    });
    context.store.commit(addBinding(binding));
    const current = () => context.project().bindings[0]!;
    return { ...context, binding, current };
  }

  it('adds, changes, and removes a binding, one Undo step each', () => {
    const { store, project, lastLabel, current } = bound();
    expect(project().bindings).toHaveLength(1);
    expect(lastLabel()).toBe('binding.add');
    store.commit(setBindingSetting(current().id, 'fixed', 0.25));
    expect(current().fixed).toBe(0.25);
    expect(lastLabel()).toBe('binding.fixed');
    store.commit(setBindingSetting(current().id, 'min', 0.1));
    expect(lastLabel()).toBe('binding.range');
    store.commit(resetRange(current().id, { range: { min: 0, max: 1 } }));
    expect([current().min, current().max]).toEqual([0, 1]);
    store.commit(removeBinding(current().id));
    expect(project().bindings).toEqual([]);
    expect(lastLabel()).toBe('binding.remove');
    store.undo();
    expect(project().bindings).toHaveLength(1);
  });

  it('replaces a binding in place, as one Undo step', () => {
    const { store, project, spec, binding, lastLabel } = bound();
    const other = newBinding({
      id: id(51) as BindingId,
      controller: KEYBOARD,
      control: keyT,
      spec: spec('/visible'),
    });
    store.commit(replaceBinding(binding.id, other));
    expect(project().bindings.map((entry) => entry.id)).toEqual([id(51)]);
    expect(lastLabel()).toBe('binding.replace');
    store.commit(replaceBinding(id(98) as BindingId, binding));
    expect(project().bindings.map((entry) => entry.id)).toEqual([id(51)]);
  });

  it('reassigns the control, keeping a behavior that still fits', () => {
    const { store, spec, current, project } = bound();
    store.commit(setBindingSetting(current().id, 'behavior', 'step'));
    store.commit(
      reassignControl(
        current().id,
        KEYBOARD,
        { type: 'key', code: 'KeyB' },
        'momentary',
        spec('/opacity'),
      ),
    );
    expect(current()).toMatchObject({
      control: { code: 'KeyB' },
      behavior: 'step',
    });
    store.commit(addController(id(60) as ControllerId, 'midi'));
    store.commit(
      reassignControl(
        current().id,
        id(60) as ControllerId,
        { type: 'cc', channel: 1, number: 1 },
        'absolute',
        spec('/opacity'),
      ),
    );
    expect(current()).toMatchObject({
      controller: id(60),
      behavior: 'absolute',
      input: 'absolute',
    });
    expect(parseProject(project()).ok).toBe(true);
  });

  it('reassigns the target with its range, keeping a behavior that still fits', () => {
    const { store, spec, current } = bound();
    store.commit(setBindingSetting(current().id, 'behavior', 'fixed'));
    store.commit(reassignTarget(current().id, spec('/angle')));
    expect(current()).toMatchObject({
      behavior: 'fixed',
      min: 0,
      max: 360,
      fixed: 360,
    });
    store.commit(setBindingSetting(current().id, 'behavior', 'step'));
    store.commit(reassignTarget(current().id, spec('/visible')));
    expect(current()).toMatchObject({ behavior: 'toggle', max: 1 });
  });

  it('changes how a control reports, and the behavior when it no longer fits', () => {
    const { store, spec, project } = setup();
    store.commit(addController(id(60) as ControllerId, 'midi'));
    store.commit(
      addBinding(
        newBinding({
          id: id(50) as BindingId,
          controller: id(60) as ControllerId,
          control: { type: 'cc', channel: 1, number: 1 },
          spec: spec('/opacity'),
        }),
      ),
    );
    const current = () => project().bindings[0]!;
    store.commit(setBindingInput(current().id, 'relative'));
    expect(current()).toMatchObject({
      input: 'relative',
      behavior: 'relative',
      encoding: 'twos-complement',
    });
    store.commit(setBindingInput(current().id, 'velocity'));
    expect(current().input).toBe('relative');
    store.commit(setBindingInput(current().id, 'momentary'));
    expect(current()).toMatchObject({
      input: 'momentary',
      behavior: 'fixed',
      encoding: null,
    });
    store.commit(setBindingInput(current().id, 'absolute'));
    expect(current().behavior).toBe('absolute');
  });

  it('removes several bindings at once', () => {
    const { store, project, spec } = bound();
    store.commit(
      addBinding(
        newBinding({
          id: id(51) as BindingId,
          controller: KEYBOARD,
          control: { type: 'key', code: 'KeyB' },
          spec: spec('/visible'),
        }),
      ),
    );
    store.commit(removeBindings([id(50) as BindingId, id(51) as BindingId]));
    expect(project().bindings).toEqual([]);
  });

  it('adds a new device’s controller with its first binding as one Undo step', () => {
    const { store, project, spec } = setup();
    const binding = newBinding({
      id: id(50) as BindingId,
      controller: KEYBOARD,
      control: { type: 'note', channel: 1, number: 36 },
      spec: spec('/visible'),
    });
    store.commit(
      addControllerWithBinding(
        { id: id(60) as ControllerId, kind: 'midi', name: 'Launchpad' },
        binding,
      ),
    );
    expect(project().controllers).toEqual([
      { id: id(60), kind: 'midi', name: 'Launchpad', deadZones: [] },
    ]);
    expect(project().bindings[0]!.controller).toBe(id(60));
    expect(parseProject(project()).ok).toBe(true);
    store.undo();
    expect(project().controllers).toEqual([]);
    expect(project().bindings).toEqual([]);
  });

  it('adds, renames, and deletes a controller, with a name of its own', () => {
    const { store, project, lastLabel } = setup();
    store.commit(addController(id(60) as ControllerId, 'midi', ' Launchpad '));
    store.commit(addController(id(61) as ControllerId, 'midi', 'Launchpad'));
    store.commit(addController(id(62) as ControllerId, 'gamepad'));
    expect(project().controllers.map((entry) => entry.name)).toEqual([
      'Launchpad',
      'Launchpad 2',
      'Game controller',
    ]);
    store.commit(renameController(id(62) as ControllerId, 'Pad'));
    expect(project().controllers[2]!.name).toBe('Pad');
    expect(lastLabel()).toBe('controller.name');
    store.commit(deleteController(id(61) as ControllerId));
    expect(project().controllers).toHaveLength(2);
    expect(lastLabel()).toBe('controller.delete');
  });
});

describe('binding state', () => {
  it('is valid, missing its target, or reserved; one control may drive several', () => {
    const { store, project, spec, layer } = setup();
    const make = (n: number, code: string, key: string) =>
      newBinding({
        id: id(n) as BindingId,
        controller: KEYBOARD,
        control: { type: 'key', code },
        spec: spec(key),
      });
    store.commit(addBinding(make(50, 'KeyA', '/opacity')));
    const first = () => project().bindings[0]!;
    expect(bindingState(project(), first())).toEqual({ state: 'valid' });
    expect(
      bindingsOfControl(project(), KEYBOARD, { type: 'key', code: 'KeyZ' }),
    ).toEqual([]);
    const shared = {
      ...project(),
      bindings: [first(), make(51, 'KeyA', '/visible')],
    };
    expect(bindingState(shared, first())).toEqual({ state: 'valid' });
    expect(
      bindingsOfControl(shared, KEYBOARD, { type: 'key', code: 'KeyA' }).map(
        (binding) => binding.id,
      ),
    ).toEqual([id(50), id(51)]);
    expect(sameControlAs(shared, first()).map((binding) => binding.id)).toEqual(
      [id(51)],
    );
    expect(sameControlAs(project(), first())).toEqual([]);
    expect(bindingState(project(), make(52, 'KeyT', '/opacity'))).toEqual({
      state: 'reserved',
    });
    expect(bindingState(project(), make(53, 'F1', '/opacity'))).toEqual({
      state: 'reserved',
    });
    expect(bindingsOn(project(), [layer().id])).toHaveLength(1);
    expect(bindingsOn(project(), [id(99)])).toEqual([]);
    const left = first();
    store.commit(deleteLayer(layer().id));
    expect(project().bindings).toEqual([]);
    expect(bindingState({ ...project(), bindings: [left] }, left)).toEqual({
      state: 'missing-target',
    });
  });

  it('opens a project whose binding target is gone', () => {
    const { project, spec } = setup();
    const binding = newBinding({
      id: id(50) as BindingId,
      controller: KEYBOARD,
      control: keyT,
      spec: spec('/opacity'),
    });
    const gone = {
      ...binding,
      target: { kind: 'setting', owner: id(99), key: 'opacity' },
    } as const;
    expect(parseProject({ ...project(), bindings: [gone] }).ok).toBe(true);
  });

  it('opens a binding on OSC with no controller of the project, and refuses a key on it', () => {
    const { project, spec } = setup();
    const fader = newBinding({
      id: id(50) as BindingId,
      controller: OSC,
      control: { type: 'osc', address: '/fader1' },
      spec: spec('/opacity'),
    });
    expect(fader.input).toBe('absolute');
    expect(parseProject({ ...project(), bindings: [fader] }).ok).toBe(true);
    const wrong = newBinding({
      id: id(50) as BindingId,
      controller: OSC,
      control: keyT,
      spec: spec('/opacity'),
    });
    const result = parseProject({ ...project(), bindings: [wrong] });
    expect(result.ok ? [] : result.reasons).toEqual([
      `Binding ${id(50)}: a key control is not on a osc controller.`,
    ]);
  });

  it('changes the address of an OSC binding, and refuses a bad one or another control', () => {
    const { store, spec, project } = setup();
    const fader = newBinding({
      id: id(50) as BindingId,
      controller: OSC,
      control: { type: 'osc', address: '/fader1' },
      spec: spec('/opacity'),
    });
    store.commit(addBinding(fader));
    store.commit(setOscAddress(fader.id, '/mixer/fader2'));
    expect(project().bindings[0]!.control).toEqual({
      type: 'osc',
      address: '/mixer/fader2',
    });
    const refused = store.commit(setOscAddress(fader.id, 'fader3'));
    expect(refused.ok).toBe(false);
    expect(project().bindings[0]!.control).toEqual({
      type: 'osc',
      address: '/mixer/fader2',
    });
  });

  it('refuses a binding of a missing controller, of the wrong kind, or that does not fit', () => {
    const { project, spec } = setup();
    const binding = newBinding({
      id: id(50) as BindingId,
      controller: KEYBOARD,
      control: keyT,
      spec: spec('/opacity'),
    });
    const reasons = (input: unknown) => {
      const result = parseProject(input);
      return result.ok ? [] : result.reasons;
    };
    expect(
      reasons({ ...project(), bindings: [{ ...binding, controller: id(60) }] }),
    ).toEqual([
      `Binding ${id(50)} uses a controller the project does not have.`,
    ]);
    const midi = {
      id: id(60),
      kind: 'midi',
      name: 'M',
    };
    expect(
      reasons({
        ...project(),
        controllers: [midi],
        bindings: [{ ...binding, controller: id(60) }],
      }),
    ).toEqual([
      `Binding ${id(50)}: a key control is not on a midi controller.`,
    ]);
    expect(
      reasons({
        ...project(),
        bindings: [{ ...binding, behavior: 'absolute' }],
      }),
    ).toEqual([
      `Binding ${id(50)}: momentary input can't have absolute behavior on this target.`,
    ]);
    expect(
      reasons({ ...project(), controllers: [midi, { ...midi, name: 'N' }] }),
    ).toEqual([`The ID ${id(60)} is used more than once.`]);
  });

  it('reads a solid color’s saved components and an effect’s settings', () => {
    const { store, project, layer } = setup();
    store.commit(addEffect(layer().id, 'color.adjustment', id(70) as EffectId));
    const brightness = {
      kind: 'setting',
      owner: id(70),
      key: 'brightness',
    } as const;
    expect(savedValue(project(), brightness)).toBe(0);
    expect(
      savedValue(project(), {
        kind: 'color',
        owner: layer().source.id,
        key: 'color',
        component: 'red',
      }),
    ).toBeUndefined();
    expect(
      savedValue(project(), {
        kind: 'color',
        owner: layer().source.id,
        key: 'stops.s2',
        component: 'brightness',
      }),
    ).toBe(1);
    const source = {
      id: layer().source.id,
      definitionId: 'generated.solid-color' as const,
      definitionVersion: 1 as const,
      parameters: { color: [0.5, 0.25, 1, 0.75] as Color },
    };
    const solid: Project = {
      ...project(),
      scenes: [{ ...project().scenes[0]!, layers: [{ ...layer(), source }] }],
    };
    expect(
      savedValue(solid, {
        kind: 'color',
        owner: source.id,
        key: 'color',
        component: 'blue',
      }),
    ).toBe(1);
    expect(
      savedValue(solid, { kind: 'setting', owner: source.id, key: 'alpha' }),
    ).toBe(0.75);
    expect(
      savedValue(solid, { kind: 'setting', owner: source.id, key: 'angle' }),
    ).toBeUndefined();
    expect(
      savedValue(solid, { kind: 'setting', owner: layer().id, key: 'angle' }),
    ).toBeUndefined();
  });
});

describe('Run action targets', () => {
  it('name their show preset or arrangement, and Blackout belongs to nothing', () => {
    expect(targetOwner({ kind: 'recall', preset: 'p' })).toBe('p');
    expect(targetOwner({ kind: 'blackout' })).toBe('blackout');
    expect(targetKey({ kind: 'recall', preset: 'p' })).toBe('recall/p');
    expect(targetOwner({ kind: 'auto' })).toBe('auto');
    const play = { kind: 'arrangement', arrangement: 'a' } as const;
    expect(targetOwner(play)).toBe('a');
    expect(targetKey(play)).toBe('arrangement/a');
  });

  it('are valid while their preset or arrangement is there, and have no saved value', () => {
    const { project } = setup();
    expect(actionExists(project(), { kind: 'recall', preset: 'gone' })).toBe(
      false,
    );
    expect(actionExists(project(), { kind: 'blackout' })).toBe(true);
    expect(actionExists(project(), { kind: 'auto' })).toBe(true);
    expect(
      actionExists(project(), { kind: 'arrangement', arrangement: 'gone' }),
    ).toBe(false);
    expect(savedValue(project(), { kind: 'blackout' })).toBeUndefined();
  });

  it('offer a video Play / Pause and Restart, owned by its layer', () => {
    const project = linkedProject();
    const video = project.scenes[0]!.layers.find(
      (layer) => layer.id === LINKED_ORIGINAL,
    )!;
    const playback = actionTargets(project).filter(
      (spec) => spec.target.kind === 'playback',
    );
    expect(
      playback.map((spec) => [spec.target, spec.layerId, spec.layerName]),
    ).toEqual([
      [
        { kind: 'playback', source: LINKED_SOURCE, action: 'toggle' },
        video.id,
        video.name,
      ],
      [
        { kind: 'playback', source: LINKED_SOURCE, action: 'restart' },
        video.id,
        video.name,
      ],
    ]);
    const target = {
      kind: 'playback',
      source: LINKED_SOURCE,
      action: 'toggle',
    } as const;
    expect(targetOwner(target)).toBe(LINKED_SOURCE);
    expect(targetKey(target)).toBe(`playback/${LINKED_SOURCE}/toggle`);
    expect(actionExists(project, target)).toBe(true);
    const next = { ...target, action: 'next' } as const;
    expect(actionExists(project, next)).toBe(false);
    expect(actionExists(project, { ...target, source: id(999) })).toBe(false);
  });

  it('go with their layer, and the delete names them first; a linked copy keeps them', () => {
    const store = createProjectStore(linkedProject());
    const project = () => store.getState().project;
    const copy = project().scenes[0]!.layers[2]!.id;
    store.commit(
      addBinding(
        newBinding({
          id: id(95) as BindingId,
          controller: KEYBOARD,
          control: keyT,
          spec: {
            target: {
              kind: 'playback',
              source: LINKED_SOURCE,
              action: 'restart',
            },
            range: { min: 0, max: 1 },
            scale: 1,
          },
        }),
      ),
    );
    const lost = () =>
      losses(project(), { kind: 'layer', id: LINKED_ORIGINAL }).bindings;
    expect(lost()).toEqual([]);
    store.commit(deleteLayer(copy));
    expect(lost()).toHaveLength(1);
    store.commit(deleteLayer(LINKED_ORIGINAL));
    expect(project().bindings).toEqual([]);
  });

  it('give a playlist all four, and other sources none', () => {
    expect(playbackActions({ definitionId: 'media.playlist' })).toEqual([
      'previous',
      'toggle',
      'next',
      'restart',
    ]);
    expect(playbackActions({ definitionId: 'media.video' })).toEqual([
      'toggle',
      'restart',
    ]);
    expect(playbackActions({ definitionId: 'media.sequence' })).toEqual([
      'toggle',
      'restart',
    ]);
    expect(playbackActions({ definitionId: 'media.image' })).toEqual([]);
    const { project } = setup();
    expect(
      actionTargets(project()).some((spec) => spec.target.kind === 'playback'),
    ).toBe(false);
  });
});

describe('same control, same target', () => {
  it('match whatever order their fields were written in', () => {
    const binding = newBinding({
      id: '00000000-0000-4000-8000-000000000001' as BindingId,
      controller: KEYBOARD,
      control: { type: 'note', channel: 1, number: 60 },
      spec: {
        target: { kind: 'setting', owner: 'o', key: 'k' },
        range: { min: 0, max: 1 },
        scale: 1,
      },
    });
    const note = { number: 60, channel: 1, type: 'note' } as const;
    expect(bindingsOfControl({ bindings: [binding] }, KEYBOARD, note)).toEqual([
      binding,
    ]);
    expect(
      sameTarget(
        { kind: 'setting', owner: 'o', key: 'k' },
        { key: 'k', owner: 'o', kind: 'setting' },
      ),
    ).toBe(true);
    expect(
      sameTarget(
        { kind: 'setting', owner: 'o', key: 'k' },
        { kind: 'setting', owner: 'o', key: 'other' },
      ),
    ).toBe(false);
  });
});

describe('edges of targets and ranges', () => {
  it('takes a binding whose ends are the same value', () => {
    expect(
      rangeProblem(
        { min: 0.5, max: 0.5, fixed: 0.5, behavior: 'fixed' },
        { range: { min: 0, max: 1 } },
      ),
    ).toBeUndefined();
  });

  it('finds the one show preset a recall names', () => {
    const project = {
      ...createNewProject(sequentialIds()),
      showPresets: [{ id: 'p1' }],
    } as never;
    expect(actionExists(project, { kind: 'recall', preset: 'p1' })).toBe(true);
  });

  it('reads a hidden layer as 0', () => {
    const project = createNewProject(sequentialIds());
    const layer = project.scenes[0]!.layers[0]!;
    const hidden = {
      ...project,
      scenes: [
        { ...project.scenes[0]!, layers: [{ ...layer, visible: false }] },
      ],
    };
    expect(savedValue(hidden, { kind: 'visibility', layer: layer.id })).toBe(0);
  });
});
