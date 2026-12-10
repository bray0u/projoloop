import { gradientOf } from '../../domain/test-sources';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setGradientParameter, setLayerSetting } from '../../domain/edits';
import { addEffect } from '../../domain/effect-edits';
import type {
  EffectId,
  LayerId,
  Project,
  SceneId,
  SourceId,
} from '../../domain/project';
import { addScene, duplicateLayer } from '../../domain/scene-edits';
import { sequentialIds } from '../../domain/test-ids';
import {
  inspectorTab,
  layerLine,
  newProject,
  openTab,
  renderScene,
} from '../test-kit';

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(element: Element) {
    this.observed.push(element);
  }
  disconnect() {
    this.disconnected = true;
  }
  report(width: number, height: number) {
    this.callback(
      [{ contentRect: { width, height } } as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }
}

const project = newProject();
const scene = project.scenes[0]!;
const layer = scene.layers[0]!;

beforeEach(() => {
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('devicePixelRatio', 2);
});

const hierarchy = () => screen.getByRole('navigation', { name: 'Layers' });
const preview = () =>
  within(document.querySelector<HTMLElement>('.scene-side')!);
const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const chip = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Scenes' })).getByRole('tab', {
    name,
  });

describe('SceneView', () => {
  it('shows the scene in the bar, marked current, and its layer with its source on one line', () => {
    renderScene({ project });
    expect(chip('Scene 1')).toHaveAttribute('aria-selected', 'true');
    expect(layerLine('Layer 1')).toHaveAccessibleName('Layer 1, Gradient');
    expect(layerLine('Layer 1')).toHaveTextContent('Layer 1 - Gradient');
    expect(layerLine('Layer 1')).toHaveAttribute(
      'data-tip',
      'Layer 1 - Gradient',
    );
    expect(
      within(hierarchy()).getAllByRole('button', { name: /Gradient/ }),
    ).toHaveLength(1);
    expect(within(hierarchy()).queryByText('Scene 1')).toBeNull();
  });

  it('marks only the shown scene as current', () => {
    const two: Project = {
      ...project,
      scenes: [scene, { ...scene, name: 'Scene 2', id: layer.id as never }],
    };
    renderScene({ project: two });
    expect(chip('Scene 2')).toHaveAttribute('aria-selected', 'false');
  });

  it('shows the scene of a selected layer, beside a layer with an effect', () => {
    const { store, session } = renderScene();
    const first = store.getState().project.scenes[0]!.layers[0]!;
    const id = (n: number) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    act(() => {
      store.commit(
        addEffect(first.id, 'color.adjustment', id(0xe1) as EffectId),
      );
      store.commit(
        addScene({
          scene: id(0xe2) as SceneId,
          layer: id(0xe3) as LayerId,
          source: id(0xe4) as SourceId,
        }),
      );
      session.select({ kind: 'layer', id: id(0xe3) as LayerId });
    });
    expect(chip('Scene 2')).toHaveAttribute('aria-selected', 'true');
  });

  it('lists the topmost layer first', () => {
    const stacked: Project = {
      ...project,
      scenes: [
        {
          ...scene,
          layers: [
            { ...layer, name: 'Bottom' },
            { ...layer, name: 'Top', id: scene.id as never },
          ],
        },
      ],
    };
    renderScene({ project: stacked });
    const names = within(hierarchy())
      .getAllByRole('button', { name: /^(Top|Bottom), / })
      .map((item) => item.textContent);
    expect(names).toEqual(['Top - Gradient', 'Bottom - Gradient']);
  });

  it('shows nothing for a project without a scene', () => {
    const { container } = renderScene({ project: { ...project, scenes: [] } });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('selection', () => {
  it('shows the whole scene’s Timeline when nothing is selected, with no tabs', () => {
    renderScene({ project });
    expect(
      within(inspector()).getByRole('heading', {
        level: 2,
        name: 'Timeline of Scene 1',
      }),
    ).toBeVisible();
    expect(within(inspector()).queryByRole('tab')).toBeNull();
    expect(layerLine('Layer 1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('clicking a layer’s line selects the layer: its settings on the Layer tab, its source’s on the Source tab', () => {
    renderScene({ project });
    fireEvent.click(layerLine('Layer 1'));
    expect(layerLine('Layer 1')).toHaveAttribute('aria-pressed', 'true');
    const tabs = within(inspector())
      .getAllByRole('tab')
      .map((tab) => tab.textContent);
    expect(tabs).toEqual(['Layer', 'Source', 'Mask', 'Timeline']);
    expect(inspectorTab('Layer')).toHaveAttribute('aria-selected', 'true');
    const headings = () =>
      within(inspector())
        .queryAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent);
    expect(headings()).toEqual(['Layer 1']);
    expect(
      within(inspector()).getByRole('textbox', { name: 'Opacity (%)' }),
    ).toBeVisible();
    expect(within(inspector()).queryByLabelText('Type')).toBeNull();
    openTab('Source');
    expect(inspectorTab('Source')).toHaveAttribute('aria-selected', 'true');
    expect(headings()).toEqual(['Layer 1']);
    expect(within(inspector()).getByLabelText('Type')).toBeVisible();
    expect(
      within(inspector()).queryByRole('textbox', { name: 'Opacity (%)' }),
    ).toBeNull();
    expect(within(inspector()).queryByText('Nothing selected')).toBeNull();
  });

  it('keeps the open tab from one layer or effect to the next; Layer and Source become Effect, and back', () => {
    const stacked: Project = {
      ...project,
      scenes: [
        {
          ...scene,
          layers: [
            { ...layer, name: 'Bottom' },
            {
              ...layer,
              name: 'Top',
              id: '00000000-0000-4000-8000-0000000000a1' as LayerId,
              source: {
                ...layer.source,
                id: '00000000-0000-4000-8000-0000000000a2' as SourceId,
              },
            },
          ],
        },
      ],
    };
    const { store } = renderScene({ project: stacked });
    act(() => {
      store.commit(
        addEffect(
          layer.id,
          'color.adjustment',
          '00000000-0000-4000-8000-0000000000f1' as EffectId,
        ),
      );
    });
    const effectRow = () =>
      within(hierarchy())
        .getByRole('list', { name: 'Effects of Bottom' })
        .querySelector<HTMLElement>('button.row')!;
    const open = () =>
      within(inspector())
        .getAllByRole('tab')
        .find((tab) => tab.getAttribute('aria-selected') === 'true')
        ?.textContent;
    fireEvent.click(layerLine('Top'));
    openTab('Source');
    fireEvent.click(layerLine('Bottom'));
    expect(open()).toBe('Source');
    fireEvent.click(effectRow());
    expect(open()).toBe('Effect');
    fireEvent.click(layerLine('Top'));
    expect(open()).toBe('Layer');
    for (const kept of ['Mask', 'Timeline']) {
      openTab(kept);
      fireEvent.click(effectRow());
      expect(open()).toBe(kept);
      fireEvent.click(layerLine('Top'));
      expect(open()).toBe(kept);
    }
    act(() => {
      fireEvent.click(chip('Scene 1'));
    });
    fireEvent.click(layerLine('Bottom'));
    expect(open()).toBe('Timeline');
    act(() => {
      store.commit(duplicateLayer(layer.id, sequentialIds(700)));
    });
    expect(open()).toBe('Layer');
  });

  it('selects the right one of two layers', () => {
    const stacked: Project = {
      ...project,
      scenes: [
        {
          ...scene,
          layers: [
            { ...layer, name: 'Bottom' },
            {
              ...layer,
              name: 'Top',
              id: scene.id as never,
              source: { ...layer.source, id: project.projectId as never },
              opacity: 0.25,
            },
          ],
        },
      ],
    };
    renderScene({ project: stacked });
    fireEvent.click(layerLine('Top'));
    expect(layerLine('Top')).toHaveAttribute('aria-pressed', 'true');
    expect(layerLine('Bottom')).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(inspector()).getByRole('textbox', { name: 'Opacity (%)' }),
    ).toHaveValue('25');
    expect(
      within(inspector()).getByRole('heading', { name: 'Top' }),
    ).toBeVisible();
  });

  it('is not a project edit: no Undo entry and no new picture', () => {
    const { store, calls } = renderScene({ project });
    fireEvent.click(layerLine('Layer 1'));
    expect(store.getState().revision).toBe(0);
    expect(calls.shown).toHaveLength(1);
  });

  it('shows the whole scene’s Timeline when the selected item is not in the project', () => {
    const { session } = renderScene({ project });
    act(() => {
      session.select({ kind: 'layer', id: scene.id as never });
    });
    expect(
      within(inspector()).getByRole('heading', { name: 'Timeline of Scene 1' }),
    ).toBeVisible();
    act(() => {
      session.select({
        kind: 'effect',
        id: scene.id as never,
        layerId: scene.id as never,
      });
    });
    expect(
      within(inspector()).getByRole('heading', { name: 'Timeline of Scene 1' }),
    ).toBeVisible();
  });
});

describe('the preview', () => {
  it('hands its canvas and the scene snapshot to the render client', () => {
    const { calls } = renderScene({ project });
    const canvas = screen.getByRole('img', { name: 'Preview of Scene 1' });
    expect(calls.attached).toEqual([canvas]);
    expect(calls.shown).toEqual([
      {
        key: scene.id,
        sceneId: scene.id,
        extent: { width: 1920, height: 1080 },
        layers: [
          {
            id: layer.id,
            opacity: 1,
            blend: 'normal',
            fit: 'fill',
            source: layer.source,
            effects: [],
            masks: [],
            visible: true,
          },
        ],
        effects: [],
      },
    ]);
  });

  it('follows every committed edit, Undo, and Redo', () => {
    const { store, calls } = renderScene({ project });
    const angles = () =>
      calls.shown.map((shown) => gradientOf(shown.layers[0]?.source).angle);
    act(() => {
      store.commit(setGradientParameter(layer.source.id, 'angle', 90));
    });
    act(() => {
      store.undo();
    });
    act(() => {
      store.redo();
    });
    expect(angles()).toEqual([0, 90, 0, 90]);
    act(() => {
      store.commit(setLayerSetting(layer.id, 'visible', false));
    });
    expect(calls.shown.at(-1)?.layers.map((entry) => entry.visible)).toEqual([
      false,
    ]);
  });

  const observing = (element: Element) =>
    FakeResizeObserver.instances.find((observer) =>
      observer.observed.includes(element),
    )!;

  it('fills the preview area at the shape of the scene frame', () => {
    renderScene({ project });
    const canvas = screen.getByRole('img', { name: 'Preview of Scene 1' });
    const area = observing(canvas.closest('.preview')!);
    act(() => {
      area.report(1000, 1000);
    });
    expect([canvas.style.width, canvas.style.height]).toEqual([
      '1000px',
      '562.5px',
    ]);
    act(() => {
      area.report(1920, 540);
    });
    expect([canvas.style.width, canvas.style.height]).toEqual([
      '960px',
      '540px',
    ]);
  });

  it('reports its on-screen size in device pixels', () => {
    const { calls } = renderScene({ project });
    const observer = observing(
      screen.getByRole('img', { name: 'Preview of Scene 1' }),
    );
    observer.report(400.2, 225.4);
    observer.report(0, 0.1);
    expect(calls.sizes).toEqual([
      [800, 451],
      [1, 1],
    ]);
  });

  it('ignores a size report without an entry', () => {
    const { calls } = renderScene({ project });
    const observer = observing(
      screen.getByRole('img', { name: 'Preview of Scene 1' }),
    );
    observer.callback([], observer as unknown as ResizeObserver);
    expect(calls.sizes).toEqual([]);
  });

  it('says it is checking until the renderer answers', () => {
    renderScene({ project });
    expect(preview().getByRole('status')).toHaveTextContent(/^Checking…$/);
  });

  it('says nothing over the picture once the renderer is ready', () => {
    const { report } = renderScene({ project });
    report({ state: 'ready' });
    expect(preview().queryByRole('status')).not.toBeInTheDocument();
  });

  it('reports missing WebGPU as unavailable on this runtime', () => {
    const { report } = renderScene({ project });
    report({ state: 'unavailable' });
    expect(preview().getByRole('status')).toHaveTextContent(
      /^Unavailable on this runtimeProjoloop needs WebGPU to draw\.$/,
    );
  });

  it('shows why the preview failed', () => {
    const { report } = renderScene({ project });
    report({ state: 'failed', detail: 'GPU device lost: reset' });
    expect(preview().getByRole('status')).toHaveTextContent(
      /^Preview failedGPU device lost: reset$/,
    );
  });

  it('stops listening and observing when it goes away', () => {
    const { calls, unmount } = renderScene({ project });
    expect(calls.listening).toBe(1);
    unmount();
    expect(calls.listening).toBe(0);
    expect(
      FakeResizeObserver.instances.every((observer) => observer.disconnected),
    ).toBe(true);
  });
});
