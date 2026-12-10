import { describe, expect, it } from 'vitest';
import { createNewProject } from './new-project';
import { mouseLayer, mouseLayers } from './mouse-layers';
import type { Layer, LayerId, Scene } from './project';
import { newGeneratedSource } from './sources';
import { sequentialIds } from './test-ids';

const READS = 'void mainImage(out vec4 c, in vec2 p) { c = iMouse; }';
const PLAIN = 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }';

function scene(...layers: [name: string, code: string | undefined][]): Scene {
  const base = createNewProject(sequentialIds()).scenes[0]!;
  const first = base.layers[0]!;
  return {
    ...base,
    layers: layers.map(([name, code], index): Layer => {
      const id = `${first.id.slice(0, -1)}${String(index)}` as LayerId;
      if (code === undefined) return { ...first, id, name };
      const source = newGeneratedSource('generated.shader', first.source.id);
      if (source.definitionId !== 'generated.shader') throw new Error('Kind.');
      return {
        ...first,
        id,
        name,
        source: { ...source, parameters: { ...source.parameters, code } },
      };
    }),
  };
}

const names = (layers: readonly Layer[]) => layers.map(({ name }) => name);

describe('the layers a mouse can move', () => {
  it('lists the shown Custom shaders that use the mouse, the top one first', () => {
    const made = scene(
      ['Bottom', READS],
      ['Color', undefined],
      ['Plain', PLAIN],
      ['Top', READS],
    );
    expect(names(mouseLayers(made))).toEqual(['Top', 'Bottom']);
    const hidden = {
      ...made,
      layers: made.layers.map((layer) =>
        layer.name === 'Top' ? { ...layer, visible: false } : layer,
      ),
    };
    expect(names(mouseLayers(hidden))).toEqual(['Bottom']);
  });

  it('picks the selected layer when the mouse can move it, else the top one', () => {
    const made = scene(['Bottom', READS], ['Plain', PLAIN], ['Top', READS]);
    const [bottom, plain] = made.layers;
    expect(mouseLayer(made, bottom!.id)?.name).toBe('Bottom');
    expect(mouseLayer(made, plain!.id)?.name).toBe('Top');
    expect(mouseLayer(made, undefined)?.name).toBe('Top');
    expect(mouseLayer(scene(['Plain', PLAIN]), undefined)).toBeUndefined();
  });
});
