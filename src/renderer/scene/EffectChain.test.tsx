import { settings } from '../../domain/test-effects';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enter, field, layerLine, renderScene } from '../test-kit';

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

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const addEffect = () =>
  within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' });
function addColorAdjustment() {
  fireEvent.click(addEffect());
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
      'button',
      { name: 'Color adjustment' },
    ),
  );
}
const effects = () =>
  within(hierarchy()).getByRole('list', { name: 'Effects of Layer 1' });
const effectRows = () => [...effects().querySelectorAll('button.row')];
const dot = () =>
  within(effects()).getByRole('button', {
    name: /^(Bypass|Turn on) Color adjustment$/,
  });
const labels = (store: ReturnType<typeof renderScene>['store']) =>
  store.getState().undoStack.map((entry) => entry.label);

function withEffect() {
  const view = renderScene();
  addColorAdjustment();
  return view;
}

describe('the layer effect chain', () => {
  it('starts empty, with an Add effect action under the layer', () => {
    renderScene();
    expect(effectRows()).toEqual([]);
    expect(addEffect()).toHaveTextContent('+ Effect');
  });

  it('Add effect adds a Color adjustment at its defaults, as one Undo entry', () => {
    const { store, layer } = withEffect();
    expect(layer().effects).toEqual([
      expect.objectContaining({
        definitionId: 'color.adjustment',
        bypassed: false,
        parameters: {
          brightness: 0,
          contrast: 0,
          saturation: 0,
          gamma: 1,
          amount: 1,
        },
        masks: [],
      }),
    ]);
    expect(labels(store)).toEqual(['effect.add']);
    expect(effectRows().map((row) => row.textContent)).toEqual([
      'Color adjustment',
    ]);
  });

  it('gives each added effect a new ID and lists them first to last', () => {
    const { layer } = withEffect();
    addColorAdjustment();
    const [first, second] = layer().effects;
    expect(first?.id).not.toBe(second?.id);
    expect(effectRows()).toHaveLength(2);
  });

  it('selects the new effect, focuses its row, and shows its settings', () => {
    withEffect();
    const [row] = effectRows();
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(row).toHaveFocus();
    expect(
      within(inspector()).getByRole('heading', { name: 'Color adjustment' }),
    ).toBeVisible();
    expect(field('Brightness (%)')).toHaveValue('0');
    expect(field('Contrast (%)')).toHaveValue('0');
    expect(field('Saturation (%)')).toHaveValue('0');
    expect(field('Gamma')).toHaveValue('1');
    expect(field('Amount (%)')).toHaveValue('100');
    expect(dot()).toHaveAccessibleName('Bypass Color adjustment');
    expect(dot()).toHaveAttribute('aria-pressed', 'true');
    expect(within(inspector()).queryByRole('checkbox')).toBeNull();
  });

  it('clicking an effect row selects it', () => {
    withEffect();
    fireEvent.click(layerLine('Layer 1'));
    expect(effectRows()[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(effectRows()[0]!);
    expect(effectRows()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(field('Gamma')).toBeVisible();
  });

  it('Undo removes the effect, selects the layer, and focuses Add effect', () => {
    const { store } = withEffect();
    act(() => {
      store.undo();
    });
    expect(effectRows()).toEqual([]);
    expect(addEffect()).toHaveFocus();
    expect(
      within(inspector()).getByRole('heading', { name: 'Layer 1' }),
    ).toBeVisible();
  });

  it('the preview follows the effect chain', () => {
    const { calls } = withEffect();
    expect(calls.shown.map((shown) => shown.layers[0]?.effects.length)).toEqual(
      [0, 1],
    );
  });
});

describe('the Chroma key inspector', () => {
  function withChromaKey() {
    const view = renderScene();
    fireEvent.click(addEffect());
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
        'button',
        { name: 'Chroma key' },
      ),
    );
    return view;
  }

  it('shows the key color in hex and saves a typed one as one edit', () => {
    const { store, layer } = withChromaKey();
    expect(field('Key color')).toHaveValue('#00FF00');
    enter(field('Key color'), '#3399cc');
    expect(settings(layer().effects[0])['key-color']).toEqual([0.2, 0.6, 0.8]);
    expect(labels(store)).toEqual([
      'effect.add',
      'effect.setting/mask.chroma-key/key-color',
    ]);
  });

  it('opens the color panel, with its pick button', () => {
    withChromaKey();
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'Key color' }),
    );
    expect(
      within(inspector()).getByRole('button', {
        name: 'Pick from the picture',
      }),
    ).toBeVisible();
  });
});

describe('the Color adjustment inspector', () => {
  it.each([
    ['Brightness (%)', '30', 'brightness', 0.3],
    ['Contrast (%)', '-40', 'contrast', -0.4],
    ['Saturation (%)', '-100', 'saturation', -1],
    ['Gamma', '2.2', 'gamma', 2.2],
    ['Amount (%)', '50', 'amount', 0.5],
  ] as const)('%s commits as one edit', (label, typed, key, saved) => {
    const { store, layer } = withEffect();
    enter(field(label), typed);
    expect(settings(layer().effects[0])[key]).toBe(saved);
    expect(labels(store)).toEqual([
      'effect.add',
      `effect.setting/color.adjustment/${key}`,
    ]);
  });

  it('refuses a value outside the range and keeps the saved one', () => {
    const { layer } = withEffect();
    enter(field('Gamma'), '9');
    expect(settings(layer().effects[0]).gamma).toBe(1);
    expect(
      within(inspector()).getByText('Enter a number from 0.2 to 5.'),
    ).toBeVisible();
  });

  it('the dot bypasses: one edit, the row dimmed, and undoable', () => {
    const { store, layer, session } = withEffect();
    const selected = session.getState().selection;
    fireEvent.click(dot());
    expect(layer().effects[0]?.bypassed).toBe(true);
    expect(dot()).toHaveAccessibleName('Turn on Color adjustment');
    expect(dot()).toHaveAttribute('aria-pressed', 'false');
    expect(dot()).toHaveAttribute('data-tip', 'Turn on Color adjustment');
    expect(effectRows()[0]).toHaveTextContent(/^Color adjustment$/);
    expect(effectRows()[0]).toHaveClass('off');
    fireEvent.click(dot());
    expect(effectRows()[0]).not.toHaveClass('off');
    expect(labels(store)).toEqual([
      'effect.add',
      'effect.bypass.on',
      'effect.bypass.off',
    ]);
    act(() => {
      store.undo();
    });
    expect(dot()).toHaveAttribute('aria-pressed', 'false');
    expect(session.getState().selection).toEqual(selected);
  });
});
