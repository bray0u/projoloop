import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addBinding } from '../../domain/binding-edits';
import { allTargets, newBinding } from '../../domain/bindings';
import { KEYBOARD, type BindingId } from '../../domain/definitions/controls';
import { addReaction, newReaction } from '../../domain/audio-edits';
import { createNewProject } from '../../domain/new-project';
import type { ReactionId } from '../../domain/definitions/audio';
import type { SourceId } from '../../domain/project';
import {
  createProjectStore,
  historyMenuState,
} from '../../domain/project-store';
import { applyShaderCode, setShaderVariables } from '../../domain/shader-edits';
import { shaderPresetBody } from '../../domain/shader-presets';
import {
  shaderCandidates,
  tickedVariable,
} from '../../domain/shader-variables';
import { changeSource } from '../../domain/source-edits';
import { newGeneratedSource } from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import { createPresetsServices } from '../presets/presets-store';
import { renderScene } from '../test-kit';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

function pick(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Change source…' }));
  const picker = screen.getByRole('dialog', { name: 'Change source' });
  expect(picker).toHaveTextContent('Choose the new visual source for Layer 1.');
  fireEvent.click(within(picker).getByRole('button', { name }));
}

function pickSaved(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Change source…' }));
  const picker = screen.getByRole('dialog', { name: 'Change source' });
  fireEvent.click(within(picker).getByRole('button', { name: '1 saved' }));
  fireEvent.click(within(picker).getByRole('button', { name }));
}

const answer = (name: string) => {
  fireEvent.click(
    within(
      screen.getByRole('dialog', { name: 'Change the source?' }),
    ).getByRole('button', { name }),
  );
};

const RINGS = `const float rings = 28.0;
void mainImage(out vec4 c, in vec2 p) { c = vec4(rings, 0.0, 0.0, 1.0); }`;
const GRID =
  'void mainImage(out vec4 c, in vec2 p) { c = vec4(0.0, 1.0, 0.0, 1.0); }';

function shaderLayer({ driven }: { driven: boolean }) {
  const setup = createProjectStore(createNewProject(sequentialIds()));
  const first = () => setup.getState().project.scenes[0]!.layers[0]!;
  setup.commit(
    changeSource(
      first().id,
      newGeneratedSource(
        'generated.shader',
        '00000000-0000-4000-8000-000000000700' as SourceId,
      ),
      [],
    ),
  );
  const sourceId = first().source.id;
  setup.commit(applyShaderCode(sourceId, RINGS));
  setup.commit(
    setShaderVariables(sourceId, shaderCandidates(RINGS).map(tickedVariable)),
  );
  if (driven)
    setup.commit(
      addReaction(
        first().id,
        newReaction(
          '00000000-0000-4000-8000-000000000900' as ReactionId,
          { owner: sourceId, key: 'var:rings' },
          null,
        ),
      ),
    );
  const held = first().source;
  if (held.definitionId !== 'generated.shader') throw new Error('No shader.');
  const presets = createPresetsServices();
  presets.shaders.save(
    {
      name: 'Neon grid',
      shader: {
        ...shaderPresetBody(held.parameters),
        code: GRID,
        variables: [],
      },
    },
    undefined,
  );
  const { layer } = renderScene({
    project: setup.getState().project,
    select: 'source',
    presets,
  });
  const code = () => {
    const { source } = layer();
    return source.definitionId === 'generated.shader'
      ? source.parameters.code
      : undefined;
  };
  return { layer, code };
}

describe('Change source on the Source tab', () => {
  it('opens the picker for the layer and changes its source at once', () => {
    const { store, layer } = renderScene({ select: 'source' });
    const before = layer().source.id;
    pick('Solid color');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(layer().source.definitionId).toBe('generated.solid-color');
    expect(layer().source.id).toBe(before);
    expect(historyMenuState(store.getState()).undo).toBe('source.change');
    expect(screen.queryByRole('combobox', { name: 'Type' })).toBeNull();
  });

  it('asks first when a binding goes, and keeps the source on Cancel', () => {
    const { store, layer } = renderScene({ select: 'source', controls: true });
    const angle = allTargets(store.getState().project).find(
      ({ target }) =>
        target.kind === 'setting' &&
        target.owner === layer().source.id &&
        target.key === 'angle',
    )!;
    act(() => {
      store.commit(
        addBinding(
          newBinding({
            id: '00000000-0000-4000-8000-000000000091' as BindingId,
            controller: KEYBOARD,
            control: { type: 'key', code: 'KeyZ' },
            spec: angle,
          }),
        ),
      );
    });
    pick('Solid color');
    expect(
      screen.getByRole('dialog', { name: 'Change the source?' }),
    ).toHaveTextContent('Also removes 1 binding:');
    answer('Cancel');
    expect(layer().source.definitionId).toBe('generated.gradient');
    expect(store.getState().project.bindings).toHaveLength(1);
    pick('Solid color');
    answer('Change source');
    expect(layer().source.definitionId).toBe('generated.solid-color');
    expect(store.getState().project.bindings).toEqual([]);
  });

  it('asks first when a saved shader drops a driven variable, as the Preset row does', () => {
    const { layer, code } = shaderLayer({ driven: true });
    pickSaved('Neon grid');
    const question = screen.getByRole('dialog', { name: 'Change the source?' });
    expect(question).toHaveTextContent('No longer in the code: rings.');
    expect(question).toHaveTextContent('Also removes 1 reaction.');
    answer('Cancel');
    expect(code()).toBe(RINGS);
    expect(layer().reactions).toHaveLength(1);
    pickSaved('Neon grid');
    answer('Change source');
    expect(code()).toBe(GRID);
    expect(layer().reactions).toHaveLength(0);
  });

  it('changes to a saved shader at once when no driven variable goes', () => {
    const { code } = shaderLayer({ driven: false });
    pickSaved('Neon grid');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(code()).toBe(GRID);
  });

  it('closes on Escape and changes nothing', () => {
    const { store } = renderScene({ select: 'source' });
    fireEvent.click(screen.getByRole('button', { name: 'Change source…' }));
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Change source' }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.getState().revision).toBe(0);
  });
});
