import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { settings } from '../../domain/test-effects';
import { chooseIn, groupAction, groupNames, renderScene } from '../test-kit';

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const picker = () => screen.getByRole('dialog', { name: 'Add effect' });

function add(name: string) {
  const view = renderScene();
  fireEvent.click(
    within(hierarchy()).getByRole('button', { name: 'Add effect to Layer 1' }),
  );
  fireEvent.click(
    within(picker()).getByRole('button', { name: new RegExp(`^${name}`) }),
  );
  const effect = () => view.layer().effects[0];
  return { ...view, effect };
}

describe('the Emit family', () => {
  it('has Particles, saying its pool and memory', () => {
    renderScene();
    fireEvent.click(
      within(hierarchy()).getByRole('button', {
        name: 'Add effect to Layer 1',
      }),
    );
    fireEvent.click(within(picker()).getByRole('button', { name: /^Emit / }));
    expect(
      within(picker()).getByRole('button', { name: 'Particles' }),
    ).toHaveAccessibleDescription(
      'Bright parts give off glowing particles Up to 16,384 particles · about 7 MB per render',
    );
  });
});

describe('an emitter in the Inspector', () => {
  it('groups its settings under Birth, Motion, Look, and Life', () => {
    add('Particles');
    const headings = within(inspector())
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual(['Particles', 'Birth', 'Motion', 'Look', 'Life']);
  });

  it('shows a setting only while it applies: Angle with Custom angle, the target with Follow a point', () => {
    const { effect } = add('Particles');
    const field = (name: string) =>
      within(inspector()).queryByRole('textbox', { name });
    expect(field('Angle (°)')).toBeNull();
    expect(field('Spread (°)')).toBeNull();
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Motion' }),
      'angle',
    );
    expect(settings(effect()).motion).toBe('angle');
    expect(field('Angle (°)')).not.toBeNull();
    expect(field('Spread (°)')).not.toBeNull();
    expect(field('Pull')).toBeNull();

    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Motion' }),
      'follow',
    );
    expect(field('Angle (°)')).toBeNull();
    expect(field('Pull')).not.toBeNull();
    expect(field('Target X (%)')).not.toBeNull();
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Follows' }),
      'moving',
    );
    expect(field('Target X (%)')).toBeNull();
    expect(field('Pull')).not.toBeNull();
    expect(settings(effect())['target-x']).toBe(0.5);
  });

  it('shows Hue and Saturation only when the color comes from them', () => {
    add('Particles');
    const field = (name: string) =>
      within(inspector()).queryByRole('textbox', { name });
    expect(field('Hue (°)')).toBeNull();
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Color from' }),
      'hue',
    );
    expect(field('Hue (°)')).not.toBeNull();
    expect(field('Saturation (%)')).not.toBeNull();
  });

  it('Shape Layer: a Layer row right under Shape, with a warning until one is chosen', () => {
    add('Particles');
    const combo = (name: string) =>
      within(inspector()).queryByRole('combobox', { name });
    expect(combo('Layer')).toBeNull();
    expect(
      within(inspector()).queryByRole('textbox', { name: 'Glow' }),
    ).not.toBeNull();
    chooseIn(
      within(inspector()).getByRole('combobox', { name: 'Shape' }),
      'layer',
    );
    expect(combo('Layer')).not.toBeNull();
    expect(
      within(inspector()).queryByRole('textbox', { name: 'Glow' }),
    ).toBeNull();
    const boxes = within(inspector()).getAllByRole('combobox');
    const shape = boxes.indexOf(
      within(inspector()).getByRole('combobox', { name: 'Shape' }),
    );
    expect(boxes[shape + 1]).toBe(combo('Layer'));
    expect(
      within(inspector()).getByRole('img', {
        name: 'No layer: the particles draw as dots.',
      }),
    ).toBeVisible();
  });

  it('says its pool and memory; Start over empties it in the render worker', () => {
    const { effect, calls } = add('Particles');
    expect(
      within(inspector()).getByText('Particles: up to 16,384 per render'),
    ).toBeVisible();
    expect(
      within(inspector()).getByText(/^Memory: about 7 MB per render/),
    ).toBeVisible();
    expect(groupNames(inspector(), 'Effect actions')).toEqual([
      'Duplicate',
      'Reset to defaults',
      'Start over',
      'Delete',
    ]);
    fireEvent.click(groupAction(inspector(), 'Effect actions', 'Start over'));
    expect(calls.resets).toEqual([{ effects: [effect()?.id] }]);
  });
});
