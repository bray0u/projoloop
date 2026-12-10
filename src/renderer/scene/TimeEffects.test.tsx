import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settings } from '../../domain/test-effects';
import { valueText } from '../bindings/binding-words';
import { memoryText } from './inspector/EffectSettings';
import { refreshRate } from '../refresh-rate';
import { groupAction, groupNames, renderScene, chooseIn } from '../test-kit';
import { createStageScenes } from '../arrange/stage-scenes';

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const addEffect = () =>
  within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' });
const picker = () => screen.getByRole('dialog', { name: 'Add effect' });

function add(name: string) {
  const view = renderScene();
  fireEvent.click(addEffect());
  fireEvent.click(
    within(picker()).getByRole('button', { name: new RegExp(`^${name}`) }),
  );
  const effect = () => view.layer().effects[0];
  return { ...view, effect };
}

const actions = () => groupNames(inspector(), 'Effect actions');

describe('the effect picker', () => {
  it('lists the families that have effects; Time ones say their memory per render', () => {
    renderScene();
    fireEvent.click(addEffect());
    expect(addEffect()).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(
        within(picker()).getByRole('navigation', { name: 'Effect families' }),
      )
        .getAllByRole('button')
        .map((button) => button.textContent.replace(/\d+$/, '')),
    ).toEqual([
      'All',
      'Transform',
      'Color',
      'Distort',
      'Glitch',
      'Emit',
      'Mask',
      'Mix',
      'Time',
    ]);
    fireEvent.click(within(picker()).getByRole('button', { name: /^Time \d/ }));
    const notes = [...picker().querySelectorAll('.card')]
      .map(
        (card) =>
          `${card.querySelector('.card-name')?.textContent ?? ''}: ${
            card.querySelector('.card-badge')?.textContent ?? ''
          }`,
      )
      .filter((note) => /^(Echo|Feedback|Freeze|Trails):/.test(note));
    expect(notes).toEqual([
      'Echo: Keeps frames · about 149 MB per render',
      'Feedback: Keeps frames · about 17 MB per render',
      'Freeze: Keeps frames · about 17 MB per render',
      'Trails: Keeps frames · about 17 MB per render',
    ]);
    expect(
      within(picker()).getByRole('button', { name: 'Trails' }),
    ).toHaveAccessibleDescription(
      'Moving things leave a fading tail Keeps frames · about 17 MB per render',
    );
    fireEvent.click(within(picker()).getByRole('button', { name: /^All / }));
    expect(
      within(picker()).getByRole('button', { name: 'Color adjustment' }),
    ).toHaveAccessibleDescription('Brightness, contrast, saturation, gamma');
    expect(
      within(picker()).getByRole('textbox', { name: 'Search effects' }),
    ).toHaveFocus();
    expect(
      within(picker()).getByText('Effects run in order, first to last.'),
    ).toBeVisible();
  });

  it('says where the effect lands in the chain', () => {
    add('Trails');
    fireEvent.click(addEffect());
    expect(
      within(picker()).getByText('To Layer 1 · it runs after Trails'),
    ).toBeVisible();
  });

  it('says an effect runs first on an empty chain, and finds it by a word', () => {
    const { layer } = renderScene();
    fireEvent.click(addEffect());
    expect(
      within(picker()).getByText('To Layer 1 · it runs first'),
    ).toBeVisible();
    const search = within(picker()).getByRole('textbox', {
      name: 'Search effects',
    });
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(within(picker()).getByRole('status')).toHaveTextContent(
      'No effect matches “zzz”.',
    );
    fireEvent.change(search, { target: { value: 'tail' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(layer().effects.map((effect) => effect.definitionId)).toEqual([
      'time.trails',
    ]);
  });

  it('adds the chosen effect, selected and focused', () => {
    const { effect } = add('Trails');
    expect(effect()?.definitionId).toBe('time.trails');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      within(hierarchy()).getByRole('button', { name: 'Trails' }),
    ).toHaveFocus();
  });

  it('adds nothing on Close, Escape, or a press outside, and gives focus back to Add effect', () => {
    const { layer } = renderScene();
    for (const close of [
      () => {
        fireEvent.click(
          within(picker()).getByRole('button', { name: 'Close' }),
        );
      },
      () => {
        fireEvent.keyDown(picker(), { key: 'Escape' });
      },
      () => {
        fireEvent.mouseDown(picker().parentElement!);
      },
    ]) {
      fireEvent.click(addEffect());
      close();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(layer().effects).toEqual([]);
      expect(addEffect()).toHaveFocus();
    }
  });
});

describe('a Time effect card', () => {
  it('shows each setting of its definition, in percent where saved as a share', () => {
    add('Feedback');
    const values = within(inspector())
      .getAllByRole('textbox')
      .map((field) => (field as HTMLInputElement).value);
    expect(values).toEqual(['80', '50', '100', '0', '0', '0']);
    expect(
      within(inspector()).getByRole('combobox', { name: 'Blend' }),
    ).toHaveValue('screen');
  });

  it('commits Blend as one edit', () => {
    const { effect, store } = add('Trails');
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Blend' }),
      'add',
    );
    expect(settings(effect()).blend).toBe('add');
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'effect.setting/time.trails/blend',
    );
  });

  it('says its memory per render and in all', () => {
    add('Echo');
    expect(
      within(inspector()).getByText(
        'Memory: about 149 MB per render · 149 MB in all',
      ),
    ).toBeVisible();
    expect(
      within(inspector()).getByText('Renders now: 1 (the preview)'),
    ).toBeVisible();
  });

  it('says the delay in time at the display rate', () => {
    add('Echo');
    expect(
      within(inspector()).getByText(/^4 frames ≈ \d+ ms at \d+ fps$/),
    ).toBeVisible();
  });

  it('Reset history starts this effect over in the render worker', () => {
    const { effect, calls } = add('Trails');
    expect(actions()).toEqual([
      'Duplicate',
      'Reset to defaults',
      'Reset history',
      'Delete',
    ]);
    fireEvent.click(
      groupAction(inspector(), 'Effect actions', 'Reset history'),
    );
    expect(calls.resets).toEqual([{ effects: [effect()?.id] }]);
  });

  it('Freeze: Frozen is one edit; Capture now takes a new frame', () => {
    const { effect, calls, store } = add('Freeze');
    fireEvent.click(
      within(inspector()).getByRole('checkbox', { name: 'Frozen' }),
    );
    expect(settings(effect()).frozen).toBe(true);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'effect.setting/time.freeze/frozen',
    );
    expect(actions()).toEqual([
      'Duplicate',
      'Reset to defaults',
      'Capture now',
      'Delete',
    ]);
    fireEvent.click(groupAction(inspector(), 'Effect actions', 'Capture now'));
    expect(calls.resets).toEqual([{ effects: [effect()?.id] }]);
  });

  it('Color adjustment has no history status, and no history to reset', () => {
    add('Color adjustment');
    expect(actions()).toEqual(['Duplicate', 'Reset to defaults', 'Delete']);
    expect(within(inspector()).queryByText(/^Memory:/)).toBeNull();
  });
});

describe('memory text', () => {
  it('says MB under a thousand, GB above', () => {
    expect(memoryText(16_588_800)).toBe('17 MB');
    expect(memoryText(2_100_000_000)).toBe('2.1 GB');
  });
});

describe('refresh rate', () => {
  const frames = (count: number, every: number) =>
    Array.from({ length: count }, (_, i) => 1000 + i * every);

  it('is unknown until enough frames came', () => {
    expect(refreshRate(frames(30, 16.7))).toBeUndefined();
  });

  it('counts frames per second over the measured span', () => {
    expect(refreshRate(frames(31, 1000 / 60))).toBe(60);
    expect(refreshRate(frames(31, 1000 / 144))).toBe(144);
  });

  it('is unknown when time did not move', () => {
    expect(refreshRate(frames(31, 0))).toBeUndefined();
  });
});

describe('the delay time on the card', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the measured display rate', () => {
    const waiting: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
      waiting.push(run);
      return waiting.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    add('Echo');
    for (let frame = 0; frame < 40; frame++) {
      const run = waiting.shift();
      now += 1000 / 144;
      act(() => run?.(now));
    }
    expect(
      within(inspector()).getByText('4 frames ≈ 28 ms at 144 fps'),
    ).toBeVisible();
  });
});

describe('the Frozen binding', () => {
  it('reads On and Off', () => {
    const spec = {
      target: { kind: 'switch', owner: 'e', key: 'frozen' },
      range: { min: 0, max: 1 },
      boundary: 'clamp',
      scale: 1,
      label: { text: 'Frozen' },
      layerName: 'Layer 1',
      layerId: 'l',
    } as const;
    expect(valueText(spec, 1)).toBe('On');
    expect(valueText(spec, 0)).toBe('Off');
  });
});

describe('the preview render of a scene with history', () => {
  it('shares the surfaces’ render Off Air, and stops while it is hidden', () => {
    const shown = add('Trails');
    const project = shown.store.getState().project;
    const sceneId = project.scenes[0]!.id;
    expect(shown.calls.keys.at(-1)).toEqual([sceneId]);
    shown.unmount();

    const hidden = renderScene({ project, previewShown: false });
    expect(hidden.calls.keys.at(-1)).toEqual([]);
  });

  it('runs apart On Air, and stops while it is hidden', () => {
    const project = add('Trails').store.getState().project;
    cleanup();
    const sceneId = project.scenes[0]!.id;
    const shown = renderScene({ project, onAir: true });
    expect(shown.calls.keys.at(-1)).toEqual([`${sceneId}#live`]);
    shown.unmount();

    const hidden = renderScene({ project, previewShown: false, onAir: true });
    expect(hidden.calls.keys.at(-1)).toEqual([]);
  });

  it('renders the stage’s scenes while hidden too, Off Air only', () => {
    const project = add('Trails').store.getState().project;
    cleanup();
    const sceneId = project.scenes[0]!.id;
    const surface = project.projectionArrangement.mappingSurfaces[0]!.id;
    const stageScenes = createStageScenes();
    stageScenes.setState(new Map([[surface, sceneId]]), true);
    const hidden = renderScene({ project, previewShown: false, stageScenes });
    expect(hidden.calls.keys.at(-1)).toEqual([sceneId]);
    hidden.unmount();

    const onAir = renderScene({
      project,
      previewShown: false,
      onAir: true,
      stageScenes,
    });
    expect(onAir.calls.keys.at(-1)).toEqual([]);
  });

  it('keeps the preview render of a scene without history while hidden', () => {
    const hidden = renderScene({ previewShown: false });
    expect(hidden.calls.rendered.at(-1)).toEqual([
      hidden.store.getState().project.scenes[0]!.id,
    ]);
  });
});
