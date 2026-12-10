import { describe, expect, it } from 'vitest';
import { addLayer } from '../../domain/edits';
import { addEffect } from '../../domain/effect-edits';
import { createNewProject } from '../../domain/new-project';
import type { EffectId, LayerId } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { partName } from './AddSetting';

const EFFECT = '00000000-0000-4000-8000-0000000000e1' as EffectId;
const SECOND = '00000000-0000-4000-8000-0000000000b2' as LayerId;

function scene() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const first = store.getState().project.scenes[0]!;
  const layer = first.layers[0]!;
  store.commit(addEffect(layer.id, 'color.adjustment', EFFECT));
  store.commit(
    addLayer(first.id, SECOND, {
      ...layer.source,
      id: '00000000-0000-4000-8000-0000000000b3' as never,
    }),
  );
  return store.getState().project.scenes[0]!;
}

describe('the name of the part the settings are listed for', () => {
  it('is the scene’s with nothing selected', () => {
    expect(partName(scene(), undefined)).toBe('Scene 1');
  });

  it('is the selected layer’s, whatever the layers before it hold', () => {
    const shown = scene();
    expect(shown.layers.map((layer) => layer.name)).toEqual([
      'Layer 1',
      'Layer 2',
    ]);
    expect(partName(shown, { kind: 'layer', id: SECOND })).toBe('Layer 2');
    expect(partName(shown, { kind: 'layer', id: shown.layers[0]!.id })).toBe(
      'Layer 1',
    );
  });

  it('is the selected effect’s', () => {
    const shown = scene();
    expect(
      partName(shown, {
        kind: 'effect',
        id: EFFECT,
        layerId: shown.layers[0]!.id,
      }),
    ).toBe('Color adjustment');
  });

  it('falls back to the scene’s for a part that is gone', () => {
    expect(partName(scene(), { kind: 'layer', id: 'gone' as LayerId })).toBe(
      'Scene 1',
    );
  });
});
