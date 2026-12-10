import { describe, expect, it } from 'vitest';
import { addReaction, newReaction } from './audio-edits';
import { addBinding } from './binding-edits';
import { KEYBOARD, layerTargets, newBinding } from './bindings';
import { layerColors } from './colors';
import type { BindingId } from './definitions/controls';
import {
  SHADER_DEFINITION_ID,
  SHADER_PREVIEW_SOURCE_ID,
  shaderParametersSchema,
  defaultShaderParameters,
  type ShaderVariable,
} from './definitions/shader';
import { losses } from './delete-losses';
import { addLayer, setShaderParameter } from './edits';
import { createNewProject } from './new-project';
import { lostSourceKeys, sourceSpecs } from './parameters';
import { reactiveSettings, type LayerId, type SourceId } from './project';
import { createProjectStore } from './project-store';
import { settingValue } from './setting-values';
import {
  applyShaderCode,
  setShaderVariable,
  setShaderVariables,
  showShaderDraft,
} from './shader-edits';
import { shaderCandidates, tickedVariable } from './shader-variables';
import { changeSource } from './source-edits';
import { newGeneratedSource } from './sources';
import { sequentialIds } from './test-ids';
import { layerGroups } from './timeline';
import { addPoint } from './timeline-edits';
import { trialProject } from './trial';

const CODE = `const float rings = 28.0;
const float pulse = 3.0;
const int steps = 4;
const vec3 light = vec3(0.96, 0.77, 0.33);
void mainImage(out vec4 c, in vec2 p) { c = vec4(light * rings * pulse, 1.0); }`;

const ticked = (code: string, ...names: string[]): ShaderVariable[] =>
  shaderCandidates(code)
    .filter((candidate) => names.includes(candidate.name))
    .map(tickedVariable);

function setUp(...names: string[]) {
  const ids = sequentialIds();
  const store = createProjectStore(createNewProject(ids));
  const scene = () => store.getState().project.scenes[0]!;
  const layerId = ids() as LayerId;
  const sourceId = ids() as SourceId;
  store.commit(
    addLayer(
      scene().id,
      layerId,
      newGeneratedSource(SHADER_DEFINITION_ID, sourceId),
    ),
  );
  store.commit(applyShaderCode(sourceId, CODE));
  store.commit(setShaderVariables(sourceId, ticked(CODE, ...names)));
  const layer = () => scene().layers.at(-1)!;
  const parameters = () => {
    const { source } = layer();
    if (source.definitionId !== SHADER_DEFINITION_ID) throw new Error('Kind.');
    return source.parameters;
  };
  const variable = (name: string) =>
    parameters().variables.find((entry) => entry.name === name);
  const drive = (name: string) => {
    const target = { owner: sourceId, key: `var:${name}` };
    const made = [
      store.commit(
        addReaction(layerId, newReaction(ids() as never, target, null)),
      ),
      store.commit(
        addPoint(scene().id, target, {
          id: ids() as never,
          beat: 0,
          value: variable(name)!.value as number,
        }),
      ),
      store.commit(
        addBinding(
          newBinding({
            id: ids() as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: `Key${name.toUpperCase()[0]!}` },
            spec: layerTargets(layer()).find(
              ({ target: found }) =>
                found.kind === 'setting' && found.key === target.key,
            )!,
          }),
        ),
      ),
    ];
    expect(made.map((result) => result.ok)).toEqual([true, true, true]);
  };
  const driven = () => {
    const { project } = store.getState();
    return {
      reactions: layer().reactions.map(({ target }) => target.key),
      lanes: scene().timeline.lanes.map(({ target }) => target.key),
      bindings: project.bindings.map(({ target }) =>
        'key' in target ? target.key : target.kind,
      ),
    };
  };
  return {
    store,
    ids,
    sourceId,
    layerId,
    layer,
    parameters,
    variable,
    drive,
    driven,
  };
}

describe('the pasted code of a Custom shader', () => {
  it('stays as pasted, character for character, when applied and its variables ticked', () => {
    const odd = `const  float\trings =28.0 ;\r\n/* rings */ const float pulse=3.0;\r\nvoid mainImage(out vec4 c, in vec2 p) { c = vec4(rings * pulse); }\n`;
    const { store, sourceId, parameters } = setUp();
    store.commit(applyShaderCode(sourceId, odd));
    expect(parameters().code).toBe(odd);
    expect(
      store.commit(setShaderVariables(sourceId, ticked(odd, 'rings', 'pulse')))
        .ok,
    ).toBe(true);
    expect(parameters().variables.map(({ name }) => name)).toEqual([
      'rings',
      'pulse',
    ]);
    expect(parameters().code).toBe(odd);
  });
});

describe('the saved variables of a Custom shader', () => {
  const saves = (variables: unknown[]) =>
    shaderParametersSchema.safeParse({
      ...defaultShaderParameters(),
      variables,
    }).success;
  const rings = ticked(CODE, 'rings')[0]!;
  const light = ticked(CODE, 'light')[0]!;

  it('saves none at first, and reads a file without the list as none', () => {
    expect(defaultShaderParameters().variables).toEqual([]);
    const old = { ...defaultShaderParameters(), variables: undefined };
    expect(shaderParametersSchema.parse(old).variables).toEqual([]);
  });

  it('takes numbers inside Min and Max, colors, and a point’s part', () => {
    expect(saves([rings, light])).toBe(true);
    expect(saves([{ ...rings, name: 'center.x' }])).toBe(true);
    expect(saves([{ ...rings, value: 0 }, light])).toBe(true);
    expect(saves([{ ...rings, value: 56 }])).toBe(true);
  });

  it('refuses a value outside, Min not under Max, a name twice, a bad name, a fraction for a whole number', () => {
    expect(saves([{ ...rings, value: 57 }])).toBe(false);
    expect(saves([{ ...rings, value: -1 }])).toBe(false);
    expect(saves([{ ...rings, min: 56 }])).toBe(false);
    expect(saves([{ ...rings, min: 28, max: 28 }])).toBe(false);
    expect(saves([{ ...rings, min: 60, max: 50, value: 55 }])).toBe(false);
    expect(saves([rings, { ...light, name: 'rings' }])).toBe(false);
    expect(saves([{ ...rings, name: 'a.z' }])).toBe(false);
    expect(saves([{ ...rings, name: '2a' }])).toBe(false);
    expect(saves([{ ...rings, whole: true, value: 1.5 }])).toBe(false);
    expect(saves([{ ...rings, whole: true, max: 56.5 }])).toBe(false);
    expect(saves([{ ...rings, whole: true }])).toBe(true);
    expect(saves([{ ...light, value: [2, 0, 0, 1] }])).toBe(false);
  });

  it('takes 32 at most', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, at) => ({
        ...rings,
        name: `v${String(at)}`,
      }));
    expect(saves(many(32))).toBe(true);
    expect(saves(many(33))).toBe(false);
  });
});

describe('a ticked variable as a setting', () => {
  it('is a number setting of the source, under its own key and name', () => {
    const { layer, sourceId } = setUp('rings', 'steps', 'light');
    const specs = sourceSpecs(layer().source);
    expect(specs.map(({ key }) => key)).toEqual([
      'speed',
      'var:rings',
      'var:steps',
    ]);
    expect(specs[1]).toEqual({
      key: 'var:rings',
      range: { min: 0, max: 56 },
      boundary: 'clamp',
      label: { text: 'rings' },
      scale: 1,
    });
    expect(specs[2]).toMatchObject({ whole: true, range: { min: 0, max: 8 } });
    expect(reactiveSettings(layer()).get(sourceId)).toEqual(specs);
    expect(
      layerGroups(layer())
        .find((group) => group.kind === 'source')
        ?.targets.map(({ key }) => key),
    ).toEqual(['speed', 'var:rings', 'var:steps']);
    expect(sourceSpecs({ definitionId: SHADER_DEFINITION_ID })).toHaveLength(1);
    expect(sourceSpecs({ definitionId: 'none' })).toEqual([]);
  });

  it('reads its saved value, and Speed’s', () => {
    const { layer, sourceId } = setUp('rings', 'light');
    expect(settingValue(layer(), sourceId, 'var:rings')).toBe(28);
    expect(settingValue(layer(), sourceId, 'speed')).toBe(1);
    expect(settingValue(layer(), sourceId, 'var:light')).toBeUndefined();
    expect(settingValue(layer(), sourceId, 'var:pulse')).toBeUndefined();
  });

  it('gives a color variable to the layer’s colors, so a control can bind its parts', () => {
    const { layer, sourceId } = setUp('rings', 'light');
    expect(layerColors(layer())).toEqual([
      {
        owner: sourceId,
        key: 'var:light',
        color: [0.96, 0.77, 0.33, 1],
        part: 'light',
      },
    ]);
    expect(
      layerTargets(layer()).filter(({ target }) => target.kind === 'color'),
    ).toHaveLength(6);
  });

  it('sets a value: a number for a number, a color for a color', () => {
    const { store, sourceId, variable } = setUp('rings', 'light');
    expect(store.commit(setShaderVariable(sourceId, 'rings', 40)).ok).toBe(
      true,
    );
    store.commit(setShaderVariable(sourceId, 'light', [1, 0, 0, 1]));
    expect(variable('rings')?.value).toBe(40);
    expect(variable('light')?.value).toEqual([1, 0, 0, 1]);
    store.commit(setShaderVariable(sourceId, 'rings', [1, 0, 0, 1]));
    store.commit(setShaderVariable(sourceId, 'light', 3));
    store.commit(setShaderVariable(sourceId, 'pulse', 3));
    expect(variable('rings')?.value).toBe(40);
    expect(variable('light')?.value).toEqual([1, 0, 0, 1]);
    expect(store.commit(setShaderVariable(sourceId, 'rings', 99)).ok).toBe(
      false,
    );
    expect(store.getState().undoStack.at(-1)?.label).toBe('shader.variable');
  });

  it('refuses Min or Max that would leave a lane point outside, and a variable the code has not', () => {
    const { store, sourceId, drive, parameters } = setUp('rings');
    drive('rings');
    const [rings] = parameters().variables;
    if (rings?.kind !== 'number') throw new Error('Kind.');
    expect(
      store.commit(setShaderVariables(sourceId, [{ ...rings, max: 100 }])).ok,
    ).toBe(true);
    expect(
      store.commit(
        setShaderVariables(sourceId, [{ ...rings, value: 5, max: 20 }]),
      ).ok,
    ).toBe(false);
    const gone = store.commit(
      setShaderVariables(sourceId, [{ ...rings, name: 'gone' }]),
    );
    expect(gone).toMatchObject({
      ok: false,
      reasons: ['Layer 2: its code has no variable gone to set.'],
    });
    expect(
      store.commit(setShaderVariables(sourceId, [{ ...rings, name: 'steps' }]))
        .ok,
    ).toBe(false);
  });
});

describe('a variable that stops being a setting', () => {
  it('takes its reaction, lane and bind along when unticked, as one Undo step', () => {
    const { store, sourceId, drive, driven, parameters } = setUp(
      'rings',
      'pulse',
    );
    drive('rings');
    drive('pulse');
    const before = store.getState().undoStack.length;
    const pulse = parameters().variables.filter(
      (variable) => variable.name === 'pulse',
    );
    expect(store.commit(setShaderVariables(sourceId, pulse)).ok).toBe(true);
    expect(driven()).toEqual({
      reactions: ['var:pulse'],
      lanes: ['var:pulse'],
      bindings: ['var:pulse'],
    });
    expect(store.getState().undoStack).toHaveLength(before + 1);
    store.undo();
    expect(driven().lanes).toEqual(['var:rings', 'var:pulse']);
    expect(driven().bindings).toEqual(['var:rings', 'var:pulse']);
  });

  it('says what new code would take along, and takes it on Apply', () => {
    const { store, sourceId, drive, driven, variable } = setUp(
      'rings',
      'pulse',
      'light',
    );
    drive('rings');
    drive('pulse');
    const { project } = store.getState();
    expect(
      losses(project, {
        kind: 'variables',
        source: sourceId,
        names: ['rings'],
      }),
    ).toMatchObject({ reactions: 1, lanes: 1, bindings: [{}] });
    expect(
      losses(project, { kind: 'variables', source: sourceId, names: [] }),
    ).toMatchObject({ reactions: 0, lanes: 0, bindings: [] });
    const renamed = CODE.replaceAll('rings', 'circles').replace('3.0', '5.0');
    expect(store.commit(applyShaderCode(sourceId, renamed)).ok).toBe(true);
    expect(variable('rings')).toBeUndefined();
    expect(variable('pulse')).toMatchObject({ value: 5, written: 5 });
    expect(variable('light')).toBeDefined();
    expect(driven()).toEqual({
      reactions: ['var:pulse'],
      lanes: ['var:pulse'],
      bindings: ['var:pulse'],
    });
    store.undo();
    expect(variable('rings')).toBeDefined();
    expect(driven().reactions).toEqual(['var:rings', 'var:pulse']);
  });

  it('keeps a show preset that recalls a variable which goes: the project stays valid', () => {
    const { store, sourceId, variable } = setUp('rings', 'pulse');
    const held = {
      target: { kind: 'setting', owner: sourceId, key: 'var:rings' },
      value: 30,
    };
    const added = store.commit({
      label: 'preset.add',
      change: (project) => {
        project.showPresets.push({
          id: '00000000-0000-4000-8000-0000000000f1',
          name: 'Drop',
          destinations: [],
          surfaces: [],
          values: [held],
        } as never);
      },
    });
    expect(added.ok).toBe(true);
    expect(
      store.commit(setShaderVariables(sourceId, [variable('pulse')!])).ok,
    ).toBe(true);
    const gone = CODE.replaceAll('pulse', 'beat');
    expect(store.commit(applyShaderCode(sourceId, gone)).ok).toBe(true);
    expect(store.getState().project.showPresets[0]!.values).toEqual([held]);
  });

  it('leaves the other layers’ drivers alone', () => {
    const { store, sourceId, drive, driven, layerId, ids, layer } =
      setUp('rings');
    drive('rings');
    const opacity = { owner: layerId, key: 'opacity' };
    store.commit(
      addReaction(layerId, newReaction(ids() as never, opacity, null)),
    );
    store.commit(
      addPoint(store.getState().project.scenes[0]!.id, opacity, {
        id: ids() as never,
        beat: 0,
        value: 1,
      }),
    );
    expect(layer().reactions).toHaveLength(2);
    store.commit(setShaderVariables(sourceId, []));
    expect(driven()).toEqual({
      reactions: ['opacity'],
      lanes: ['opacity'],
      bindings: [],
    });
  });

  it('refuses code set without its variables looked at again', () => {
    const { store, sourceId } = setUp('rings');
    expect(
      store.commit(setShaderParameter(sourceId, 'code', 'void main() {}')).ok,
    ).toBe(false);
  });

  it('shows a draft as a valid project when the draft lacks a driven variable', () => {
    const { store, sourceId, drive } = setUp('rings', 'pulse');
    drive('rings');
    drive('pulse');
    const { project } = store.getState();
    const draft = CODE.replaceAll('rings', 'circles');
    const tried = trialProject(project, showShaderDraft(sourceId, draft));
    expect(tried).not.toBe(project);
    const shown = tried.scenes[0]!;
    const source = shown.layers.at(-1)!.source;
    expect(source.id).toBe(SHADER_PREVIEW_SOURCE_ID);
    expect(source.parameters).toMatchObject({
      code: draft,
      variables: [{ name: 'pulse' }],
    });
    expect(shown.timeline.lanes.map(({ target }) => target)).toEqual([
      { owner: SHADER_PREVIEW_SOURCE_ID, key: 'var:pulse' },
    ]);
    expect(project.scenes[0]!.timeline.lanes).toHaveLength(2);
  });

  it('loses its drivers when the layer takes another kind of source', () => {
    const { store, layerId, drive, driven, layer, ids } = setUp(
      'rings',
      'light',
    );
    drive('rings');
    expect(lostSourceKeys(layer().source, 'generated.gradient')).toEqual(
      new Set(['speed', 'var:rings']),
    );
    expect(lostSourceKeys(layer().source, 'media.video')).toEqual(
      new Set(['var:rings']),
    );
    expect(
      store.commit(
        changeSource(
          layerId,
          newGeneratedSource('generated.gradient', ids() as SourceId),
          [],
        ),
      ).ok,
    ).toBe(true);
    expect(driven()).toEqual({ reactions: [], lanes: [], bindings: [] });
  });
});
