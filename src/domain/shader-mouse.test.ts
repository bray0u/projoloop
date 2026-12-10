import { describe, expect, it } from 'vitest';
import { addReaction, newReaction } from './audio-edits';
import { addBinding } from './binding-edits';
import { KEYBOARD, layerTargets, newBinding } from './bindings';
import type { BindingId } from './definitions/controls';
import {
  defaultShaderParameters,
  SHADER_DEFINITION_ID,
  shaderParametersSchema,
  type ShaderVariable,
} from './definitions/shader';
import { losses } from './delete-losses';
import { addLayer } from './edits';
import { createNewProject } from './new-project';
import { lostSourceKeys, sourceSpecs, sourceSwitches } from './parameters';
import type { LayerId, SourceId } from './project';
import { createProjectStore } from './project-store';
import { settingValue } from './setting-values';
import { applyShaderCode, setShaderVariables } from './shader-edits';
import { followedVariables, readsMouse, usesMouse } from './shader-mouse';
import { shaderCandidates, tickedVariable } from './shader-variables';
import { changeSource } from './source-edits';
import { newGeneratedSource } from './sources';
import { sequentialIds } from './test-ids';
import { layerGroups } from './timeline';
import { addPoint } from './timeline-edits';

const MOUSE = `const float rings = 28.0;
void mainImage(out vec4 c, in vec2 p) { c = vec4(iMouse.xy * rings, 0.0, 1.0); }`;
const STILL = `const float rings = 28.0;
void mainImage(out vec4 c, in vec2 p) { c = vec4(rings); } // iMouse`;

const rings = (follows: 'none' | 'mouseX' | 'mouseY'): ShaderVariable[] =>
  shaderCandidates(MOUSE)
    .map(tickedVariable)
    .map((variable) => ({ ...variable, follows }) as ShaderVariable);

function setUp(code = MOUSE) {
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
  store.commit(applyShaderCode(sourceId, code));
  const layer = () => scene().layers.at(-1)!;
  const drive = () => {
    const x = { owner: sourceId, key: 'mouseX' };
    const down = { owner: sourceId, key: 'mouseDown' };
    const bind = (kind: string, key: string, code: string) =>
      store.commit(
        addBinding(
          newBinding({
            id: ids() as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code },
            spec: layerTargets(layer()).find(
              ({ target }) =>
                target.kind === kind && 'key' in target && target.key === key,
            )!,
          }),
        ),
      );
    const made = [
      store.commit(addReaction(layerId, newReaction(ids() as never, x, null))),
      store.commit(
        addPoint(scene().id, x, { id: ids() as never, beat: 0, value: 0.5 }),
      ),
      store.commit(
        addPoint(scene().id, down, {
          id: ids() as never,
          beat: 0,
          value: true,
        }),
      ),
      bind('setting', 'mouseX', 'KeyX'),
      bind('switch', 'mouseDown', 'KeyD'),
    ];
    expect(made.map((result) => result.ok)).toEqual(made.map(() => true));
  };
  const driven = () => ({
    reactions: layer().reactions.map(({ target }) => target.key),
    lanes: scene().timeline.lanes.map(({ target }) => target.key),
    bindings: store
      .getState()
      .project.bindings.map(({ target }) =>
        'key' in target ? target.key : target.kind,
      ),
  });
  return { store, sourceId, layerId, layer, scene, drive, driven };
}

const ALL = {
  reactions: ['mouseX'],
  lanes: ['mouseX', 'mouseDown'],
  bindings: ['mouseX', 'mouseDown'],
};
const NONE = { reactions: [], lanes: [], bindings: [] };

describe('code that reads a mouse', () => {
  it('is found in Common after main code that ends inside an open comment', () => {
    expect(
      readsMouse({
        ...defaultShaderParameters(),
        code: `${STILL}\n/* left open`,
        common: 'vec2 m() { return iMouse.xy; }',
      }),
    ).toBe(true);
  });

  it('is found in each form, in any box, never in a comment', () => {
    expect(readsMouse(MOUSE)).toBe(true);
    expect(readsMouse(STILL)).toBe(false);
    expect(readsMouse('uniform vec2 u_mouse;\nvoid main() {}')).toBe(true);
    expect(readsMouse('uniform highp vec2 mouse;\nvoid main() {}')).toBe(true);
    expect(readsMouse('void main() { float mouse = 1.0; }')).toBe(false);
    expect(readsMouse('void main() { float iMouseX = 1.0; }')).toBe(false);
    const boxes = {
      ...defaultShaderParameters(),
      code: STILL,
      common: 'vec2 m() { return iMouse.xy; }',
    };
    expect(readsMouse(boxes)).toBe(true);
    expect(readsMouse({ ...boxes, common: '' })).toBe(false);
    expect(
      readsMouse({
        ...boxes,
        common: '',
        buffers: [{ code: MOUSE, channels: boxes.channels }],
      }),
    ).toBe(true);
    for (let other = 0; other < 12; other += 1) {
      expect(readsMouse(`// ${String(other)}\n${MOUSE}`)).toBe(true);
    }
    expect(readsMouse(STILL)).toBe(false);
  });
});

describe('the mouse settings of a Custom shader', () => {
  it('are two numbers in percent and a switch, only while the code reads a mouse', () => {
    const { layer } = setUp();
    const { source } = layer();
    expect(sourceSpecs(source).map(({ key, scale }) => [key, scale])).toEqual([
      ['speed', 100],
      ['mouseX', 100],
      ['mouseY', 100],
    ]);
    expect(sourceSpecs(source)[1]).toMatchObject({
      range: { min: 0, max: 1 },
      boundary: 'clamp',
      label: 'shader.mouse.x',
    });
    expect(sourceSpecs(source)[2]!.label).toBe('shader.mouse.y');
    expect(sourceSwitches(source)).toEqual([
      { key: 'mouseDown', label: 'shader.mouse.down' },
    ]);
    const still = setUp(STILL).layer().source;
    expect(sourceSpecs(still).map(({ key }) => key)).toEqual(['speed']);
    expect(sourceSwitches(still)).toEqual([]);
    expect(sourceSwitches({ definitionId: 'generated.gradient' })).toEqual([]);
    expect(sourceSwitches({ definitionId: SHADER_DEFINITION_ID })).toEqual([]);
  });

  it('take binds and lanes: a switch target for Mouse down', () => {
    const { layer, sourceId } = setUp();
    expect(
      layerTargets(layer())
        .filter(({ target }) => 'owner' in target && target.owner === sourceId)
        .map(({ target, label }) => [target.kind, label]),
    ).toEqual([
      ['setting', 'media.speed'],
      ['setting', 'shader.mouse.x'],
      ['setting', 'shader.mouse.y'],
      ['switch', 'shader.mouse.down'],
    ]);
    const group = layerGroups(layer()).find(({ kind }) => kind === 'source')!;
    expect(group.targets.map(({ key, kind }) => [key, kind.type])).toEqual([
      ['speed', 'number'],
      ['mouseX', 'number'],
      ['mouseY', 'number'],
      ['mouseDown', 'switch'],
    ]);
    const still = setUp(STILL);
    expect(
      layerTargets(still.layer()).filter(
        ({ target }) => target.kind === 'switch',
      ),
    ).toEqual([]);
  });

  it('read zero and up as saved, and a file without them reads the same', () => {
    const { layer, sourceId } = setUp();
    expect(
      ['mouseX', 'mouseY', 'mouseDown', 'speed'].map((key) =>
        settingValue(layer(), sourceId, key),
      ),
    ).toEqual([0, 0, false, 1]);
    const { mouseX, mouseY, mouseDown, ...older } = defaultShaderParameters();
    expect([mouseX, mouseY, mouseDown]).toEqual([0, 0, false]);
    expect(shaderParametersSchema.parse(older)).toEqual(
      defaultShaderParameters(),
    );
    const bad = (changes: object) =>
      shaderParametersSchema.safeParse({
        ...defaultShaderParameters(),
        ...changes,
      }).success;
    expect(bad({ mouseX: 1.01 })).toBe(false);
    expect(bad({ mouseY: -0.01 })).toBe(false);
    expect(bad({ mouseX: 1, mouseY: 0, mouseDown: true })).toBe(true);
  });
});

describe('a variable that follows the mouse', () => {
  it('sits between its Min and Max where the mouse is, a whole one on a whole step', () => {
    const at = (variables: ShaderVariable[], mouseX: number, mouseY: number) =>
      followedVariables({ variables, mouseX, mouseY }).map(
        ({ value }) => value,
      );
    expect(at(rings('mouseX'), 0.25, 1)).toEqual([14]);
    expect(at(rings('mouseY'), 0.25, 1)).toEqual([56]);
    expect(at(rings('none'), 0.25, 1)).toEqual([28]);
    const whole = rings('mouseX').map(
      (variable) => ({ ...variable, whole: true, max: 3 }) as ShaderVariable,
    );
    expect(at(whole, 0.5, 0)).toEqual([2]);
    const raised = rings('mouseX').map(
      (variable) => ({ ...variable, min: 10, max: 20 }) as ShaderVariable,
    );
    expect(at(raised, 0.5, 0)).toEqual([15]);
    expect(
      at(
        [
          {
            kind: 'color',
            name: 'tint',
            value: [1, 0, 0, 1],
            written: [1, 0, 0, 1],
          },
        ],
        1,
        1,
      ),
    ).toEqual([[1, 0, 0, 1]]);
  });

  it('starts at none, and a file without the field reads none', () => {
    expect(rings('none')[0]).toMatchObject({ follows: 'none' });
    const [variable] = shaderCandidates(MOUSE).map(tickedVariable);
    const { follows, ...older } = variable as ShaderVariable & {
      follows: string;
    };
    expect(follows).toBe('none');
    const read = shaderParametersSchema.parse({
      ...defaultShaderParameters(),
      code: MOUSE,
      variables: [older],
    });
    expect(read.variables[0]).toMatchObject({ follows: 'none' });
  });

  it('keeps the mouse settings there though the code reads no mouse', () => {
    const { store, sourceId, layer } = setUp(STILL);
    expect(usesMouse(layer().source.parameters as never)).toBe(false);
    store.commit(setShaderVariables(sourceId, rings('mouseY')));
    expect(usesMouse(layer().source.parameters as never)).toBe(true);
    expect(sourceSpecs(layer().source).map(({ key }) => key)).toEqual([
      'speed',
      'mouseX',
      'mouseY',
      'var:rings',
    ]);
  });
});

describe('a mouse that stops being used', () => {
  it('takes what drove it along when new code reads no mouse, as one Undo step', () => {
    const { store, sourceId, drive, driven } = setUp();
    drive();
    expect(driven()).toEqual(ALL);
    const lost = losses(store.getState().project, {
      kind: 'variables',
      source: sourceId,
      names: [],
      mouse: true,
    });
    expect(lost.bindings).toHaveLength(2);
    expect(store.commit(applyShaderCode(sourceId, STILL)).ok).toBe(true);
    expect(driven()).toEqual(NONE);
    store.undo();
    expect(driven()).toEqual(ALL);
  });

  it('keeps it all when the new code still reads a mouse', () => {
    const { store, sourceId, drive, driven } = setUp();
    drive();
    expect(
      store.commit(applyShaderCode(sourceId, `${MOUSE}\n// more`)).ok,
    ).toBe(true);
    expect(driven()).toEqual(ALL);
  });

  it('takes it along when the last variable that follows is unticked or set free', () => {
    for (const next of [[], rings('none')]) {
      const { store, sourceId, drive, driven } = setUp(STILL);
      store.commit(setShaderVariables(sourceId, rings('mouseX')));
      drive();
      expect(driven()).toEqual(ALL);
      expect(store.commit(setShaderVariables(sourceId, next)).ok).toBe(true);
      expect(driven()).toEqual(NONE);
    }
  });

  it('keeps it when a variable is unticked and the code reads a mouse', () => {
    const { store, sourceId, drive, driven } = setUp();
    store.commit(setShaderVariables(sourceId, rings('mouseX')));
    drive();
    store.commit(setShaderVariables(sourceId, []));
    expect(driven()).toEqual(ALL);
  });

  it('loses its drivers when the layer takes another kind of source', () => {
    const { store, layer, layerId, drive, driven } = setUp();
    drive();
    expect([...lostSourceKeys(layer().source, 'generated.gradient')]).toEqual([
      'speed',
      'mouseX',
      'mouseY',
      'mouseDown',
    ]);
    const ids = sequentialIds();
    for (let used = 0; used < 50; used += 1) ids();
    expect(
      store.commit(
        changeSource(
          layerId,
          newGeneratedSource('generated.gradient', ids() as SourceId),
          [],
        ),
      ).ok,
    ).toBe(true);
    expect(driven()).toEqual(NONE);
  });
});
