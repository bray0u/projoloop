import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setSolidColor } from '../../domain/edits';
import type { Layer, Project } from '../../domain/project';
import { newGeneratedSource } from '../../domain/sources';
import { addBinding } from '../../domain/binding-edits';
import { newBinding } from '../../domain/bindings';
import { KEYBOARD, type BindingId } from '../../domain/definitions/controls';
import { ControlsProvider } from '../bindings/controls-scope';
import { wheelColor, wheelPoint } from './ColorSetting';
import { SceneView } from '../scene/SceneView';
import {
  enter,
  handFrames,
  liveLineOf,
  newProject,
  quietMediaApi,
  renderScene,
} from '../test-kit';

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

const inspector = () =>
  within(screen.getByRole('complementary', { name: 'Inspector' }));

function solid(controls = true) {
  const base = newProject();
  const layer = base.scenes[0]!.layers[0]!;
  const changed: Layer = {
    ...layer,
    source: newGeneratedSource('generated.solid-color', layer.source.id),
  };
  const project: Project = {
    ...base,
    scenes: [{ ...base.scenes[0]!, layers: [changed] }],
  };
  const view = renderScene({ select: 'source', controls, project });
  act(() => {
    view.store.commit(
      setSolidColor(changed.source.id, [47 / 255, 143 / 255, 168 / 255]),
    );
  });
  const sample = () => inspector().getByRole('button', { name: 'Color' });
  const panel = () => inspector().getByRole('group', { name: 'Color panel' });
  const part = (name: string) => within(panel()).getByRole('slider', { name });
  const color = () => {
    const source = view.store.getState().project.scenes[0]!.layers[0]!.source;
    return source.definitionId === 'generated.solid-color'
      ? source.parameters.color
      : undefined;
  };
  const labels = () =>
    view.store.getState().undoStack.map((entry) => entry.label);
  return { ...view, sample, panel, part, color, labels };
}

describe('a color setting', () => {
  it('shows a sample and the color as #RRGGBB; the sample opens the panel', () => {
    const { sample, panel } = solid();
    expect(inspector().getByRole('textbox', { name: 'Color' })).toHaveValue(
      '#2F8FA8',
    );
    expect(sample()).toHaveAttribute('aria-expanded', 'false');
    expect(
      inspector().queryByRole('group', { name: 'Color panel' }),
    ).toBeNull();
    fireEvent.click(sample());
    expect(sample()).toHaveAttribute('aria-expanded', 'true');
    expect(within(panel()).getByRole('img', { name: 'Color wheel' })).toBe(
      within(panel()).getByRole('img', { name: 'Color wheel' }),
    );
    fireEvent.click(sample());
    expect(
      inspector().queryByRole('group', { name: 'Color panel' }),
    ).toBeNull();
  });

  it('shows the six parts as slider rows, in degrees and percent', () => {
    const { sample, part, panel } = solid();
    fireEvent.click(sample());
    const at = (name: string) => Number((part(name) as HTMLInputElement).value);
    expect(at('Hue (°)')).toBeCloseTo(192.4, 1);
    expect(at('Saturation (%)')).toBeCloseTo(72, 0);
    expect(at('Brightness (%)')).toBeCloseTo(65.9, 1);
    expect(at('Red (%)')).toBeCloseTo(18.4, 1);
    const box = (name: string) =>
      within(panel()).getByRole('textbox', { name });
    expect(box('Saturation (%)')).toHaveValue('72');
    expect(box('Hue (°)')).toHaveValue('192');
    expect(part('Green (%)')).toBeVisible();
    expect(part('Blue (%)')).toBeVisible();
  });

  it('a part’s slider changes the color, keeping its alpha; a drag is one Undo step', () => {
    const { sample, part, color, labels } = solid();
    fireEvent.click(sample());
    fireEvent.change(part('Red (%)'), { target: { value: '50' } });
    fireEvent.change(part('Red (%)'), { target: { value: '100' } });
    fireEvent.pointerUp(part('Red (%)'));
    expect(color()).toEqual([1, 143 / 255, 168 / 255, 1]);
    expect(labels()).toEqual(['solid.color', 'solid.color']);
    fireEvent.change(part('Hue (°)'), { target: { value: '0' } });
    expect(color()![0]).toBe(1);
    expect(labels()).toHaveLength(3);
  });

  it('still takes a typed #RRGGBB', () => {
    const { color } = solid();
    enter(inspector().getByRole('textbox', { name: 'Color' }), '#ff8000');
    expect(color()).toEqual([1, 128 / 255, 0, 1]);
  });

  it('binds one part from its row in the panel, the panel staying open', () => {
    const { sample, panel, devices, store } = solid();
    fireEvent.click(sample());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Bind: Red' }));
    expect(panel()).toBeVisible();
    act(() => {
      devices.key('KeyR', true);
    });
    const [binding] = store.getState().project.bindings;
    expect(binding?.target).toEqual({
      kind: 'color',
      owner: store.getState().project.scenes[0]!.layers[0]!.source.id,
      key: 'color',
      component: 'red',
    });
    expect(panel()).toBeVisible();
  });

  it('marks the color a control holds on the wheel; paused, the one the picture holds', () => {
    const { sample, panel, devices, store, session, container } = solid();
    fireEvent.click(sample());
    const press = (code: string) => {
      act(() => {
        devices.key(code, true);
      });
      act(() => {
        devices.key(code, false);
      });
    };
    const bind = (part: string, code: string) => {
      fireEvent.click(
        within(panel()).getByRole('button', { name: `Bind: ${part}` }),
      );
      press(code);
    };
    bind('Red', 'KeyR');
    bind('Green', 'KeyG');
    press('KeyR');
    const mark = () =>
      container.querySelector<HTMLElement>('.color-wheel-mark.live');
    const place = () => mark() && `${mark()!.style.left} ${mark()!.style.top}`;
    const first = place();
    expect(first).toBeTruthy();
    act(() => {
      session.inspect({
        sceneId: store.getState().project.scenes[0]!.id,
        beat: 0,
      });
    });
    press('KeyG');
    expect(place()).toBe(first);
    act(() => {
      session.inspect(undefined);
    });
    expect(place()).not.toBe(first);
  });

  it('closed, the row shows the Bind sign only while a part is bound', () => {
    const { sample, panel, devices } = solid();
    const sign = () =>
      inspector().queryByRole('button', { name: 'Bindings of Color' });
    expect(sign()).toBeNull();
    fireEvent.click(sample());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Bind: Hue' }));
    act(() => {
      devices.key('KeyH', true);
    });
    fireEvent.click(sample());
    expect(sign()).toBeVisible();
  });

  it('shows the color a control holds, as #RRGGBB, beside the saved one', () => {
    const frames = handFrames();
    const { sample, panel, devices } = solid();
    fireEvent.click(sample());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Bind: Red' }));
    act(() => {
      devices.key('KeyR', true);
    });
    act(() => {
      devices.key('KeyR', false);
    });
    act(() => {
      devices.key('KeyR', true);
    });
    frames.tick();
    expect(liveLineOf('Color')).toHaveTextContent('#FF8FA8');
  });

  it('closed, a press on the Bind sign opens the panel', () => {
    const { sample, panel, devices } = solid();
    fireEvent.click(sample());
    fireEvent.click(within(panel()).getByRole('button', { name: 'Bind: Hue' }));
    act(() => {
      devices.key('KeyH', true);
    });
    fireEvent.click(sample());
    fireEvent.click(
      inspector().getByRole('button', { name: 'Bindings of Color' }),
    );
    expect(panel()).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a binding asked for opens its stop and its color panel, once: another stop can be chosen after', () => {
    const view = renderScene({ select: 'source', controls: true });
    const source = view.layer().source;
    const made = newBinding({
      id: '00000000-0000-4000-8000-000000000091' as BindingId,
      controller: KEYBOARD,
      control: { type: 'key', code: 'KeyZ' },
      spec: {
        target: {
          kind: 'color',
          owner: source.id,
          key: 'stops.s2',
          component: 'hue',
        },
        range: { min: 0, max: 360 },
        scale: 1,
      },
    });
    act(() => {
      view.store.commit(addBinding(made));
    });
    const asking = () => (
      <ControlsProvider
        value={{
          runtime: view.controls!,
          store: view.store,
          newId: () => '00000000-0000-4000-8000-000000000099',
          shownBinding: { id: made.id },
          showBinding: () => undefined,
        }}
      >
        <SceneView
          store={view.store}
          session={view.session}
          client={view.client}
          media={quietMediaApi()}
          previewShown
          onAir={false}
        />
      </ControlsProvider>
    );
    view.rerender(asking());
    expect(inspector().getByRole('button', { name: 'Stop 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const panel = inspector().getByRole('group', { name: 'Color panel' });
    expect(
      within(panel).getByRole('button', { name: 'Bind: Hue' }),
    ).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(inspector().getByRole('button', { name: 'Stop 1' }));
    view.rerender(asking());
    expect(inspector().getByRole('button', { name: 'Stop 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('has no Bind button where no controls are', () => {
    const { sample, panel } = solid(false);
    fireEvent.click(sample());
    expect(
      within(panel()).queryByRole('button', { name: /^Bind:/ }),
    ).toBeNull();
    expect(within(panel()).getAllByRole('slider')).toHaveLength(6);
  });
});

describe('the color wheel', () => {
  it('puts hue around from the top, clockwise, and saturation outward', () => {
    expect(wheelPoint([1, 0, 0, 1])).toEqual({ x: 0.5, y: 0 });
    const cyan = wheelPoint([0, 1, 1, 1]);
    expect(cyan.x).toBeCloseTo(0.5);
    expect(cyan.y).toBeCloseTo(1);
    expect(wheelPoint([1, 1, 1, 1])).toEqual({ x: 0.5, y: 0.5 });
  });

  it('turns a point into hue and saturation, keeping brightness and alpha', () => {
    const [r, g, b, a] = wheelColor([0.5, 0.5, 0.5, 0.25], { x: 1, y: 0.5 });
    expect([r, g, b].map((value) => Number(value.toFixed(3)))).toEqual([
      0.25, 0.5, 0,
    ]);
    expect(a).toBe(0.25);
    const far = wheelColor([1, 1, 1, 1], { x: 0.5, y: -1 });
    expect(far).toEqual([1, 0, 0, 1]);
  });
});

describe('dragging on the color wheel', () => {
  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  function wheel(size = 200) {
    const view = solid();
    fireEvent.click(view.sample());
    const element = within(view.panel()).getByRole('img', {
      name: 'Color wheel',
    });
    element.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: size, height: size }) as DOMRect;
    const rounded = () =>
      view.color()!.map((value) => Number(value.toFixed(2)));
    return { ...view, element, rounded };
  }

  it('sets hue and saturation from the press on, keeping brightness, as one Undo step', () => {
    const { element, rounded, labels } = wheel();
    const before = labels().length;
    fireEvent.pointerDown(element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    });
    expect(rounded()).toEqual([0.33, 0.66, 0, 1]);
    fireEvent.pointerMove(element, { pointerId: 1, clientX: 100, clientY: 0 });
    expect(rounded()).toEqual([0.66, 0, 0, 1]);
    expect(labels()).toHaveLength(before + 1);
    fireEvent.pointerUp(element, { pointerId: 1 });
    fireEvent.pointerMove(element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    });
    expect(rounded()).toEqual([0.66, 0, 0, 1]);
    fireEvent.pointerDown(element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    });
    expect(labels()).toHaveLength(before + 2);
  });

  it('ends a drag the browser cancels', () => {
    const { element, rounded } = wheel();
    fireEvent.pointerDown(element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    });
    fireEvent.pointerCancel(element, { pointerId: 1 });
    fireEvent.pointerMove(element, { pointerId: 1, clientX: 100, clientY: 0 });
    expect(rounded()).toEqual([0.33, 0.66, 0, 1]);
  });

  it('changes nothing while the wheel has no size', () => {
    const { element, labels } = wheel(0);
    const before = labels().length;
    fireEvent.pointerDown(element, {
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    });
    fireEvent.pointerMove(element, { pointerId: 1, clientX: 100, clientY: 0 });
    expect(labels()).toHaveLength(before);
  });
});
