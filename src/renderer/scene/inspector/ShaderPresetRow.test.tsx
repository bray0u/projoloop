import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from 'zustand';
import { addReaction, newReaction } from '../../../domain/audio-edits';
import { addLayer } from '../../../domain/edits';
import { createNewProject } from '../../../domain/new-project';
import type { LayerId, Source, SourceId } from '../../../domain/project';
import { createProjectStore } from '../../../domain/project-store';
import {
  applyShaderCode,
  setShaderVariables,
} from '../../../domain/shader-edits';
import {
  shaderPresetBody,
  type ShaderPreset,
} from '../../../domain/shader-presets';
import {
  shaderCandidates,
  tickedVariable,
} from '../../../domain/shader-variables';
import { newGeneratedSource } from '../../../domain/sources';
import { sequentialIds } from '../../../domain/test-ids';
import { trialProject } from '../../../domain/trial';
import type { Trial } from '../../app/session-store';
import {
  createPresetsServices,
  PresetsProvider,
} from '../../presets/presets-store';
import { TrialPreviewProvider, type TrialPreviewRoom } from '../trial-preview';
import { shaderDrafts } from './ShaderSettings';
import { SourceSettings } from './SourceSettings';

const sourceId = '00000000-0000-4000-8000-000000000700' as SourceId;
const layerId = '00000000-0000-4000-8000-000000000800' as LayerId;

const RINGS = `const float rings = 28.0;
void mainImage(out vec4 c, in vec2 p) { c = vec4(rings, 0.0, 0.0, 1.0); }`;
const GRID =
  'void mainImage(out vec4 c, in vec2 p) { c = vec4(0.0, 1.0, 0.0, 1.0); }';

beforeEach(() => {
  shaderDrafts.setState({}, true);
});

function tab({
  room: inRoom = true,
  taken,
  stillless = false,
}: {
  room?: boolean;
  taken?: Promise<Blob | undefined>;
  stillless?: boolean;
} = {}) {
  const project = createNewProject(sequentialIds());
  const store = createProjectStore(project);
  store.commit(
    addLayer(
      project.scenes[0]!.id,
      layerId,
      newGeneratedSource('generated.shader', sourceId),
    ),
  );
  store.commit(applyShaderCode(sourceId, RINGS));
  const services = createPresetsServices();
  const grid: ShaderPreset = {
    name: 'Neon grid',
    shader: {
      ...shaderPresetBody(saved()),
      code: GRID,
      variables: [],
      speed: 2,
    },
  };
  services.shaders.save(grid, undefined);
  const trials: (Trial | undefined)[] = [];
  const still = new Blob([new Uint8Array([1])], { type: 'image/webp' });
  const shaderStill = vi.fn(
    () => taken ?? Promise.resolve<Blob | undefined>(still),
  );
  const room: TrialPreviewRoom = {
    client: stillless ? { attach: vi.fn() } : { attach: vi.fn(), shaderStill },
    session: { setTrial: (trial) => trials.push(trial) },
    extent: { width: 16, height: 9 },
  };
  function saved() {
    const held = store.getState().project.scenes[0]!.layers.at(-1)!.source;
    if (held.definitionId !== 'generated.shader') throw new Error('No shader.');
    return held.parameters;
  }
  function Tab() {
    const shown: Source = useStore(
      store,
      (state) => state.project.scenes[0]!.layers.at(-1)!.source,
    );
    return <SourceSettings source={shown} store={store} />;
  }
  render(
    <PresetsProvider value={services}>
      {inRoom ? (
        <TrialPreviewProvider value={room}>
          <Tab />
        </TrialPreviewProvider>
      ) : (
        <Tab />
      )}
    </PresetsProvider>,
  );
  const tried = () => {
    const edit = trials.at(-1)?.edit;
    const layer =
      edit &&
      trialProject(store.getState().project, edit).scenes[0]!.layers.at(-1);
    return layer?.source.definitionId === 'generated.shader'
      ? layer.source.parameters.code
      : undefined;
  };
  return { store, services, saved, tried, shaderStill, still, grid };
}

const presetBox = () => screen.getByRole('combobox', { name: 'Preset' });
const button = (name: string) => screen.getByRole('button', { name });

function choose(name: string): void {
  fireEvent.click(presetBox());
  fireEvent.click(
    within(screen.getByRole('listbox')).getByRole('option', { name }),
  );
}

describe('a Custom shader’s Preset row', () => {
  it('lists the user’s presets, shows the chosen one in the preview only, and applies it as one step', () => {
    const { store, saved, tried } = tab();
    fireEvent.click(presetBox());
    const lines = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(lines.map((line) => line.textContent)).toEqual([
      'Choose a look',
      'Neon grid',
    ]);
    fireEvent.click(lines[1]!);
    expect(tried()).toBe(GRID);
    expect(saved().code).toBe(RINGS);
    fireEvent.click(button('Apply'));
    expect(saved()).toMatchObject({ code: GRID, speed: 2 });
    store.undo();
    expect(saved().code).toBe(RINGS);
  });

  it('takes a second click to apply when a driven variable would go, and says what goes', () => {
    const { store, saved } = tab();
    store.commit(
      setShaderVariables(sourceId, shaderCandidates(RINGS).map(tickedVariable)),
    );
    store.commit(
      addReaction(
        layerId,
        newReaction(
          '00000000-0000-4000-8000-000000000900' as never,
          { owner: sourceId, key: 'var:rings' },
          null,
        ),
      ),
    );
    choose('Neon grid');
    expect(
      screen.getByText(/No longer in the code: rings\./),
    ).toBeInTheDocument();
    fireEvent.click(button('Apply'));
    expect(saved().code).toBe(RINGS);
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }));
    expect(saved().code).toBe(GRID);
  });

  it('says what goes as soon as a variable becomes driven, with the preset chosen', () => {
    const { store } = tab();
    store.commit(
      setShaderVariables(sourceId, shaderCandidates(RINGS).map(tickedVariable)),
    );
    choose('Neon grid');
    expect(screen.queryByText(/No longer in the code/)).toBeNull();
    act(() => {
      store.commit(
        addReaction(
          layerId,
          newReaction(
            '00000000-0000-4000-8000-000000000900' as never,
            { owner: sourceId, key: 'var:rings' },
            null,
          ),
        ),
      );
    });
    expect(
      screen.getByText(/No longer in the code: rings\./),
    ).toBeInTheDocument();
  });

  it('saves the layer as applied, with a still of its own picture', async () => {
    const { services, shaderStill, still } = tab();
    fireEvent.click(button('Save as preset'));
    const name = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Name',
    });
    expect(name.value).toBe('Shader 1');
    const save = vi.spyOn(services.shaders, 'save');
    fireEvent.click(button('Save'));
    expect(shaderStill).toHaveBeenCalledWith(sourceId, 480);
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalled();
    });
    const [preset, picture] = save.mock.calls[0]!;
    expect(preset.name).toBe('Shader 1');
    expect(preset.shader.code).toBe(RINGS);
    expect(picture).toBe(still);
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });
  });

  it('is off while code not applied yet is open', () => {
    tab();
    fireEvent.change(screen.getByRole('textbox', { name: 'Code' }), {
      target: { value: GRID },
    });
    expect(presetBox()).toBeDisabled();
    expect(button('Save as preset')).toHaveAttribute('aria-disabled', 'true');
  });

  it('renames and deletes a preset', () => {
    const { services } = tab();
    const names = () => services.shaders.all.getState().map(({ name }) => name);
    choose('Neon grid');
    fireEvent.click(button('Rename Neon grid'));
    const name = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Grid' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(names()).toEqual(['Grid']);
    choose('Grid');
    fireEvent.click(button('Delete Grid'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm/ }));
    expect(names()).toEqual([]);
  });

  it('saves without a still outside the Scene view, or when none comes', async () => {
    const { services } = tab({ room: false });
    const save = vi.spyOn(services.shaders, 'save');
    fireEvent.click(button('Save as preset'));
    fireEvent.click(button('Save'));
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Shader 1' }),
      undefined,
    );
    cleanup();
    const bare = tab({ stillless: true });
    const bareSave = vi.spyOn(bare.services.shaders, 'save');
    fireEvent.click(button('Save as preset'));
    fireEvent.click(button('Save'));
    expect(bareSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Shader 1' }),
      undefined,
    );
    cleanup();
    const failing = tab({ taken: Promise.reject(new Error('lost')) });
    const saved = vi.spyOn(failing.services.shaders, 'save');
    fireEvent.click(button('Save as preset'));
    fireEvent.click(button('Save'));
    await vi.waitFor(() => {
      expect(saved).toHaveBeenLastCalledWith(
        expect.objectContaining({ name: 'Shader 1' }),
        undefined,
      );
    });
  });
});
