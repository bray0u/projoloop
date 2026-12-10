import { gradientOf } from '../../../domain/test-sources';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addGradientStop,
  addLayer,
  setGradientParameter,
  setGradientStopPosition,
} from '../../../domain/edits';
import type { LayerId, SourceId } from '../../../domain/project';
import { newGeneratedSource } from '../../../domain/sources';
import { stopId } from '../../../domain/values';
import {
  enter,
  field,
  renderScene,
  type,
  chooseIn,
  lineNames,
} from '../../test-kit';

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

const labels = (store: ReturnType<typeof renderScene>['store']) =>
  store.getState().undoStack.map((entry) => entry.label);

describe('the layer inspector', () => {
  it('shows the opacity in percent and the visibility', () => {
    renderScene({ select: 'layer' });
    expect(field('Opacity (%)')).toHaveValue('100');
    expect(screen.getByRole('checkbox', { name: 'Visible' })).toBeChecked();
  });

  it('Enter commits a typed opacity as one edit, and the preview follows', () => {
    const { store, layer, calls } = renderScene({ select: 'layer' });
    enter(field('Opacity (%)'), '50');
    expect(layer().opacity).toBe(0.5);
    expect(labels(store)).toEqual(['layer.opacity']);
    expect(calls.shown.map((shown) => shown.layers[0]?.opacity)).toEqual([
      1, 0.5,
    ]);
    expect(field('Opacity (%)')).toHaveValue('50');
  });

  it('typing alone commits nothing', () => {
    const { store } = renderScene({ select: 'layer' });
    type(field('Opacity (%)'), '50');
    expect(field('Opacity (%)')).toHaveValue('50');
    expect(store.getState().revision).toBe(0);
  });

  it('other keys do not commit', () => {
    const { store } = renderScene({ select: 'layer' });
    type(field('Opacity (%)'), '50');
    fireEvent.keyDown(field('Opacity (%)'), { key: 'a' });
    expect(store.getState().revision).toBe(0);
    expect(field('Opacity (%)')).toHaveValue('50');
  });

  it('leaving the field commits the typed value', () => {
    const { layer } = renderScene({ select: 'layer' });
    type(field('Opacity (%)'), '25');
    fireEvent.blur(field('Opacity (%)'));
    expect(layer().opacity).toBe(0.25);
  });

  it('leaving an untouched field commits nothing', () => {
    const { store } = renderScene({ select: 'layer' });
    fireEvent.blur(field('Opacity (%)'));
    fireEvent.keyDown(field('Opacity (%)'), { key: 'Enter' });
    expect(store.getState().revision).toBe(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Escape restores the value and commits nothing', () => {
    const { store } = renderScene({ select: 'layer' });
    type(field('Opacity (%)'), '30');
    fireEvent.keyDown(field('Opacity (%)'), { key: 'Escape' });
    expect(field('Opacity (%)')).toHaveValue('100');
    fireEvent.blur(field('Opacity (%)'));
    expect(store.getState().revision).toBe(0);
  });

  it('refuses a value outside the range: says why, keeps the text, changes nothing', () => {
    const { store, layer } = renderScene({ select: 'layer' });
    enter(field('Opacity (%)'), '150');
    expect(screen.getByRole('alert')).toHaveTextContent(
      /^Enter a number from 0 to 100\.$/,
    );
    expect(field('Opacity (%)')).toHaveValue('150');
    expect(field('Opacity (%)')).toBeInvalid();
    expect(field('Opacity (%)')).toHaveAccessibleDescription(
      'Enter a number from 0 to 100.',
    );
    expect(layer().opacity).toBe(1);
    expect(store.getState().revision).toBe(0);
  });

  it('refuses text that is not a number', () => {
    const { store } = renderScene({ select: 'layer' });
    enter(field('Opacity (%)'), 'half');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a number from 0 to 100.',
    );
    expect(field('Opacity (%)')).toHaveValue('half');
    expect(store.getState().revision).toBe(0);
  });

  it('a valid field has no problem shown and is not marked invalid', () => {
    renderScene({ select: 'layer' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field('Opacity (%)')).toBeValid();
    expect(field('Opacity (%)')).not.toHaveAttribute('aria-describedby');
  });

  it('typing again clears the problem; Escape does too', () => {
    renderScene({ select: 'layer' });
    enter(field('Opacity (%)'), '150');
    type(field('Opacity (%)'), '15');
    expect(screen.queryByRole('alert')).toBeNull();
    enter(field('Opacity (%)'), '-1');
    expect(screen.getByRole('alert')).toBeVisible();
    fireEvent.keyDown(field('Opacity (%)'), { key: 'Escape' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field('Opacity (%)')).toHaveValue('100');
  });

  it('a corrected value commits and clears the problem', () => {
    const { layer } = renderScene({ select: 'layer' });
    enter(field('Opacity (%)'), '150');
    enter(field('Opacity (%)'), '75');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(layer().opacity).toBe(0.75);
  });

  it('marks a field as holding uncommitted text only while it does', () => {
    renderScene({ select: 'layer' });
    expect(field('Opacity (%)')).not.toHaveAttribute('data-uncommitted');
    type(field('Opacity (%)'), '5');
    expect(field('Opacity (%)')).toHaveAttribute('data-uncommitted');
    fireEvent.keyDown(field('Opacity (%)'), { key: 'Enter' });
    expect(field('Opacity (%)')).not.toHaveAttribute('data-uncommitted');
  });

  it('shows the value again after Undo', () => {
    const { store } = renderScene({ select: 'layer' });
    enter(field('Opacity (%)'), '50');
    act(() => {
      store.undo();
    });
    expect(field('Opacity (%)')).toHaveValue('100');
  });

  it('has a slider beside the value; a drag is one Undo step', () => {
    const { store, layer } = renderScene({ select: 'layer' });
    const slider = screen.getByRole('slider', { name: 'Opacity (%)' });
    expect(slider).toHaveValue('100');
    fireEvent.change(slider, { target: { value: '80' } });
    fireEvent.change(slider, { target: { value: '60' } });
    expect(layer().opacity).toBe(0.6);
    expect(field('Opacity (%)')).toHaveValue('60');
    expect(labels(store)).toEqual(['layer.opacity']);
    fireEvent.pointerUp(slider);
    fireEvent.change(slider, { target: { value: '40' } });
    expect(labels(store)).toEqual(['layer.opacity', 'layer.opacity']);
    act(() => {
      store.undo();
    });
    expect(layer().opacity).toBe(0.6);
    expect(slider).toHaveValue('60');
    act(() => {
      store.undo();
    });
    expect(layer().opacity).toBe(1);
  });

  it('says what the two icons of a row are for', () => {
    renderScene({ select: 'layer' });
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    expect(within(inspector).getByText('React to audio')).toBeVisible();
    expect(within(inspector).getByText('Bind a control')).toBeVisible();
  });

  it('is titled with the selected layer’s name alone, over its tabs', () => {
    renderScene({ select: 'layer' });
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    expect(
      within(inspector)
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(['Layer 1']);
    expect(within(inspector).queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('says nothing about icons when nothing is selected', () => {
    renderScene();
    expect(screen.queryByText('React to audio')).toBeNull();
  });

  it('the Visible checkbox commits at once and the layer leaves the picture', () => {
    const { store, layer, calls } = renderScene({ select: 'layer' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Visible' }));
    expect(layer().visible).toBe(false);
    expect(labels(store)).toEqual(['layer.visible']);
    expect(calls.shown.at(-1)?.layers[0]?.visible).toBe(false);
    expect(screen.getByRole('checkbox', { name: 'Visible' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Visible' }));
    expect(layer().visible).toBe(true);
  });

  it('gives each layer its own fields: typed text and an open panel stay behind', () => {
    const { store, session, layer } = renderScene({ select: 'layer' });
    const first = layer().id;
    const second = '00000000-0000-4000-8000-0000000000a9' as LayerId;
    act(() => {
      store.commit(
        addLayer(
          store.getState().project.scenes[0]!.id,
          second,
          newGeneratedSource(
            'generated.solid-color',
            '00000000-0000-4000-8000-0000000000b9' as SourceId,
          ),
        ),
      );
    });
    const select = (id: LayerId) => {
      act(() => {
        session.select({ kind: 'layer', id });
      });
    };
    const inspector = () =>
      screen.getByRole('complementary', { name: 'Inspector' });
    select(first);
    type(field('Opacity (%)'), '50');
    select(second);
    expect(field('Opacity (%)')).toHaveValue('100');
    select(first);
    fireEvent.click(
      within(inspector()).getByRole('button', { name: 'React: Opacity (%)' }),
    );
    expect(inspector().querySelector('.row-panel')).not.toBeNull();
    select(second);
    expect(inspector().querySelector('.row-panel')).toBeNull();
    select(first);
    expect(inspector().querySelector('.row-panel')).toBeNull();
  });
});

describe('the Gradient inspector', () => {
  const parameters = (scene: ReturnType<typeof renderScene>) =>
    gradientOf(scene.layer().source);
  const options = (name: string) =>
    lineNames(screen.getByRole('combobox', { name }));
  const choose = (name: string, value: string) => {
    chooseIn(screen.getByRole('combobox', { name }), value);
  };

  it('offers the three types and commits a choice at once', () => {
    const scene = renderScene({ select: 'source' });
    expect(options('Type')).toEqual(['Linear', 'Radial', 'Angular']);
    expect(screen.getByRole('combobox', { name: 'Type' })).toHaveValue(
      'linear',
    );
    choose('Type', 'radial');
    expect(parameters(scene).type).toBe('radial');
    expect(labels(scene.store)).toEqual(['gradient.type']);
    expect(screen.getByRole('combobox', { name: 'Type' })).toHaveValue(
      'radial',
    );
  });

  it('offers the three repeat modes and commits a choice at once', () => {
    const scene = renderScene({ select: 'source' });
    expect(options('Repeat')).toEqual(['None', 'Repeat', 'Mirror']);
    choose('Repeat', 'mirror');
    expect(parameters(scene).repeat).toBe('mirror');
    expect(labels(scene.store)).toEqual(['gradient.repeat']);
  });

  const shown = () =>
    ['Angle (°)', 'Center X', 'Center Y', 'Radius'].filter(
      (name) => screen.queryByRole('textbox', { name }) !== null,
    );

  it('shows only the settings the chosen type uses', () => {
    renderScene({ select: 'source' });
    expect(shown()).toEqual(['Angle (°)']);
    choose('Type', 'radial');
    expect(shown()).toEqual(['Center X', 'Center Y', 'Radius']);
    choose('Type', 'angular');
    expect(shown()).toEqual(['Angle (°)', 'Center X', 'Center Y']);
  });

  it('commits the angle, and the preview follows', () => {
    const scene = renderScene({ select: 'source' });
    enter(field('Angle (°)'), '90');
    expect(parameters(scene).angle).toBe(90);
    expect(labels(scene.store)).toEqual(['gradient.angle']);
    expect(gradientOf(scene.calls.shown.at(-1)?.layers[0]?.source).angle).toBe(
      90,
    );
  });

  it('refuses an angle past 360 and names the range', () => {
    const scene = renderScene({ select: 'source' });
    enter(field('Angle (°)'), '361');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a number from 0 to 360.',
    );
    expect(parameters(scene).angle).toBe(0);
  });

  it('commits each center coordinate and keeps the other', () => {
    const scene = renderScene({ select: 'source' });
    choose('Type', 'radial');
    expect(field('Center X')).toHaveValue('0.5');
    enter(field('Center X'), '0.25');
    expect(parameters(scene).center).toEqual([0.25, 0.5]);
    enter(field('Center Y'), '0.75');
    expect(parameters(scene).center).toEqual([0.25, 0.75]);
    expect(labels(scene.store)).toEqual([
      'gradient.type',
      'gradient.center',
      'gradient.center',
    ]);
    enter(field('Center Y'), '1.1');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a number from 0 to 1.',
    );
  });

  it('commits the radius within 0 to 2', () => {
    const scene = renderScene({ select: 'source' });
    choose('Type', 'radial');
    expect(field('Radius')).toHaveValue('0.5');
    enter(field('Radius'), '1.5');
    expect(parameters(scene).radius).toBe(1.5);
    expect(labels(scene.store).at(-1)).toBe('gradient.radius');
    enter(field('Radius'), '2.5');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a number from 0 to 2.',
    );
  });

  describe('color stops', () => {
    const handle = (number: number) =>
      screen.getByRole('button', { name: `Stop ${String(number)}` });
    const handles = () => screen.getAllByRole('button', { name: /^Stop \d+$/ });
    const stops = () => screen.getByRole('group', { name: 'Color stops' });
    const row = (name: string) =>
      within(stops()).getByRole('textbox', { name });
    const slider = (name: string) =>
      within(stops()).getByRole('slider', { name });
    const add = () => within(stops()).getByRole('button', { name: 'Add stop' });
    const remove = (number: number) =>
      within(stops()).getByRole('button', {
        name: `Delete stop ${String(number)}`,
      });

    beforeEach(() => {
      Element.prototype.setPointerCapture = vi.fn();
    });

    it('shows the gradient as a bar, a handle per stop, the first one chosen', () => {
      renderScene({ select: 'source' });
      expect(
        within(stops()).getByRole('img', { name: 'Gradient' }),
      ).toBeVisible();
      expect(handles()).toHaveLength(2);
      expect(handle(1)).toHaveAttribute('aria-pressed', 'true');
      expect(handle(2)).toHaveAttribute('aria-pressed', 'false');
      expect(row('Color')).toHaveValue('#000000');
      expect(row('Position')).toHaveValue('0');
      expect(row('Alpha (%)')).toHaveValue('100');
    });

    it('a click on a handle chooses its stop, and its rows follow', () => {
      renderScene({ select: 'source' });
      fireEvent.click(handle(2));
      expect(handle(2)).toHaveAttribute('aria-pressed', 'true');
      expect(handle(1)).toHaveAttribute('aria-pressed', 'false');
      expect(row('Color')).toHaveValue('#FFFFFF');
      expect(row('Position')).toHaveValue('1');
    });

    it('dragging a handle moves its stop along the bar, as one Undo step', () => {
      const scene = renderScene({ select: 'source' });
      const bar = handle(1).parentElement!;
      bar.getBoundingClientRect = () =>
        ({ left: 100, width: 200, top: 0, height: 24 }) as DOMRect;
      fireEvent.pointerDown(handle(1), { pointerId: 1, clientX: 100 });
      fireEvent.pointerMove(handle(1), { pointerId: 1, clientX: 150 });
      fireEvent.pointerMove(handle(1), { pointerId: 1, clientX: 160 });
      fireEvent.pointerUp(handle(1), { pointerId: 1 });
      expect(parameters(scene).stops[0]!.position).toBe(0.3);
      expect(labels(scene.store)).toEqual(['gradient.stop.position']);
      fireEvent.pointerMove(handle(1), { pointerId: 1, clientX: 250 });
      expect(parameters(scene).stops[0]!.position).toBe(0.3);
    });

    it('a drag the browser cancels ends there', () => {
      const scene = renderScene({ select: 'source' });
      const bar = handle(1).parentElement!;
      bar.getBoundingClientRect = () =>
        ({ left: 100, width: 200, top: 0, height: 24 }) as DOMRect;
      fireEvent.pointerDown(handle(1), { pointerId: 1, clientX: 100 });
      fireEvent.pointerCancel(handle(1), { pointerId: 1 });
      fireEvent.pointerMove(handle(1), { pointerId: 1, clientX: 150 });
      expect(parameters(scene).stops[0]!.position).toBe(0);
      expect(scene.store.getState().revision).toBe(0);
    });

    it('a drag moves nothing while the bar has no width', () => {
      const scene = renderScene({ select: 'source' });
      fireEvent.pointerDown(handle(1), { pointerId: 1, clientX: 100 });
      fireEvent.pointerMove(handle(1), { pointerId: 1, clientX: 150 });
      expect(scene.store.getState().revision).toBe(0);
    });

    it('keeps a dragged stop inside the bar', () => {
      const scene = renderScene({ select: 'source' });
      const bar = handle(1).parentElement!;
      bar.getBoundingClientRect = () =>
        ({ left: 100, width: 200, top: 0, height: 24 }) as DOMRect;
      fireEvent.pointerDown(handle(2), { pointerId: 1, clientX: 300 });
      fireEvent.pointerMove(handle(2), { pointerId: 1, clientX: 20 });
      expect(parameters(scene).stops.map((stop) => stop.position)).toEqual([
        0, 0,
      ]);
      fireEvent.pointerMove(handle(1), { pointerId: 1, clientX: 900 });
      expect(
        parameters(scene)
          .stops.map((stop) => stop.position)
          .sort(),
      ).toEqual([0, 1]);
    });

    it('has a slider for the stop’s position and alpha; a drag is one Undo step', () => {
      const scene = renderScene({ select: 'source' });
      fireEvent.click(handle(2));
      const position = slider('Position');
      expect(position).toHaveAttribute('step', '0.01');
      fireEvent.change(position, { target: { value: '0.7' } });
      fireEvent.change(position, { target: { value: '0.6' } });
      const alpha = slider('Alpha (%)');
      fireEvent.change(alpha, { target: { value: '40' } });
      fireEvent.change(alpha, { target: { value: '30' } });
      expect(parameters(scene).stops[1]).toMatchObject({ position: 0.6 });
      expect(parameters(scene).stops[1]!.color[3]).toBe(0.3);
      expect(labels(scene.store)).toEqual([
        'gradient.stop.position',
        'gradient.stop.alpha',
      ]);
    });

    it('commits a color typed as #RRGGBB and keeps the alpha', () => {
      const scene = renderScene({ select: 'source' });
      enter(row('Alpha (%)'), '50');
      enter(row('Color'), '#ff8000');
      expect(parameters(scene).stops[0]!.color).toEqual([1, 128 / 255, 0, 0.5]);
      expect(labels(scene.store)).toEqual([
        'gradient.stop.alpha',
        'gradient.stop.color',
      ]);
      expect(row('Color')).toHaveValue('#FF8000');
    });

    it('opens the stop’s color panel from its sample', () => {
      renderScene({ select: 'source' });
      fireEvent.click(within(stops()).getByRole('button', { name: 'Color' }));
      expect(
        within(stops()).getByRole('group', { name: 'Color panel' }),
      ).toBeVisible();
    });

    it('refuses text that is not a color', () => {
      const scene = renderScene({ select: 'source' });
      enter(row('Color'), 'red');
      expect(screen.getByRole('alert')).toHaveTextContent(
        /^Enter a color as #RRGGBB\.$/,
      );
      expect(scene.store.getState().revision).toBe(0);
    });

    it('refuses an alpha or a position outside its range', () => {
      renderScene({ select: 'source' });
      enter(row('Alpha (%)'), '101');
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Enter a number from 0 to 100.',
      );
      fireEvent.keyDown(row('Alpha (%)'), { key: 'Escape' });
      enter(row('Position'), '2');
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Enter a number from 0 to 1.',
      );
    });

    it('a stop that passes its neighbor stays chosen at its new place', () => {
      const scene = renderScene({ select: 'source' });
      enter(row('Position'), '1');
      expect(parameters(scene).stops.map((entry) => entry.color)).toEqual([
        [1, 1, 1, 1],
        [0, 0, 0, 1],
      ]);
      expect(labels(scene.store)).toEqual(['gradient.stop.position']);
      expect(handle(2)).toHaveAttribute('aria-pressed', 'true');
      expect(row('Color')).toHaveValue('#000000');
    });

    it('Add stop adds one halfway to the next stop, and chooses it', () => {
      const scene = renderScene({ select: 'source' });
      fireEvent.click(add());
      expect(handles()).toHaveLength(3);
      expect(handle(2)).toHaveAttribute('aria-pressed', 'true');
      expect(row('Position')).toHaveValue('0.5');
      expect(row('Color')).toHaveValue('#808080');
      expect(labels(scene.store)).toEqual(['gradient.stop.add']);
    });

    it('Remove takes two clicks, removes the chosen stop, and is off at two stops', () => {
      const scene = renderScene({ select: 'source' });
      expect(remove(1)).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(add());
      const button = remove(2);
      expect(button).toHaveAttribute('aria-disabled', 'false');
      fireEvent.click(button);
      expect(handles()).toHaveLength(3);
      fireEvent.click(button);
      expect(parameters(scene).stops.map((entry) => entry.position)).toEqual([
        0, 1,
      ]);
      expect(labels(scene.store)).toEqual([
        'gradient.stop.add',
        'gradient.stop.remove',
      ]);
      expect(handle(1)).toHaveAttribute('aria-pressed', 'true');
    });

    it('Add stop is off at sixteen stops', () => {
      const scene = renderScene({ select: 'source' });
      const sourceId = scene.layer().source.id;
      expect(add()).toHaveAttribute('aria-disabled', 'false');
      act(() => {
        for (let count = 2; count < 15; count++) {
          scene.store.commit(addGradientStop(sourceId, stopId('s1')));
        }
      });
      fireEvent.click(add());
      expect(handles()).toHaveLength(16);
      expect(add()).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(add());
      expect(handles()).toHaveLength(16);
    });

    it('follows edits made elsewhere', () => {
      const scene = renderScene({ select: 'source' });
      const sourceId = scene.layer().source.id;
      act(() => {
        scene.store.commit(
          setGradientStopPosition(sourceId, stopId('s1'), 0.25),
        );
        scene.store.commit(setGradientParameter(sourceId, 'angle', 45));
      });
      expect(row('Position')).toHaveValue('0.25');
      expect(field('Angle (°)')).toHaveValue('45');
    });
  });
});
