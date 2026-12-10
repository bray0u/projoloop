import { describe, expect, it } from 'vitest';
import { addReaction, newReaction } from './audio-edits';
import { addBinding } from './binding-edits';
import { KEYBOARD, layerTargets, newBinding } from './bindings';
import type { BindingId } from './definitions/controls';
import {
  SHADER_CODE_MAX,
  SHADER_DEFINITION_ID,
  type ShaderParameters,
  type ShaderVariable,
} from './definitions/shader';
import { addLayer, setShaderParameter } from './edits';
import { createNewProject } from './new-project';
import { parseProject, type LayerId, type SourceId } from './project';
import { createProjectStore } from './project-store';
import { applyShaderCode, setShaderVariables } from './shader-edits';
import {
  applyShaderPreset,
  parseShaderPreset,
  presetLoss,
  shaderPresetBody,
  shaderPresetFile,
  shaderPresetLine,
  type ShaderPresetBody,
} from './shader-presets';
import { shaderCandidates, tickedVariable } from './shader-variables';
import { newGeneratedSource } from './sources';
import { sequentialIds } from './test-ids';
import { addPoint } from './timeline-edits';

const CODE = `const float rings = 28.0;
const float pulse = 3.0;
const vec3 light = vec3(0.96, 0.77, 0.33);
void mainImage(out vec4 c, in vec2 p) { c = vec4(light * rings * pulse, 1.0); }`;

const OTHER = `const vec3 rings = vec3(0.2, 0.4, 0.6);
const float pulse = 2.0;
void mainImage(out vec4 c, in vec2 p) { c = vec4(rings * pulse + iMouse.x, 1.0); }`;

const ticked = (code: string, ...names: string[]): ShaderVariable[] =>
  shaderCandidates(code)
    .filter((candidate) => names.includes(candidate.name))
    .map(tickedVariable);

const body = (
  code: string,
  names: string[],
  rest: Partial<ShaderPresetBody> = {},
): ShaderPresetBody => ({
  code,
  common: '',
  buffers: [],
  channels: shaderPresetBody(newShaderParameters()).channels,
  speed: 1,
  detail: 'full',
  restartWhenShown: false,
  variables: ticked(code, ...names),
  ...rest,
});

function newShaderParameters(): ShaderParameters {
  const source = newGeneratedSource(SHADER_DEFINITION_ID, 'x' as SourceId);
  if (source.definitionId !== SHADER_DEFINITION_ID) throw new Error('Kind.');
  return source.parameters;
}

const file = (shader: unknown, name = 'Neon grid') => ({
  source: SHADER_DEFINITION_ID,
  version: 1,
  name,
  shader,
});

describe('a Custom shader preset file', () => {
  it('reads back what was saved', () => {
    const saved = { name: 'Neon grid', shader: body(CODE, ['rings']) };
    expect(parseShaderPreset(shaderPresetFile(saved))).toEqual(saved);
  });

  it('keeps the shader, not the mouse a layer had', () => {
    const shader = {
      ...newShaderParameters(),
      mouseX: 0.4,
      mouseDown: true,
      speed: 2,
    };
    expect(Object.keys(shaderPresetBody(shader))).not.toContain('mouseX');
    expect(
      parseShaderPreset(file({ ...shader, mouseX: 0.4 }))?.shader,
    ).not.toHaveProperty('mouseX');
    expect(parseShaderPreset(file(shader))?.shader.speed).toBe(2);
  });

  it('is no preset for another source, a bad name, too much code or a variable its code lacks', () => {
    const good = body(CODE, ['rings']);
    expect(
      parseShaderPreset({ ...file(good), source: 'generated.text' }),
    ).toBeUndefined();
    expect(parseShaderPreset(file(good, '  '))).toBeUndefined();
    expect(
      parseShaderPreset(
        file({ ...good, common: 'x'.repeat(SHADER_CODE_MAX), code: CODE }),
      ),
    ).toBeUndefined();
    expect(
      parseShaderPreset(file({ ...good, variables: ticked(OTHER, 'rings') })),
    ).toBeUndefined();
    expect(parseShaderPreset('not a preset')).toBeUndefined();
  });

  it('says its form and how many variables it sets', () => {
    expect(shaderPresetLine(body(CODE, ['rings', 'light']))).toBe(
      'Shadertoy style · 2 variables',
    );
    expect(shaderPresetLine(body(CODE, ['rings']))).toBe(
      'Shadertoy style · 1 variable',
    );
    expect(
      shaderPresetLine(body('void main() { gl_FragColor = vec4(1.0); }', [])),
    ).toBe('Plain GLSL');
  });
});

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
  let bound = 0;
  const drive = (key: string, value: number) => {
    const target = { owner: sourceId, key };
    const made = [
      store.commit(
        addReaction(layerId, newReaction(ids() as never, target, null)),
      ),
      store.commit(
        addPoint(scene().id, target, { id: ids() as never, beat: 0, value }),
      ),
      store.commit(
        addBinding(
          newBinding({
            id: ids() as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: `Key${'ABCDEFGH'[bound++] ?? 'Z'}` },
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
      reactions: layer()
        .reactions.map(({ target }) => target.key)
        .sort(),
      lanes: scene()
        .timeline.lanes.map(({ target }) => target.key)
        .sort(),
      bindings: project.bindings
        .map(({ target }) => ('key' in target ? target.key : target.kind))
        .sort(),
    };
  };
  return { store, sourceId, parameters, drive, driven };
}

describe('applying a Custom shader preset', () => {
  it('sets the code, its boxes, its variables and its settings in one step', () => {
    const { store, sourceId, parameters } = setUp('rings');
    const before = store.getState().project;
    const preset = body(OTHER, ['pulse'], {
      speed: 2,
      detail: 'half',
      restartWhenShown: true,
    });
    expect(store.commit(applyShaderPreset(sourceId, preset)).ok).toBe(true);
    expect(shaderPresetBody(parameters())).toEqual(preset);
    store.undo();
    expect(store.getState().project).toEqual(before);
  });

  it('leaves the preset it was given free to change, the project as applied', () => {
    const { store, sourceId, parameters } = setUp('rings');
    const preset = body(OTHER, ['pulse'], {
      buffers: [{ code: OTHER, channels: body(OTHER, []).channels }],
    });
    store.commit(applyShaderPreset(sourceId, preset));
    const applied = shaderPresetBody(parameters());
    preset.variables[0]!.name = 'changed';
    preset.buffers[0]!.channels[0].from = 'noise-2d';
    preset.channels[0].wrap = 'repeat';
    expect(shaderPresetBody(parameters())).toEqual(applied);
    expect(applied.channels[0].wrap).not.toBe('repeat');
  });

  it('keeps the layer’s mouse where it is', () => {
    const { store, sourceId, parameters } = setUp();
    store.commit(setShaderParameter(sourceId, 'mouseX', 0.3));
    store.commit(applyShaderPreset(sourceId, body(OTHER, [])));
    expect(parameters().mouseX).toBe(0.3);
  });

  it('takes away what drove a variable it does not tick, or ticks as another kind, and keeps the rest', () => {
    const { store, sourceId, drive, driven } = setUp('rings', 'pulse');
    drive('var:rings', 28);
    drive('var:pulse', 3);
    const preset = body(OTHER, ['rings', 'pulse']);
    expect(presetLoss(store.getState().project, sourceId, preset)).toEqual({
      names: ['rings'],
      mouse: false,
    });
    expect(store.commit(applyShaderPreset(sourceId, preset)).ok).toBe(true);
    expect(driven()).toEqual({
      reactions: ['var:pulse'],
      lanes: ['var:pulse'],
      bindings: ['var:pulse'],
    });
    expect(parseProject(store.getState().project).ok).toBe(true);
  });

  it('widens a kept variable’s Min and Max to hold its lane, in a valid project', () => {
    const { store, sourceId, drive, parameters } = setUp('pulse');
    drive('var:pulse', 5.5);
    const preset = body(OTHER, ['pulse']);
    expect(store.commit(applyShaderPreset(sourceId, preset)).ok).toBe(true);
    expect(parameters().variables[0]).toMatchObject({ min: 0, max: 5.5 });
    expect(parseProject(store.getState().project).ok).toBe(true);
  });

  it('widens a variable to its own lane only', () => {
    const { store, sourceId, drive } = setUp('pulse');
    drive('var:pulse', 5.5);
    const scene = store.getState().project.scenes[0]!;
    const other = '00000000-0000-4000-8000-0000000009a1' as SourceId;
    store.commit(
      addLayer(
        scene.id,
        '00000000-0000-4000-8000-0000000009a2' as LayerId,
        newGeneratedSource(SHADER_DEFINITION_ID, other),
      ),
    );
    store.commit(applyShaderCode(other, CODE));
    store.commit(setShaderVariables(other, ticked(CODE, 'pulse')));
    const target = { owner: other, key: 'var:pulse' };
    expect(
      store.commit(
        addPoint(scene.id, target, {
          id: '00000000-0000-4000-8000-0000000009a3' as never,
          beat: 0,
          value: 5.9,
        }),
      ).ok,
    ).toBe(true);
    const preset = body(OTHER, ['pulse']);
    expect(store.commit(applyShaderPreset(sourceId, preset)).ok).toBe(true);
    const own = store
      .getState()
      .project.scenes[0]!.layers.find((layer) => layer.source.id === sourceId)!;
    expect(own.source.parameters).toMatchObject({
      variables: [expect.objectContaining({ min: 0, max: 5.5 })],
    });
  });

  it('takes away what drove the mouse when the preset does not use it', () => {
    const { store, sourceId, drive, driven } = setUp();
    store.commit(applyShaderCode(sourceId, OTHER));
    drive('mouseX', 0.5);
    const preset = body(CODE, []);
    expect(presetLoss(store.getState().project, sourceId, preset)).toEqual({
      names: [],
      mouse: true,
    });
    store.commit(applyShaderPreset(sourceId, preset));
    expect(driven()).toEqual({ reactions: [], lanes: [], bindings: [] });
    expect(parseProject(store.getState().project).ok).toBe(true);
  });

  it('loses nothing on a layer that is not a Custom shader', () => {
    const { store } = setUp();
    expect(
      presetLoss(
        store.getState().project,
        'nothing' as SourceId,
        body(CODE, []),
      ),
    ).toEqual({ names: [], mouse: false });
  });
});
