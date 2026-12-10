import { describe, expect, it } from 'vitest';
import { layerTargets, targetKey } from './bindings';
import { editText } from './edit-text';
import { addEffect, setEffectParameter } from './effect-edits';
import { createNewProject } from './new-project';
import {
  parseProject,
  projectFileText,
  type EffectId,
  type Project,
} from './project';
import { createProjectStore } from './project-store';
import { labelText } from './strings';
import { settings } from './test-effects';
import { sequentialIds } from './test-ids';
import { layerGroups } from './timeline';

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n)}`;

const SAVED_EFFECTS = [
  {
    id: id(10),
    definitionId: 'color.adjustment',
    definitionVersion: 1,
    bypassed: false,
    parameters: {
      brightness: 0.25,
      contrast: -0.5,
      saturation: 1,
      gamma: 2.2,
      amount: 0.75,
    },
    masks: [],
  },
  {
    id: id(11),
    definitionId: 'time.feedback',
    definitionVersion: 1,
    bypassed: true,
    parameters: {
      amount: 0.6,
      decay: 0.25,
      scale: 1.5,
      rotation: -90,
      'drift-x': 0.1,
      'drift-y': -0.2,
      blend: 'add',
    },
    masks: [],
  },
  {
    id: id(12),
    definitionId: 'time.trails',
    definitionVersion: 1,
    bypassed: false,
    parameters: {
      decay: 0.9,
      scale: 0.5,
      rotation: 45,
      'drift-x': 0,
      'drift-y': 0.3,
      blend: 'normal',
    },
    masks: [],
  },
  {
    id: id(13),
    definitionId: 'time.freeze',
    definitionVersion: 1,
    bypassed: false,
    parameters: { frozen: true, release: 500 },
    masks: [],
  },
  {
    id: id(14),
    definitionId: 'time.echo',
    definitionVersion: 1,
    bypassed: false,
    parameters: { delay: 6, mix: 0.4, repeat: 0.8, blend: 'lighten' },
    masks: [],
  },
];

function savedProject(): Record<string, unknown> {
  const project = JSON.parse(
    JSON.stringify(createNewProject(sequentialIds())),
  ) as Project;
  const scene = project.scenes[0]!;
  const layer = scene.layers[0]!;
  Object.assign(layer, {
    effects: JSON.parse(JSON.stringify(SAVED_EFFECTS)) as unknown,
    reactions: [
      {
        id: id(20),
        target: { owner: id(11), key: 'drift-x' },
        signal: 'beat',
        input: null,
        depth: 0.5,
        direction: 'up',
        attack: 10,
        hold: 0,
        release: 200,
        delay: 0,
      },
    ],
  });
  const point = (n: number, value: unknown) => ({
    id: id(n),
    beat: 0,
    value,
    shape: 'step',
  });
  Object.assign(scene.timeline, {
    cycleBeats: 16,
    lanes: [
      { target: { owner: id(13), key: 'frozen' }, points: [point(30, true)] },
      { target: { owner: id(14), key: 'delay' }, points: [point(31, 3)] },
      {
        target: { owner: id(10), key: 'bypassed' },
        points: [point(32, false)],
      },
    ],
  });
  const binding = (n: number, target: object, behavior: string) => ({
    id: id(n),
    controller: 'keyboard',
    control: { type: 'key', code: 'KeyA' },
    target,
    input: 'momentary',
    behavior,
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
  Object.assign(project, {
    bindings: [
      binding(40, { kind: 'switch', owner: id(13), key: 'frozen' }, 'toggle'),
      binding(41, { kind: 'setting', owner: id(14), key: 'mix' }, 'fixed'),
    ],
  });
  return project;
}

function loaded(): Project {
  const result = parseProject(savedProject());
  if (!result.ok) throw new Error(result.reasons.join('\n'));
  return result.project;
}

describe('the five effects, as pinned before each effect became its own file', () => {
  it('saves a project with every effect back byte for byte', () => {
    const project = loaded();
    const file = projectFileText(project);
    expect(file).toMatchSnapshot();
    expect(JSON.stringify(project.scenes[0]!.layers[0]!.effects)).toBe(
      JSON.stringify(SAVED_EFFECTS),
    );
    const again = parseProject(JSON.parse(file));
    expect(again.ok && projectFileText(again.project)).toBe(file);
  });

  it.each([
    ['color.adjustment', 'brightness', 0.1, 'Change brightness'],
    ['color.adjustment', 'contrast', 0.1, 'Change contrast'],
    ['color.adjustment', 'saturation', 0.1, 'Change saturation'],
    ['color.adjustment', 'gamma', 2, 'Change gamma'],
    ['color.adjustment', 'amount', 0.1, 'Change amount'],
    ['time.feedback', 'amount', 0.1, 'Change amount'],
    ['time.feedback', 'decay', 0.1, 'Change decay'],
    ['time.feedback', 'scale', 2, 'Change scale per second'],
    ['time.feedback', 'rotation', 10, 'Change rotation per second'],
    ['time.feedback', 'drift-x', 0.1, 'Change position X per second'],
    ['time.feedback', 'drift-y', 0.1, 'Change position Y per second'],
    ['time.feedback', 'blend', 'add', 'Change blend'],
    ['time.trails', 'decay', 0.1, 'Change decay'],
    ['time.trails', 'blend', 'add', 'Change blend'],
    ['time.freeze', 'frozen', true, 'Freeze or release'],
    ['time.freeze', 'release', 100, 'Change release blend'],
    ['time.echo', 'delay', 2, 'Change delay'],
    ['time.echo', 'mix', 0.1, 'Change echo mix'],
    ['time.echo', 'repeat', 0.1, 'Change echo repeat'],
    ['time.echo', 'blend', 'add', 'Change blend'],
  ] as const)(
    'names a change of %s %s in Undo',
    (definition, key, value, name) => {
      const store = createProjectStore(createNewProject(sequentialIds()));
      const layer = store.getState().project.scenes[0]!.layers[0]!;
      const effect = id(50) as EffectId;
      store.commit(addEffect(layer.id, definition, effect));
      store.commit(
        setEffectParameter(
          { id: effect, definitionId: definition },
          key,
          value,
        ),
      );
      const { undoStack, project } = store.getState();
      expect(undoStack.map((entry) => editText(entry.label))).toEqual([
        'Add effect',
        name,
      ]);
      expect(settings(project.scenes[0]!.layers[0]!.effects[0])[key]).toBe(
        value,
      );
    },
  );

  it('offers these Timeline lanes for each effect', () => {
    const layer = loaded().scenes[0]!.layers[0]!;
    const lanes = layerGroups(layer)
      .filter((group) => group.kind === 'effect')
      .map((group) => [
        group.definitionId,
        ...group.targets.map(
          (target) =>
            `${target.key}: ${target.kind.type}, ${labelText(target.label)}`,
        ),
      ]);
    expect(lanes).toEqual([
      [
        'color.adjustment',
        'bypassed: switch, Bypass',
        'brightness: number, Brightness (%)',
        'contrast: number, Contrast (%)',
        'saturation: number, Saturation (%)',
        'gamma: number, Gamma',
        'amount: number, Amount (%)',
      ],
      [
        'time.feedback',
        'bypassed: switch, Bypass',
        'amount: number, Amount (%)',
        'decay: number, Decay per second (%)',
        'scale: number, Scale per second (%)',
        'rotation: number, Rotation per second (°)',
        'drift-x: number, Position X per second (%)',
        'drift-y: number, Position Y per second (%)',
      ],
      [
        'time.trails',
        'bypassed: switch, Bypass',
        'decay: number, Decay per second (%)',
        'scale: number, Scale per second (%)',
        'rotation: number, Rotation per second (°)',
        'drift-x: number, Position X per second (%)',
        'drift-y: number, Position Y per second (%)',
      ],
      [
        'time.freeze',
        'bypassed: switch, Bypass',
        'frozen: switch, Frozen',
        'release: number, Release blend (ms)',
      ],
      [
        'time.echo',
        'bypassed: switch, Bypass',
        'delay: number, Delay (frames)',
        'mix: number, Mix (%)',
        'repeat: number, Repeat (%)',
      ],
    ]);
  });

  it('offers these controller targets for each effect', () => {
    const layer = loaded().scenes[0]!.layers[0]!;
    const owners = new Set(layer.effects.map((effect) => effect.id as string));
    const targets = layerTargets(layer)
      .filter((spec) => owners.has(targetKey(spec.target).split('/')[0]!))
      .map(
        (spec) =>
          `${targetKey(spec.target).replace(id(0).slice(0, -1), '')} ${spec.target.kind}, ${labelText(spec.label)}, ${String(spec.range.min)} to ${String(spec.range.max)}, ×${String(spec.scale)}, ${spec.boundary}`,
      );
    expect(targets).toEqual([
      '10/brightness setting, Brightness (%), -1 to 1, ×100, clamp',
      '10/contrast setting, Contrast (%), -1 to 1, ×100, clamp',
      '10/saturation setting, Saturation (%), -1 to 1, ×100, clamp',
      '10/gamma setting, Gamma, 0.2 to 5, ×1, clamp',
      '10/amount setting, Amount (%), 0 to 1, ×100, clamp',
      '11/amount setting, Amount (%), 0 to 1, ×100, clamp',
      '11/decay setting, Decay per second (%), 0 to 1, ×100, clamp',
      '11/scale setting, Scale per second (%), 0.25 to 4, ×100, clamp',
      '11/rotation setting, Rotation per second (°), -360 to 360, ×1, clamp',
      '11/drift-x setting, Position X per second (%), -1 to 1, ×100, clamp',
      '11/drift-y setting, Position Y per second (%), -1 to 1, ×100, clamp',
      '12/decay setting, Decay per second (%), 0 to 1, ×100, clamp',
      '12/scale setting, Scale per second (%), 0.25 to 4, ×100, clamp',
      '12/rotation setting, Rotation per second (°), -360 to 360, ×1, clamp',
      '12/drift-x setting, Position X per second (%), -1 to 1, ×100, clamp',
      '12/drift-y setting, Position Y per second (%), -1 to 1, ×100, clamp',
      '13/release setting, Release blend (ms), 0 to 2000, ×1, clamp',
      '14/delay setting, Delay (frames), 1 to 8, ×1, clamp',
      '14/mix setting, Mix (%), 0 to 1, ×100, clamp',
      '14/repeat setting, Repeat (%), 0 to 0.95, ×100, clamp',
      '13/frozen switch, Frozen, 0 to 1, ×1, clamp',
    ]);
  });

  it.each([
    [
      { definitionId: 'color.plasma' },
      'Unknown effect definition "color.plasma"',
    ],
    [{ definitionVersion: 2 }, 'definitionVersion'],
    [{ parameters: { frozen: true, release: 0.5 } }, 'parameters.release'],
    [{ parameters: { frozen: true, release: 2001 } }, 'parameters.release'],
    [{ parameters: { frozen: true } }, 'parameters.release'],
    [{ parameters: { frozen: 1, release: 0 } }, 'parameters.frozen'],
    [
      { parameters: { frozen: true, release: 0, extra: 1 } },
      'Unrecognized key',
    ],
  ])('rejects a saved effect changed to %j', (change, reason) => {
    const input = savedProject() as unknown as Project;
    Object.assign(input.scenes[0]!.layers[0]!.effects[3]!, change);
    const result = parseProject(input);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.reasons.join('\n')).toContain(reason);
  });

  it('rejects a blend the effect does not have', () => {
    const input = savedProject() as unknown as Project;
    Object.assign(input.scenes[0]!.layers[0]!.effects[4]!.parameters, {
      blend: 'multiply',
    });
    expect(parseProject(input).ok).toBe(false);
  });
});
