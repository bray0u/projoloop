import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultShaderParameters } from '../../../domain/definitions/shader';
import type { Edit } from '../../../domain/edits';
import {
  shaderPresetBody,
  shaderPresetLine,
  type ShaderPreset,
} from '../../../domain/shader-presets';
import { createSessionStore } from '../../app/session-store';
import {
  createPresetsServices,
  PresetsProvider,
} from '../../presets/presets-store';
import { quietMediaApi } from '../../test-kit';
import { TrialPreviewProvider } from '../trial-preview';
import { SourcePicker, type SourceChoice } from './SourcePicker';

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

const grid: ShaderPreset = {
  name: 'Neon grid',
  shader: { ...shaderPresetBody(defaultShaderParameters()), speed: 2 },
};

function setup(saved: readonly ShaderPreset[], shadersFull = false) {
  const services = createPresetsServices();
  for (const preset of saved)
    services.shaders.save(
      preset,
      new Blob([new Uint8Array([1])], { type: 'image/webp' }),
    );
  const session = createSessionStore();
  const chosen: SourceChoice[] = [];
  const tried: SourceChoice[] = [];
  const edit = { label: 'tried' } as unknown as Edit;
  render(
    <PresetsProvider value={services}>
      <TrialPreviewProvider
        value={{
          client: {
            attach: vi.fn(() => ({ resize: vi.fn(), release: vi.fn() })),
          },
          session,
          extent: { width: 1920, height: 1080 },
        }}
      >
        <SourcePicker
          media={quietMediaApi()}
          shadersFull={shadersFull}
          trialOf={(choice) => {
            tried.push(choice);
            return edit;
          }}
          onChoose={(choice) => chosen.push(choice)}
          onCancel={vi.fn()}
        />
      </TrialPreviewProvider>
    </PresetsProvider>,
  );
  const trial = () => session.getState().trial;
  return { chosen, tried, trial, edit };
}

const shown = () =>
  [...document.querySelectorAll('.card-name')].map((name) => name.textContent);
const families = () =>
  within(screen.getByRole('navigation', { name: 'Kinds of visual source' }))
    .getAllByRole('button')
    .map((button) => button.textContent);
const card = (name: string) => screen.getByRole('button', { name });
const pane = () => screen.queryByRole('region', { name: 'Preview' });

describe('saved shaders in + Layer', () => {
  it('keeps them in their own category, opened by the link under Custom shader', () => {
    setup([grid]);
    expect(shown()).not.toContain('Neon grid');
    expect(families()).toEqual([
      'All9',
      'Media3',
      'Capture2',
      'Generated4',
      'Saved shaders1',
    ]);
    const link = screen.getByRole('button', { name: '1 saved' });
    expect(link.closest('.card-cell')).toContainElement(card('Custom shader'));
    fireEvent.click(link);
    expect(shown()).toEqual(['Neon grid']);
    expect(card('Neon grid')).toHaveAccessibleDescription(
      shaderPresetLine(grid.shader),
    );
  });

  it('shows each one’s still as its picture', () => {
    setup([grid]);
    fireEvent.click(screen.getByRole('button', { name: '1 saved' }));
    const art = card('Neon grid').querySelector<HTMLElement>('.card-art');
    expect(art?.style.background).toMatch(/blob:/);
  });

  it('finds one by its name from All', () => {
    setup([grid]);
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Search visual sources' }),
      { target: { value: 'neon' } },
    );
    expect(shown()).toEqual(['Neon grid']);
  });

  it('adds a layer with the preset’s fields', () => {
    const { chosen } = setup([grid]);
    fireEvent.click(screen.getByRole('button', { name: '1 saved' }));
    fireEvent.click(card('Neon grid'));
    expect(chosen).toEqual([{ kind: 'shader-preset', shader: grid.shader }]);
  });

  it('shows a pointed saved shader in the preview, and no preview for the other cards', () => {
    const { tried, trial, edit } = setup([grid]);
    expect(pane()).not.toBeInTheDocument();
    expect(trial()?.edit).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: '1 saved' }));
    fireEvent.mouseEnter(card('Neon grid'));
    expect(pane()).toHaveTextContent('Neon grid');
    expect(tried.at(-1)).toEqual({
      kind: 'shader-preset',
      shader: grid.shader,
    });
    expect(trial()?.edit).toBe(edit);
  });

  it('turns them off in a full scene, with the same reason', () => {
    const { chosen } = setup([grid], true);
    expect(card('Custom shader')).toHaveAttribute('aria-disabled', 'true');
    expect(card('Gradient')).not.toHaveAttribute('aria-disabled');
    fireEvent.click(screen.getByRole('button', { name: '1 saved' }));
    expect(card('Neon grid')).toHaveAttribute('aria-disabled', 'true');
    expect(card('Neon grid')).toHaveAccessibleDescription(
      'This scene is at its custom shader limit: 2 (Settings › Render)',
    );
    fireEvent.click(card('Neon grid'));
    expect(chosen).toEqual([]);
  });

  it('says when a search finds none, with the preview kept for saved shaders', () => {
    setup([grid]);
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Search visual sources' }),
      { target: { value: 'nothing here' } },
    );
    expect(shown()).toEqual([]);
    expect(pane()).not.toBeInTheDocument();
  });

  it('has no link, no category and no preview while nothing is saved', () => {
    const { trial } = setup([]);
    expect(trial()).toBeUndefined();
    expect(
      screen.queryByRole('button', { name: /saved$/ }),
    ).not.toBeInTheDocument();
    expect(families()).not.toContain('Saved shaders0');
    expect(families().at(-1)).toBe('Generated4');
  });
});
