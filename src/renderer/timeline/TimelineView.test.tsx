import { timelineShown } from '../app/session-store';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addLayer } from '../../domain/edits';
import { addSurface, setSurfaceScene } from '../../domain/map-edits';
import { addScene } from '../../domain/scene-edits';
import {
  groupAction,
  layerLine,
  renderScene,
  chooseIn,
  lineNames,
  realClick,
} from '../test-kit';
import { LANE_ROW, NOTHING } from './timeline-selection';
import { zoomFocus } from './TimelineView';
import { changePoints, setCycle } from '../../domain/timeline-edits';
import { MAX_CYCLE_BEATS } from '../../domain/timeline';

const PX_PER_BEAT = 40;
const LOOP_START_PX = 640;
const xOfBeat = (beat: number) => LOOP_START_PX + beat * PX_PER_BEAT;
const LANE_MIDDLE_Y = LANE_ROW / 2;

function clickAt(element: Element, at: { clientX: number; clientY: number }) {
  fireEvent.pointerDown(element, { button: 0, pointerId: 9, ...at });
  fireEvent.pointerUp(element, { pointerId: 9, ...at });
}

function realDoubleClick(
  row: Element,
  at: { clientX: number; clientY: number },
) {
  for (const pointerId of [7, 8]) {
    fireEvent.pointerDown(row, { button: 0, pointerId, ...at });
    fireEvent.pointerUp(row, { pointerId, ...at });
  }
}

function openTimeline(options: Parameters<typeof renderScene>[0] = {}) {
  const kit = renderScene(options);
  act(() => {
    kit.store.commit(setCycle(kit.store.getState().project.scenes[0]!.id, 16));
  });
  if ((options.select ?? 'nothing') !== 'nothing') {
    fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
  }
  const project = () => kit.store.getState().project;
  const lanes = () => project().scenes[0]!.timeline.lanes;
  const canvas = () => screen.getByRole('group', { name: 'Timeline canvas' });
  const inspector = () =>
    screen.getByRole('region', { name: 'Timeline inspector' });
  const add = () => screen.getByRole('region', { name: 'Add a setting' });
  const search = () =>
    within(add()).getByRole('textbox', { name: 'Search settings' });
  const settingLine = (name: string) => {
    const line = within(add())
      .getAllByRole('button')
      .find(
        (entry) => entry.querySelector('.setting-name')?.textContent === name,
      );
    if (!line) throw new Error(`No setting "${name}" to add.`);
    return line;
  };
  const addSetting = (name: string) => {
    fireEvent.click(settingLine(name));
  };
  const addOpacity = () => {
    addSetting('Opacity (%)');
  };
  return {
    ...kit,
    project,
    lanes,
    canvas,
    inspector,
    add,
    search,
    settingLine,
    addSetting,
    addOpacity,
  };
}

const field = (scope: HTMLElement, label: string) =>
  within(scope).getByRole('textbox', { name: label });

const typeInto = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

const HINTS = [
  'Click a lane: add a point',
  'Ctrl+drag: copy',
  'Shift+drag: lock time or value',
  'Alt+drag: no snap',
  'Right-click: delete',
];

const status = () =>
  document.querySelector<HTMLElement>('.timeline-view > [role=status]')!;

const tab = (name: string) => screen.getByRole('tab', { name });

const layerTimeline = (name: string) => {
  fireEvent.click(layerLine(name));
  fireEvent.click(tab('Timeline'));
};

describe('the Timeline tab', () => {
  it('comes after the part’s own tabs, and is lit while the part has lanes', () => {
    renderScene({ select: 'layer' });
    const names = within(
      screen.getByRole('complementary', { name: 'Inspector' }),
    )
      .getAllByRole('tab')
      .map((entry) => entry.textContent);
    expect(names).toEqual(['Layer', 'Source', 'Mask', 'Timeline']);
    expect(tab('Timeline')).not.toHaveClass('tab-set');
    expect(tab('Timeline')).not.toHaveAttribute('data-tip');
    realClick(tab('Timeline'));
    expect(tab('Timeline')).toHaveAttribute('aria-selected', 'true');
    const timeline = screen.getByRole('region', {
      name: 'Timeline of Scene 1',
    });
    expect(timeline.closest('[role=tabpanel]')).not.toBeNull();
    expect(tab('Timeline')).toHaveFocus();
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Add a setting' }))
        .getAllByRole('button')
        .find(
          (line) =>
            line.querySelector('.setting-name')?.textContent === 'Opacity (%)',
        )!,
    );
    expect(tab('Timeline')).toHaveClass('tab-set');
    expect(tab('Timeline')).toHaveAttribute('data-tip', 'On the timeline');
  });

  it('keeps the Layers panel and the one preview canvas across the tabs', async () => {
    const { calls } = renderScene({ select: 'layer' });
    const layers = screen.getByRole('navigation', { name: 'Layers' });
    const canvas = document.querySelector('.scene-preview canvas');
    expect(canvas).not.toBeNull();
    for (const name of ['Timeline', 'Layer', 'Timeline']) {
      fireEvent.click(tab(name));
      expect(screen.getByRole('navigation', { name: 'Layers' })).toBe(layers);
      expect(document.querySelector('.scene-preview canvas')).toBe(canvas);
    }
    await act(async () => {
      await Promise.resolve();
    });
    expect(calls.attached).toHaveLength(1);
    expect(calls.released).toBe(0);
  });

  it('puts the point inspector above the preview in place of Audio, nothing else', () => {
    renderScene({ select: 'layer' });
    const inspector = () =>
      screen.queryByRole('complementary', { name: 'Inspector' });
    const audio = () => screen.queryByRole('region', { name: 'Audio' });
    const points = () =>
      screen.queryByRole('region', { name: 'Timeline inspector' });
    expect(audio()).not.toBeNull();
    expect(points()).toBeNull();
    fireEvent.click(tab('Timeline'));
    expect(inspector()).not.toBeNull();
    expect(audio()).toBeNull();
    expect(points()).toBeInTheDocument();
    expect(points()!.closest('.scene-side')).toBeInTheDocument();
    expect(
      screen
        .getByRole('region', { name: 'Timeline of Scene 1' })
        .closest('.scene-side'),
    ).toBeNull();
    fireEvent.click(tab('Layer'));
    expect(inspector()).not.toBeNull();
    expect(audio()).not.toBeNull();
    expect(points()).toBeNull();
  });
});

describe('where zooming centers', () => {
  it('is the first selected point, at beat 1 too, else the preview cursor', () => {
    const { addOpacity, project } = openTimeline();
    addOpacity();
    const scene = project().scenes[0]!;
    const point = scene.timeline.lanes[0]!.points[0];
    expect(point.beat).toBe(0);
    expect(zoomFocus(scene, NOTHING, 5)).toBe(5);
    expect(zoomFocus(scene, NOTHING, undefined)).toBeUndefined();
    const selected = {
      kind: 'points',
      ids: new Set([point.id]),
      anchor: point.id,
    } as const;
    expect(zoomFocus(scene, selected, 5)).toBe(0);
    const gone = { kind: 'points', ids: new Set(['gone']) } as never;
    expect(zoomFocus(scene, gone, 5)).toBe(5);
  });
});

describe('the lanes’ room', () => {
  const room = () =>
    document.querySelector<HTMLElement>('.timeline-body')!.style.minHeight;

  it('keeps one lane of height when empty, and up to three lanes', () => {
    const { addSetting } = openTimeline();
    expect(room()).toBe(`${String(LANE_ROW)}px`);
    addSetting('Opacity (%)');
    expect(room()).toBe(`${String(LANE_ROW)}px`);
    addSetting('Visible');
    expect(room()).toBe(`${String(2 * LANE_ROW)}px`);
    addSetting('Blend');
    addSetting('Angle (°)');
    expect(room()).toBe(`${String(3 * LANE_ROW)}px`);
  });

  it('brings a lane chosen under the lanes into view', () => {
    const into = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => undefined);
    try {
      const { addSetting } = openTimeline();
      into.mockClear();
      addSetting('Opacity (%)');
      expect(into).toHaveBeenCalledWith({ block: 'nearest' });
      expect(into.mock.contexts.at(-1)).toHaveClass('lane-name', 'focused');
    } finally {
      into.mockRestore();
    }
  });
});

describe('the scene shown', () => {
  const shown = () =>
    screen
      .getByRole('region', { name: /^Timeline of / })
      .getAttribute('aria-label');

  it('is the one that holds the selection, else the one chosen, else the first', () => {
    const { store, session, project } = openTimeline();
    act(() => {
      store.commit(
        addScene({
          scene: '00000000-0000-4000-8000-0000000008a1' as never,
          layer: '00000000-0000-4000-8000-0000000008a2' as never,
          source: '00000000-0000-4000-8000-0000000008a3' as never,
        }),
      );
    });
    const [first, second] = project().scenes;
    act(() => {
      session.selectScene(first!.id);
    });
    expect(shown()).toBe('Timeline of Scene 1');
    act(() => {
      session.select({
        kind: 'layer',
        id: second!.layers[0]!.id,
        tab: 'timeline',
      });
    });
    expect(shown()).toBe('Timeline of Scene 2');
    act(() => {
      session.select({
        kind: 'layer',
        id: first!.layers[0]!.id,
        tab: 'timeline',
      });
    });
    expect(shown()).toBe('Timeline of Scene 1');
    act(() => {
      session.selectScene(second!.id);
    });
    expect(shown()).toBe('Timeline of Scene 2');
    act(() => {
      session.selectScene(first!.id);
    });
    expect(shown()).toBe('Timeline of Scene 1');
  });
});

describe('the lanes', () => {
  it('start empty: a line says so, and no scene select or beat clock line shows', () => {
    openTimeline();
    expect(
      screen.getByText('No setting changes over time yet.'),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('.lane-name')).toHaveLength(0);
    expect(screen.queryByRole('combobox', { name: 'Scene' })).toBeNull();
    expect(screen.queryByText(/BPM$/)).toBeNull();
    expect(
      screen.queryByText(
        'Edits change this scene on every surface that shows it.',
      ),
    ).toBeNull();
    expect(screen.getByText(HINTS[0]!)).toBeInTheDocument();
  });

  it('show only the settings that have points, each with its owner and its color', () => {
    const { addSetting } = openTimeline();
    addSetting('Angle (°)');
    addSetting('Opacity (%)');
    const names = [...document.querySelectorAll('.lane-name')];
    expect(names.map((name) => name.textContent)).toEqual([
      expect.stringContaining('Layer 1Opacity (%)'),
      expect.stringContaining('Layer 1 · GradientAngle (°)'),
    ]);
    expect(names[0]).toHaveClass('ink-1');
    expect(names[1]).toHaveClass('ink-2');
    const rows = document.querySelectorAll('.timeline-row');
    expect(rows[0]).toHaveClass('ink-1');
    expect(rows[1]).toHaveClass('ink-2');
    expect(screen.queryByText('No setting changes over time yet.')).toBeNull();
  });
});

describe('Add a setting', () => {
  it('lists the scene’s settings with where each is, and searches name and path', () => {
    const { add, search, settingLine } = openTimeline();
    expect(search()).toHaveAttribute('placeholder', 'Search in Scene 1…');
    expect(settingLine('Opacity (%)')).toHaveTextContent('Layer 1');
    expect(settingLine('Angle (°)')).toHaveTextContent('Layer 1 · Gradient');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(add().querySelector('.setting-list')).not.toBeNull();
    fireEvent.change(search(), { target: { value: 'gradient' } });
    expect(
      [...add().querySelectorAll('.setting-name')].map(
        (name) => name.textContent,
      ),
    ).not.toContain('Opacity (%)');
    expect(settingLine('Angle (°)')).toBeVisible();
    fireEvent.change(search(), { target: { value: 'gradient angle' } });
    expect(add().querySelectorAll('.setting-name')).toHaveLength(1);
    fireEvent.change(search(), { target: { value: 'zzz' } });
    expect(add()).toHaveTextContent('No setting matches “zzz”.');
    expect(within(add()).queryAllByRole('button')).toEqual([]);
  });

  it('says no lane was added when the edit is refused', () => {
    const { lanes, addOpacity, store } = openTimeline();
    store.setGuard(() => 'Locked');
    addOpacity();
    expect(lanes()).toEqual([]);
    expect(status()).not.toHaveTextContent('added to the timeline');
  });

  it('adds the lane with a first point at beat 1 holding the value now, selected', () => {
    const { lanes, addOpacity, canvas, inspector, store } = openTimeline();
    const undo = store.getState().undoStack.length;
    addOpacity();
    expect(lanes()).toHaveLength(1);
    expect(lanes()[0]!.points).toHaveLength(1);
    expect(lanes()[0]!.points[0]).toMatchObject({
      beat: 0,
      value: 1,
      shape: 'linear',
    });
    expect(store.getState().undoStack.length).toBe(undo + 1);
    expect(canvas()).toHaveFocus();
    expect(status()).toHaveTextContent(
      'Layer 1 · Opacity (%) added to the timeline.',
    );
    expect(
      screen.getByRole('button', {
        name: 'Control point · Layer 1 · Opacity (%) · beat 1 · 100',
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(inspector()).getByRole('heading', { name: 'Point at beat 1' }),
    ).toBeInTheDocument();
  });

  it('lists the settings on the timeline last, in amber, after a line', () => {
    const { add, addSetting, settingLine } = openTimeline();
    const order = () =>
      [...add().querySelectorAll('.setting-name')].map(
        (name) => name.textContent,
      );
    const before = order();
    addSetting('Angle (°)');
    addSetting('Opacity (%)');
    const after = order();
    expect(after.slice(-2)).toEqual(
      before.filter((name) => name === 'Opacity (%)' || name === 'Angle (°)'),
    );
    expect(after.slice(0, -2)).toEqual(
      before.filter((name) => name !== 'Opacity (%)' && name !== 'Angle (°)'),
    );
    expect(settingLine('Opacity (%)')).toHaveClass('on');
    expect(settingLine('Blend')).not.toHaveClass('on');
    const items = [...add().querySelectorAll('.setting-list li')];
    expect(items.at(-3)).toHaveAttribute('role', 'separator');
    fireEvent.change(screen.getByRole('textbox', { name: /Search/ }), {
      target: { value: 'opacity' },
    });
    expect(add().querySelector('[role="separator"]')).toBeNull();
  });

  it('keeps a setting on the timeline in the list, marked; choosing it shows its lane', () => {
    const { lanes, addSetting, settingLine, canvas, store } = openTimeline();
    const marked = (name: string) =>
      within(settingLine(name)).queryByRole('img', { name: 'On the timeline' });
    expect(marked('Opacity (%)')).toBeNull();
    addSetting('Opacity (%)');
    addSetting('Angle (°)');
    expect(marked('Opacity (%)')).not.toBeNull();
    expect(marked('Blend')).toBeNull();
    const names = () => [...document.querySelectorAll('.lane-name')];
    expect(names()[1]).toHaveClass('focused');
    const undo = store.getState().undoStack.length;
    settingLine('Opacity (%)').focus();
    addSetting('Opacity (%)');
    expect(lanes()).toHaveLength(2);
    expect(lanes()[0]!.points).toHaveLength(1);
    expect(store.getState().undoStack.length).toBe(undo);
    expect(names()[0]).toHaveClass('focused');
    expect(canvas()).toHaveFocus();
  });

  it('adds the first match with Enter in the search, and clears it with Escape', () => {
    const { lanes, search, add } = openTimeline();
    fireEvent.change(search(), { target: { value: 'angle' } });
    fireEvent.keyDown(search(), { key: 'Enter' });
    expect(lanes().map((lane) => lane.target.key)).toEqual(['angle']);
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(search()).toHaveValue('');
    fireEvent.change(search(), { target: { value: 'op' } });
    fireEvent.keyDown(search(), { key: 'a' });
    expect(search()).toHaveValue('op');
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(search()).toHaveValue('');
    expect(add()).toHaveAttribute('tabindex', '-1');
    expect(search()).not.toHaveAttribute('data-uncommitted');
    fireEvent.change(search(), { target: { value: 'zzz' } });
    expect(search()).toHaveAttribute('data-uncommitted');
    fireEvent.keyDown(search(), { key: 'Enter' });
    expect(lanes()).toHaveLength(1);
  });
});

describe('the part selected in Layers', () => {
  const laneNames = () =>
    [...document.querySelectorAll('.lane-name')].map(
      (name) => name.textContent,
    );

  it('limits the lanes and the settings to add to that layer, source and masks included', () => {
    const { addSetting, search, add, settingLine } = openTimeline();
    addSetting('Opacity (%)');
    addSetting('Angle (°)');
    expect(laneNames()).toHaveLength(2);
    layerTimeline('Layer 1');
    expect(search()).toHaveAttribute('placeholder', 'Search in Layer 1…');
    expect(laneNames()).toHaveLength(2);
    expect(
      settingLine('Opacity (%)').querySelector('.setting-path'),
    ).toHaveTextContent('');
    expect(settingLine('Angle (°)')).toHaveTextContent('Source');
    expect(add()).not.toHaveTextContent('Layer 1 ·');
  });

  it('shows the whole scene again after a click on the Layers panel’s empty space', () => {
    const { addSetting, search, session, project } = openTimeline();
    addSetting('Opacity (%)');
    fireEvent.click(layerLine('Layer 1'));
    expect(session.getState().selection?.kind).toBe('layer');
    const panel = screen.getByRole('navigation', { name: 'Layers' });
    fireEvent.click(within(panel).getByRole('heading', { name: 'Layers' }));
    expect(session.getState().selection?.kind).toBe('layer');
    fireEvent.click(panel);
    expect(session.getState().selection).toBeUndefined();
    expect(session.getState().sceneId).toBe(project().scenes[0]!.id);
    fireEvent.click(layerLine('Layer 1'));
    fireEvent.click(panel.querySelector('.layer-tree')!);
    expect(session.getState().selection).toBeUndefined();
    expect(search()).toHaveAttribute('placeholder', 'Search in Scene 1…');
    expect(laneNames()).toHaveLength(1);
  });

  it('keeps the selected points of a lane still shown', () => {
    const { addOpacity, inspector } = openTimeline();
    addOpacity();
    layerTimeline('Layer 1');
    expect(
      within(inspector()).getByRole('heading', { name: 'Point at beat 1' }),
    ).toBeInTheDocument();
  });

  const addSecondLayer = (kit: ReturnType<typeof openTimeline>) => {
    const scene = kit.project().scenes[0]!;
    act(() => {
      kit.store.commit(
        addLayer(scene.id, '00000000-0000-4000-8000-0000000007a1' as never, {
          ...scene.layers[0]!.source,
          id: '00000000-0000-4000-8000-0000000007a2' as never,
        }),
      );
    });
  };

  it('shows no lane of another layer, and drops the points selected there for good', () => {
    const kit = openTimeline();
    kit.addOpacity();
    addSecondLayer(kit);
    layerTimeline('Layer 2');
    expect(laneNames()).toEqual([]);
    expect(
      screen.getByText('No setting changes over time yet.'),
    ).toBeInTheDocument();
    expect(kit.inspector()).toHaveTextContent('Click a lane');
    expect(kit.lanes()).toHaveLength(1);
    layerTimeline('Layer 1');
    expect(laneNames()).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: /^Control point/ }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('still refuses a shorter loop for a point on a lane not shown', () => {
    const kit = openTimeline();
    kit.addOpacity();
    for (let beat = 0; beat < 6; beat++) {
      fireEvent.keyDown(kit.canvas(), {
        key: 'ArrowRight',
        altKey: true,
        shiftKey: true,
      });
    }
    addSecondLayer(kit);
    layerTimeline('Layer 2');
    fireEvent.click(screen.getByRole('button', { name: '1 bar · 4 beats' }));
    expect(kit.project().scenes[0]!.timeline.cycleBeats).toBe(16);
    expect(
      within(screen.getByRole('group', { name: 'Timeline tools' })).getByRole(
        'alert',
      ),
    ).toHaveTextContent('Layer 1 · Opacity (%) at beat 7');
  });

  it('starts its toolbar with Loop, and has the zoom buttons beside the time slider', () => {
    openTimeline();
    const toolbar = screen.getByRole('group', { name: 'Timeline tools' });
    expect(toolbar.firstElementChild).toHaveTextContent(/^Loop/);
    expect(toolbar.querySelector('svg:not(button svg)')).toBeNull();
    const zoom = screen.getByRole('group', { name: 'Zoom' });
    expect(toolbar).not.toContainElement(zoom);
    expect(zoom.nextElementSibling).toBe(
      screen.getByRole('slider', { name: 'Scroll through time' }),
    );
  });

  it('stays the selection on the part’s other tabs', () => {
    const { session } = openTimeline();
    layerTimeline('Layer 1');
    fireEvent.click(tab('Layer'));
    expect(session.getState().selection?.kind).toBe('layer');
    expect(
      screen.getByRole('complementary', { name: 'Inspector' }),
    ).toBeInTheDocument();
  });
});

describe('a lane’s actions', () => {
  const action = (name: string) =>
    groupAction(document.body, 'Actions for Layer 1 · Opacity (%)', name);

  it('remove it from the timeline without asking, as one Undo step', () => {
    const { lanes, addOpacity, canvas, search, store } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    expect(lanes()[0]!.points).toHaveLength(2);
    const undo = store.getState().undoStack.length;
    fireEvent.click(action('Remove from timeline'));
    expect(lanes()).toEqual([]);
    expect(store.getState().undoStack.length).toBe(undo + 1);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.lane.remove',
    );
    expect(search()).toHaveFocus();
    expect(status()).toHaveTextContent(
      'Layer 1 · Opacity (%) removed from the timeline.',
    );
    act(() => {
      store.undo();
    });
    expect(lanes()[0]!.points).toHaveLength(2);
  });

  it('go to the setting: its owner, on its tab, with the focus on its row', () => {
    const { addSetting, session } = openTimeline();
    addSetting('Angle (°)');
    fireEvent.click(
      groupAction(
        document.body,
        'Actions for Layer 1 · Gradient · Angle (°)',
        'Go to inspector',
      ),
    );
    expect(timelineShown(session.getState())).toBe(false);
    expect(screen.getByRole('tab', { name: 'Source' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(session.getState().selection?.kind).toBe('layer');
    expect(layerLine('Layer 1')).toHaveFocus();
    expect(
      screen.getByRole('button', {
        name: 'Timeline drives Angle (°): open it there',
      }),
    ).toHaveClass('on');
  });

  it('go to a layer’s own setting on the layer', () => {
    const { addOpacity, session } = openTimeline();
    addOpacity();
    fireEvent.click(action('Go to inspector'));
    expect(session.getState().selection?.kind).toBe('layer');
    expect(layerLine('Layer 1')).toHaveFocus();
  });
});

describe('copy and paste', () => {
  const OPACITY = 'Layer 1 · Opacity (%)';
  const ANGLE = 'Layer 1 · Gradient · Angle (°)';
  const laneName = (name: string) => screen.getByRole('button', { name });
  const ctrl = (element: Element, key: string) =>
    fireEvent.keyDown(element, { key, ctrlKey: true });
  const pressed = () =>
    screen
      .getAllByRole('button', { name: /^Control point/ })
      .filter((point) => point.getAttribute('aria-pressed') === 'true');
  function twoLanes() {
    const kit = openTimeline();
    kit.addOpacity();
    fireEvent.keyDown(kit.canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(kit.canvas(), { key: 'Enter' });
    kit.addSetting('Angle (°)');
    act(() => {
      kit.session.inspect(undefined);
    });
    return kit;
  }

  it('a click on a lane’s name selects all its points and focuses it; Ctrl+click adds', () => {
    twoLanes();
    fireEvent.click(laneName(OPACITY));
    expect(pressed()).toHaveLength(2);
    expect(laneName(OPACITY).closest('li')).toHaveClass('focused');
    fireEvent.click(laneName(ANGLE), { ctrlKey: true });
    expect(pressed()).toHaveLength(3);
    expect(laneName(ANGLE).closest('li')).toHaveClass('focused');
    fireEvent.click(laneName(ANGLE));
    expect(pressed()).toHaveLength(1);
  });

  it('a click on a name gives the canvas the keys: Delete removes the lane’s points', () => {
    const { canvas, lanes } = twoLanes();
    realClick(laneName(OPACITY));
    expect(canvas()).toHaveFocus();
    fireEvent.keyDown(canvas(), { key: 'Delete' });
    expect(lanes().map((lane) => lane.target.key)).toEqual(['angle']);
  });

  it('the name takes Enter and Space', () => {
    twoLanes();
    fireEvent.keyDown(laneName(OPACITY), { key: 'Enter' });
    expect(pressed()).toHaveLength(2);
    fireEvent.keyDown(laneName(ANGLE), { key: ' ' });
    expect(pressed()).toHaveLength(1);
    fireEvent.keyDown(laneName(OPACITY), { key: 'Enter', ctrlKey: true });
    expect(pressed()).toHaveLength(3);
  });

  it('Ctrl+C copies the points, Ctrl+V pastes them on the focused lane, selected, as one Undo step', () => {
    const { lanes, store } = twoLanes();
    fireEvent.click(laneName(OPACITY));
    ctrl(laneName(OPACITY), 'c');
    expect(status()).toHaveTextContent('2 control points copied.');
    fireEvent.click(laneName(ANGLE));
    const undo = store.getState().undoStack.length;
    ctrl(laneName(ANGLE), 'v');
    const angle = () => lanes().find((lane) => lane.target.key === 'angle')!;
    expect(angle().points.map((point) => point.beat)).toEqual([0, 0.25]);
    expect(store.getState().undoStack).toHaveLength(undo + 1);
    expect(status()).toHaveTextContent(`2 control points pasted on ${ANGLE}.`);
    expect(pressed()).toHaveLength(2);
    expect(
      pressed().every((point) =>
        point.getAttribute('aria-label')?.includes('Angle'),
      ),
    ).toBe(true);
    act(() => {
      store.undo();
    });
    expect(angle().points).toHaveLength(1);
  });

  it('pastes the first point on the preview cursor, and says what the loop’s end left out', () => {
    const { lanes, canvas, session, project } = twoLanes();
    fireEvent.click(laneName(OPACITY));
    ctrl(canvas(), 'c');
    fireEvent.click(laneName(ANGLE));
    act(() => {
      session.inspect({ sceneId: project().scenes[0]!.id, beat: 15.9 });
    });
    ctrl(canvas(), 'v');
    const angle = lanes().find((lane) => lane.target.key === 'angle')!;
    expect(angle.points.map((point) => point.beat)).toEqual([0, 15.9]);
    expect(status()).toHaveTextContent(
      `1 control point pasted on ${ANGLE}. 1 left out past the loop’s end.`,
    );
  });

  it('copies nothing from several lanes, and pastes nothing on another kind', () => {
    const { lanes, addSetting, canvas } = twoLanes();
    fireEvent.click(laneName(OPACITY));
    fireEvent.click(laneName(ANGLE), { ctrlKey: true });
    ctrl(canvas(), 'c');
    expect(status()).toHaveTextContent(
      'Nothing copied: select the points of one lane.',
    );
    ctrl(canvas(), 'v');
    expect(status()).toHaveTextContent('Nothing to paste.');
    fireEvent.click(laneName(OPACITY));
    ctrl(canvas(), 'c');
    addSetting('Visible');
    const before = lanes();
    ctrl(canvas(), 'v');
    expect(lanes()).toBe(before);
    expect(status()).toHaveTextContent(
      'Not pasted: Layer 1 · Visible takes other values.',
    );
  });

  it('Ctrl+A selects every point of the lanes shown', () => {
    const { canvas } = twoLanes();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    expect(ctrl(canvas(), 'a')).toBe(false);
    expect(pressed()).toHaveLength(3);
    fireEvent.keyDown(canvas(), { key: 'A', metaKey: true });
    expect(pressed()).toHaveLength(3);
  });

  it('Ctrl+X cuts the points of one lane as one Undo step; Ctrl+V pastes them', () => {
    const { lanes, store, canvas } = twoLanes();
    fireEvent.click(laneName(OPACITY));
    const undo = store.getState().undoStack.length;
    ctrl(canvas(), 'x');
    expect(lanes().map((lane) => lane.target.key)).toEqual(['angle']);
    expect(status()).toHaveTextContent('2 control points cut.');
    expect(store.getState().undoStack).toHaveLength(undo + 1);
    expect(store.getState().undoStack.at(-1)?.label).toBe('timeline.point.cut');
    expect(pressed()).toEqual([]);
    ctrl(canvas(), 'v');
    expect(lanes()[0]!.points.map((point) => point.beat)).toEqual([0, 0.25]);
  });

  it('Ctrl+X on one point says so', () => {
    const { lanes, canvas } = twoLanes();
    fireEvent.click(laneName(ANGLE));
    ctrl(canvas(), 'X');
    expect(status()).toHaveTextContent('1 control point cut.');
    expect(lanes().map((lane) => lane.target.key)).toEqual(['opacity']);
  });

  it('Ctrl+X removes nothing from several lanes, nor with nothing selected', () => {
    const { lanes, canvas, store } = twoLanes();
    fireEvent.click(laneName(OPACITY));
    fireEvent.click(laneName(ANGLE), { ctrlKey: true });
    const before = lanes();
    const undo = store.getState().undoStack.length;
    ctrl(canvas(), 'x');
    expect(lanes()).toBe(before);
    expect(status()).toHaveTextContent(
      'Nothing copied: select the points of one lane.',
    );
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    ctrl(canvas(), 'x');
    expect(lanes()).toBe(before);
    expect(store.getState().undoStack).toHaveLength(undo);
  });

  it('Ctrl+D copies the selection after itself, on each lane, selected, as one Undo step', () => {
    const { lanes, canvas, store } = twoLanes();
    const of = (key: string) =>
      lanes()
        .find((lane) => lane.target.key === key)!
        .points.map((point) => point.beat);
    expect(of('opacity')).toEqual([0, 0.25]);
    expect(
      within(screen.getByRole('group', { name: 'Snap' })).getByRole('button', {
        name: '1/4 beat',
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    ctrl(canvas(), 'a');
    const undo = store.getState().undoStack.length;
    expect(ctrl(canvas(), 'd')).toBe(false);
    expect(of('opacity')).toEqual([0, 0.25, 0.5, 0.75]);
    expect(of('angle')).toEqual([0, 0.5]);
    expect(pressed()).toHaveLength(3);
    expect(status()).toHaveTextContent('3 control points duplicated.');
    expect(store.getState().undoStack).toHaveLength(undo + 1);
    expect(store.getState().undoStack.at(-1)?.label).toBe(
      'timeline.point.duplicate',
    );
  });

  it('Ctrl+D puts one point a grid step later, and says what the loop’s end left out', () => {
    const { lanes, canvas, store, project } = twoLanes();
    fireEvent.click(laneName(ANGLE));
    ctrl(canvas(), 'd');
    expect(status()).toHaveTextContent('1 control point duplicated.');
    const angle = () => lanes().find((lane) => lane.target.key === 'angle')!;
    expect(angle().points.map((point) => point.beat)).toEqual([0, 0.25]);
    act(() => {
      store.commit(
        changePoints(project().scenes[0]!.id, 'timeline.point.move', [
          { id: angle().points[1]!.id, beat: 16 },
        ]),
      );
    });
    fireEvent.click(laneName(ANGLE));
    const before = lanes();
    ctrl(canvas(), 'd');
    expect(lanes()).toBe(before);
    expect(status()).toHaveTextContent(
      'Not duplicated: every copy falls past the loop’s end.',
    );
    act(() => {
      store.commit(
        changePoints(project().scenes[0]!.id, 'timeline.point.move', [
          { id: angle().points[1]!.id, beat: 8 },
        ]),
      );
    });
    fireEvent.click(laneName(ANGLE));
    ctrl(canvas(), 'd');
    expect(angle().points.map((point) => point.beat)).toEqual([0, 8, 8.25]);
    expect(status()).toHaveTextContent(
      '1 control point duplicated. 1 left out past the loop’s end.',
    );
  });

  it('says a refused Ctrl+D, and nothing of a duplicate', () => {
    const { canvas, store } = twoLanes();
    ctrl(canvas(), 'a');
    const refused = vi
      .spyOn(store, 'commit')
      .mockReturnValueOnce({ ok: false, reasons: ['No room.'] });
    ctrl(canvas(), 'd');
    refused.mockRestore();
    expect(status()).toHaveTextContent('Not applied: No room.');
    expect(pressed()).toHaveLength(3);
  });

  it('Ctrl+D with nothing selected does nothing', () => {
    const { lanes, canvas } = twoLanes();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    const before = lanes();
    ctrl(canvas(), 'd');
    expect(lanes()).toBe(before);
    expect(status()).not.toHaveTextContent('duplicated');
  });

  it('leaves Ctrl+X, Ctrl+D and Ctrl+A to a text field', () => {
    const { lanes, inspector } = twoLanes();
    fireEvent.click(laneName(ANGLE));
    const value = within(inspector()).getAllByRole('textbox')[0]!;
    const before = lanes();
    for (const key of ['x', 'd', 'a']) expect(ctrl(value, key)).toBe(true);
    expect(lanes()).toBe(before);
    expect(pressed()).toHaveLength(1);
  });

  it('leaves Ctrl+C and Ctrl+V to a text field', () => {
    const { lanes, inspector } = twoLanes();
    fireEvent.click(laneName(ANGLE));
    const value = within(inspector()).getAllByRole('textbox')[0]!;
    expect(ctrl(value, 'c')).toBe(true);
    expect(status()).not.toHaveTextContent('copied');
    ctrl(laneName(ANGLE), 'c');
    expect(status()).toHaveTextContent('1 control point copied.');
    const before = lanes();
    expect(ctrl(value, 'v')).toBe(true);
    expect(lanes()).toBe(before);
  });
});

describe('the point inspector', () => {
  it('says what to select while nothing is', () => {
    const { inspector } = openTimeline();
    const lines = [...inspector().querySelectorAll('.rows-tight > .hint')];
    expect(lines.map((line) => line.textContent)).toEqual(HINTS);
    expect(within(inspector()).queryByRole('button')).toBeNull();
  });

  it('takes a beat, a typed value, and the way to the next point', () => {
    const { lanes, addOpacity, inspector } = openTimeline();
    addOpacity();
    expect(inspector()).toHaveTextContent('Layer 1 · Opacity (%)');
    typeInto(field(inspector(), 'Value (%)'), '50');
    typeInto(field(inspector(), 'Beat'), '5');
    const shapes = within(inspector()).getByRole('group', {
      name: 'Way to the next point',
    });
    const buttons = within(shapes).getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Straight',
      'Jump',
      'Ease in',
      'Ease out',
      'Ease both',
    ]);
    expect(buttons.map((button) => button.getAttribute('data-tip'))).toEqual([
      'Straight',
      'Jump',
      'Ease in',
      'Ease out',
      'Ease both',
    ]);
    expect(buttons.map((button) => button.textContent)).toEqual([
      '',
      '',
      '',
      '',
      '',
    ]);
    const curves = buttons.map(
      (button) => button.querySelector('svg path')?.getAttribute('d') ?? '',
    );
    expect(new Set(curves).size).toBe(5);
    expect(
      within(shapes).getByRole('button', { name: 'Straight' }),
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(shapes).getByRole('button', { name: 'Jump' }));
    expect(lanes()[0]!.points[0]).toMatchObject({
      beat: 4,
      value: 0.5,
      shape: 'step',
    });
    expect(
      within(inspector()).getByRole('heading', { name: 'Point at beat 5' }),
    ).toBeInTheDocument();
  });

  it('has a value slider over the setting’s own range; a drag is one Undo step', () => {
    const { lanes, addOpacity, inspector, store } = openTimeline();
    addOpacity();
    const slider = within(inspector()).getByRole('slider', {
      name: 'Value (%)',
    });
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '100');
    expect(slider).toHaveValue('100');
    const undo = store.getState().undoStack.length;
    fireEvent.change(slider, { target: { value: '60' } });
    fireEvent.change(slider, { target: { value: '40' } });
    fireEvent.pointerUp(slider);
    expect(lanes()[0]!.points[0].value).toBe(0.4);
    expect(store.getState().undoStack.length).toBe(undo + 1);
    fireEvent.change(slider, { target: { value: '30' } });
    expect(store.getState().undoStack.length).toBe(undo + 2);
  });

  it('says a refused edit in the status while the Beat field keeps the focus', () => {
    const { lanes, addOpacity, inspector, store } = openTimeline();
    addOpacity();
    const beat = field(inspector(), 'Beat');
    beat.focus();
    store.setGuard(() => 'Locked');
    typeInto(beat, '5');
    expect(lanes()[0]!.points[0].beat).toBe(0);
    expect(status()).toHaveTextContent('Locked');
    expect(beat).toHaveFocus();
  });

  it('refuses a beat past the loop end and says why', () => {
    const { lanes, addOpacity, inspector } = openTimeline();
    addOpacity();
    const beat = field(inspector(), 'Beat');
    typeInto(beat, '17.5');
    expect(beat).toHaveAttribute('aria-invalid', 'true');
    expect(lanes()[0]!.points[0].beat).toBe(0);
  });

  it('takes the loop end itself: beat 17 of a 16-beat loop', () => {
    const { lanes, addOpacity, inspector } = openTimeline();
    addOpacity();
    typeInto(field(inspector(), 'Beat'), '17');
    expect(lanes()[0]!.points[0].beat).toBe(16);
  });

  it('rounds a typed beat to 3 decimals, so it shows what is saved', () => {
    const { lanes, addOpacity, inspector } = openTimeline();
    addOpacity();
    typeInto(field(inspector(), 'Beat'), '4.99999');
    expect(lanes()[0]!.points[0].beat).toBe(4);
    expect(field(inspector(), 'Beat')).toHaveValue('5');
    typeInto(field(inspector(), 'Beat'), '2.12345');
    expect(lanes()[0]!.points[0].beat).toBe(1.123);
    expect(field(inspector(), 'Beat')).toHaveValue('2.123');
  });

  it('takes the first beat, and refuses a beat before it', () => {
    const { lanes, addOpacity, inspector } = openTimeline();
    addOpacity();
    typeInto(field(inspector(), 'Beat'), '5');
    expect(lanes()[0]!.points[0].beat).toBe(4);
    typeInto(field(inspector(), 'Beat'), '1');
    expect(lanes()[0]!.points[0].beat).toBe(0);
    expect(field(inspector(), 'Beat')).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
    typeInto(field(inspector(), 'Beat'), '0');
    expect(field(inspector(), 'Beat')).toHaveAttribute('aria-invalid', 'true');
    expect(lanes()[0]!.points[0].beat).toBe(0);
  });

  it('shows no value for points of two settings', () => {
    const { addSetting, inspector } = openTimeline();
    addSetting('Opacity (%)');
    addSetting('Angle (°)');
    const first = screen.getByRole('button', {
      name: /^Control point · Layer 1 · Opacity/,
    });
    fireEvent.pointerDown(first, { button: 0, pointerId: 1, ctrlKey: true });
    fireEvent.pointerUp(first, { pointerId: 1 });
    expect(
      within(inspector()).getByRole('heading', { name: '2 points' }),
    ).toBeInTheDocument();
    expect(within(inspector()).queryByRole('slider')).toBeNull();
    expect(
      within(inspector()).queryByRole('textbox', { name: /^Value/ }),
    ).toBeNull();
  });

  it('edits several points at once, and says Mixed where they differ', () => {
    const { lanes, addOpacity, canvas, inspector, store } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    typeInto(field(inspector(), 'Value (%)'), '20');
    const first = screen.getByRole('button', {
      name: 'Control point · Layer 1 · Opacity (%) · beat 1 · 100',
    });
    fireEvent.pointerDown(first, { button: 0, pointerId: 1, ctrlKey: true });
    fireEvent.pointerUp(first, { pointerId: 1 });
    expect(
      within(inspector()).getByRole('heading', { name: '2 points' }),
    ).toBeInTheDocument();
    expect(inspector()).toHaveTextContent('Beat: Mixed');
    expect(
      within(inspector()).queryByRole('textbox', { name: 'Beat' }),
    ).toBeNull();
    expect(inspector().querySelectorAll('.point-mixed')).toHaveLength(1);
    const shapes = within(inspector()).getByRole('group', {
      name: 'Way to the next point',
    });
    fireEvent.click(within(shapes).getByRole('button', { name: 'Ease in' }));
    expect(lanes()[0]!.points.map((point) => point.shape)).toEqual([
      'ease-in',
      'ease-in',
    ]);
    const undo = store.getState().undoStack.length;
    const slider = within(inspector()).getByRole('slider', {
      name: 'Value (%)',
    });
    fireEvent.change(slider, { target: { value: '70' } });
    fireEvent.change(slider, { target: { value: '80' } });
    expect(lanes()[0]!.points.map((point) => point.value)).toEqual([0.8, 0.8]);
    expect(store.getState().undoStack.length).toBe(undo + 1);
    expect(inspector().querySelectorAll('.point-mixed')).toHaveLength(0);
    fireEvent.keyDown(screen.getByRole('group', { name: 'Timeline canvas' }), {
      key: 'Delete',
    });
    expect(lanes()).toEqual([]);
  });

  it('presses no shape while the points differ in it', () => {
    const { addOpacity, canvas, inspector } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    const shapes = () =>
      within(inspector()).getByRole('group', { name: 'Way to the next point' });
    fireEvent.click(within(shapes()).getByRole('button', { name: 'Jump' }));
    const first = screen.getByRole('button', {
      name: 'Control point · Layer 1 · Opacity (%) · beat 1 · 100',
    });
    fireEvent.pointerDown(first, { button: 0, pointerId: 1, ctrlKey: true });
    fireEvent.pointerUp(first, { pointerId: 1 });
    expect(
      within(shapes())
        .getAllByRole('button')
        .filter((button) => button.getAttribute('aria-pressed') === 'true'),
    ).toEqual([]);
    expect(inspector().querySelectorAll('.point-mixed')).toHaveLength(1);
  });

  it('shows On and Off for a switch setting, and no way to the next point', () => {
    const { lanes, addSetting, inspector } = openTimeline();
    addSetting('Visible');
    const value = within(inspector()).getByRole('group', { name: 'Value' });
    expect(within(value).getByRole('button', { name: 'On' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(value).getByRole('button', { name: 'Off' }));
    expect(lanes()[0]!.points[0].value).toBe(false);
    expect(
      within(inspector()).queryByRole('group', {
        name: 'Way to the next point',
      }),
    ).toBeNull();
    expect(within(inspector()).queryByRole('slider')).toBeNull();
    expect(
      within(inspector()).queryByRole('button', { name: /^Delete point/ }),
    ).toBeNull();
  });

  it('offers a choice setting its choices, and no way to the next point', () => {
    const { lanes, addSetting, inspector } = openTimeline();
    addSetting('Blend');
    const value = within(inspector()).getByRole('combobox', { name: 'Value' });
    expect(value).toHaveValue('normal');
    expect(lineNames(value)).toContain('Add');
    chooseIn(value, 'add');
    expect(lanes()[0]!.points[0].value).toBe('add');
    expect(
      within(inspector()).queryByRole('group', {
        name: 'Way to the next point',
      }),
    ).toBeNull();
  });

  it('keeps the shared-edit notice for a scene on more than one surface', () => {
    const { store, project, inspector } = openTimeline();
    const notice = 'Edits change this scene on every surface that shows it.';
    expect(inspector()).not.toHaveTextContent(notice);
    const arrangement = project().projectionArrangement;
    act(() => {
      store.commit(
        addSurface(
          arrangement.outputDestinations[0]!.id,
          '00000000-0000-4000-8000-0000000005a1' as never,
        ),
      );
    });
    expect(inspector()).not.toHaveTextContent(notice);
    act(() => {
      store.commit(
        setSurfaceScene(
          '00000000-0000-4000-8000-0000000005a1' as never,
          project().scenes[0]!.id,
        ),
      );
    });
    expect(
      project().projectionArrangement.mappingSurfaces.filter(
        (surface) => surface.scene === project().scenes[0]!.id,
      ),
    ).toHaveLength(2);
    expect(inspector()).toHaveTextContent(notice);
  });
});

describe('control points', () => {
  it('nudge by one grid step with Alt+Arrow, and by a beat with Shift too', () => {
    const { lanes, addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight', altKey: true });
    expect(lanes()[0]!.points[0].beat).toBe(0.25);
    fireEvent.keyDown(canvas(), {
      key: 'ArrowRight',
      altKey: true,
      shiftKey: true,
    });
    expect(lanes()[0]!.points[0].beat).toBe(1.25);
  });

  it('go with Delete, as one Undo step, and the inspector goes back to its hint', () => {
    const { lanes, addOpacity, canvas, store, inspector } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'Delete' });
    expect(lanes()).toEqual([]);
    expect(inspector()).toHaveTextContent('Click a lane');
    expect(document.body).toHaveTextContent('Control points deleted.');
    act(() => {
      store.undo();
    });
    expect(lanes()).toHaveLength(1);
  });

  it('go with the Delete key; the inspector has no Delete button', () => {
    const { lanes, addOpacity, inspector } = openTimeline();
    addOpacity();
    expect(
      within(inspector()).queryByRole('button', { name: /^Delete point/ }),
    ).toBeNull();
    fireEvent.keyDown(screen.getByRole('group', { name: 'Timeline canvas' }), {
      key: 'Delete',
    });
    expect(lanes()).toEqual([]);
  });

  it('come off the selection with Escape', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    expect(
      screen.getByRole('button', { name: /^Control point/ }),
    ).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('the loop length', () => {
  const loop = () => screen.getByRole('group', { name: 'Loop' });

  it('is four bar buttons and Custom, which takes any whole number of beats', () => {
    const { project } = openTimeline();
    const buttons = within(loop()).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      '1 bar',
      '2',
      '4',
      '8',
      'Custom…',
    ]);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      '1 bar · 4 beats',
      '2 bars · 8 beats',
      '4 bars · 16 beats',
      '8 bars · 32 beats',
      'Custom length, in beats',
    ]);
    expect(buttons[2]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('textbox', { name: 'Beats' })).toBeNull();
    fireEvent.click(buttons[3]!);
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(32);
    fireEvent.click(buttons[4]!);
    expect(buttons[4]).toHaveAttribute('aria-pressed', 'true');
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(32);
    typeInto(screen.getByRole('textbox', { name: 'Beats' }), '13');
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(13);
    typeInto(
      screen.getByRole('textbox', { name: 'Beats' }),
      String(MAX_CYCLE_BEATS + 1),
    );
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(13);
    expect(screen.getByRole('textbox', { name: 'Beats' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    typeInto(
      screen.getByRole('textbox', { name: 'Beats' }),
      String(MAX_CYCLE_BEATS),
    );
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(MAX_CYCLE_BEATS);
    typeInto(screen.getByRole('textbox', { name: 'Beats' }), '13');
    fireEvent.click(buttons[0]!);
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(4);
    expect(screen.queryByRole('textbox', { name: 'Beats' })).toBeNull();
  });

  it('repeats the points when the loop grows to a whole multiple, as one Undo step', () => {
    const { project, store, addOpacity, inspector } = openTimeline();
    addOpacity();
    typeInto(field(inspector(), 'Beat'), '3');
    fireEvent.click(
      within(loop()).getByRole('button', { name: '8 bars · 32 beats' }),
    );
    const lane = () => project().scenes[0]!.timeline.lanes[0]!;
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(32);
    expect(lane().points.map((point) => point.beat)).toEqual([2, 18]);
    store.undo();
    expect(lane().points.map((point) => point.beat)).toEqual([2]);
  });

  it('opens on Custom for a loop that is no whole preset', () => {
    const { project } = openTimeline();
    fireEvent.click(
      within(loop()).getByRole('button', { name: 'Custom length, in beats' }),
    );
    typeInto(screen.getByRole('textbox', { name: 'Beats' }), '6');
    fireEvent.click(layerLine('Layer 1'));
    fireEvent.click(screen.getByRole('navigation', { name: 'Layers' }));
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(6);
    expect(screen.getByRole('textbox', { name: 'Beats' })).toHaveValue('6');
  });

  it('will not shorten past a control point, and names it', () => {
    const { project, addOpacity, canvas } = openTimeline();
    addOpacity();
    for (let beat = 0; beat < 6; beat++) {
      fireEvent.keyDown(canvas(), {
        key: 'ArrowRight',
        altKey: true,
        shiftKey: true,
      });
    }
    fireEvent.click(
      within(loop()).getByRole('button', { name: '1 bar · 4 beats' }),
    );
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(16);
    const toolbar = screen.getByRole('group', { name: 'Timeline tools' });
    expect(within(toolbar).getByRole('alert')).toHaveTextContent(
      'past the new end of the loop',
    );
    expect(within(toolbar).getByRole('alert')).toHaveTextContent(
      'Layer 1 · Opacity (%) at beat 7',
    );
    fireEvent.click(
      within(loop()).getByRole('button', { name: 'Custom length, in beats' }),
    );
    typeInto(screen.getByRole('textbox', { name: 'Beats' }), '5');
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(16);
    expect(screen.getByRole('textbox', { name: 'Beats' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    fireEvent.click(
      within(loop()).getByRole('button', { name: '2 bars · 8 beats' }),
    );
    expect(project().scenes[0]!.timeline.cycleBeats).toBe(8);
    expect(within(toolbar).queryByRole('alert')).toBeNull();
  });
});

describe('the preview cursor', () => {
  it('steps with the arrows, says Paused · beat n, and plays again', () => {
    const { canvas, calls } = openTimeline();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Paused · beat 1.25',
      }),
    );
    expect(screen.getByRole('button', { name: 'Playing' })).toBeInTheDocument();
    expect(calls.keys.at(-1)).toHaveLength(1);
  });

  it('renders the inspected beat apart, once the scene has a lane', () => {
    const { canvas, calls, addOpacity, project } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    const id = project().scenes[0]!.id;
    expect(calls.keys.at(-1)?.[0]).toBe(`${id}#preview`);
  });
});

describe('keyboard regions', () => {
  it('moves between regions with F6 and Shift+F6', () => {
    const { canvas, search, inspector } = openTimeline();
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'F6' });
    expect(search()).toHaveFocus();
    fireEvent.keyDown(search(), { key: 'F6' });
    expect(inspector()).toHaveFocus();
    fireEvent.keyDown(inspector(), { key: 'F6' });
    expect(
      screen.getByRole('button', { name: '1 bar · 4 beats' }),
    ).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'F6' });
    expect(screen.getByRole('group', { name: 'Lanes' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'F6' });
    expect(canvas()).toHaveFocus();
    fireEvent.keyDown(canvas(), { key: 'F6', shiftKey: true });
    expect(screen.getByRole('group', { name: 'Lanes' })).toHaveFocus();
  });

  it('reaches a lane’s name, before its actions, from the lanes region', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'F6', shiftKey: true });
    expect(
      screen.getByRole('button', { name: 'Layer 1 · Opacity (%)' }),
    ).toHaveFocus();
  });

  it('goes to the inspector with Ctrl+I', () => {
    const { addOpacity, canvas, inspector } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'i', ctrlKey: true });
    expect(inspector()).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'i' });
    fireEvent.keyDown(canvas(), { key: 'x', ctrlKey: true });
    expect(canvas()).toHaveFocus();
    fireEvent.keyDown(canvas(), { key: 'I', metaKey: true });
    expect(inspector()).toContainElement(document.activeElement as HTMLElement);
    const field = document.createElement('input');
    canvas().append(field);
    field.focus();
    expect(fireEvent.keyDown(field, { key: 'i', ctrlKey: true })).toBe(true);
    expect(field).toHaveFocus();
    field.type = 'checkbox';
    fireEvent.keyDown(field, { key: 'i', ctrlKey: true });
    expect(inspector()).toContainElement(document.activeElement as HTMLElement);
    field.remove();
    expect(inspector()).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('group', { name: 'Lanes' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });
});

describe('an automated setting in the Inspector', () => {
  it('says the Timeline drives it with the lit icon of its row, and no text', () => {
    const { addOpacity } = openTimeline();
    addOpacity();
    fireEvent.click(layerLine('Layer 1'));
    const lit = screen.getByRole('button', {
      name: 'Timeline drives Opacity (%): open it there',
    });
    expect(lit).toHaveClass('on');
    expect(lit).toHaveAttribute(
      'data-tip',
      'Timeline drives Opacity (%): open it there',
    );
    expect(screen.queryByText('Timeline drives this setting.')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Add Blend to the timeline' }),
    ).not.toHaveClass('on');
  });
});

describe('pointer editing', () => {
  const point = () => screen.getByRole('button', { name: /^Control point/ });

  it('drags a control point in time, on the grid, as one edit', () => {
    const { addOpacity, lanes, store } = openTimeline();
    addOpacity();
    const undo = store.getState().undoStack.length;
    const fromPx = 100;
    const offGridPx = 1;
    const toPx = fromPx + 2 * PX_PER_BEAT + offGridPx;
    fireEvent.pointerDown(point(), {
      button: 0,
      pointerId: 1,
      clientX: fromPx,
    });
    fireEvent.pointerMove(point(), {
      pointerId: 1,
      clientX: toPx,
      clientY: LANE_MIDDLE_Y,
    });
    fireEvent.pointerUp(point(), { pointerId: 1, clientX: toPx });
    expect(lanes()[0]!.points[0].beat).toBe(2);
    expect(store.getState().undoStack.length).toBe(undo + 1);
  });

  it('commits a release right after a move where the move left the point, before a render', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    const toPx = 100 + 2 * PX_PER_BEAT;
    fireEvent.pointerDown(point(), { button: 0, pointerId: 1, clientX: 100 });
    act(() => {
      fireEvent.pointerMove(point(), {
        pointerId: 1,
        clientX: toPx,
        clientY: LANE_MIDDLE_Y,
      });
      fireEvent.pointerUp(point(), { pointerId: 1, clientX: toPx });
    });
    expect(lanes()[0]!.points[0].beat).toBe(2);
  });

  it('drags a point added by a double-click at once, without selecting it again', () => {
    const { addOpacity, lanes, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    realDoubleClick(row, { clientX: xOfBeat(2), clientY: LANE_MIDDLE_Y });
    const added = screen.getByRole('button', { name: /beat 3 / });
    expect(added).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerDown(added, {
      button: 0,
      pointerId: 1,
      clientX: xOfBeat(2),
    });
    fireEvent.pointerMove(added, {
      pointerId: 1,
      clientX: xOfBeat(4),
      clientY: LANE_MIDDLE_Y,
    });
    fireEvent.pointerUp(added, { pointerId: 1, clientX: xOfBeat(4) });
    expect(lanes()[0]!.points.map((point) => point.beat)).toEqual([0, 4]);
  });

  it('follows the pointer out of the lanes: the nearest place inside them', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    fireEvent.pointerDown(point(), {
      button: 0,
      pointerId: 1,
      clientX: 640,
      clientY: 0,
    });
    fireEvent.pointerMove(document.body, {
      pointerId: 1,
      clientX: 5000,
      clientY: 2000,
    });
    fireEvent.pointerUp(document.body, {
      pointerId: 1,
      clientX: 5000,
      clientY: 2000,
    });
    expect(lanes()[0]!.points[0]).toMatchObject({ beat: 16, value: 0 });
  });

  it('adds a point at the bottom of a lane with the value 0', () => {
    const { addOpacity, lanes, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    clickAt(row, { clientX: 720, clientY: 2000 });
    expect(lanes()[0]!.points[1]).toMatchObject({ value: 0 });
  });

  it('deletes a point with a right-click, but never a lane’s last point', () => {
    const { addOpacity, lanes, canvas, store } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    clickAt(row, { clientX: 720, clientY: 32 });
    expect(lanes()[0]!.points).toHaveLength(2);
    const undo = store.getState().undoStack.length;
    const second = screen.getByRole('button', { name: /beat 3 / });
    fireEvent.pointerDown(second, { button: 2, pointerId: 2 });
    fireEvent.contextMenu(second);
    expect(lanes()[0]!.points.map((entry) => entry.beat)).toEqual([0]);
    expect(document.body).toHaveTextContent('Control points deleted.');
    expect(store.getState().undoStack.length).toBe(undo + 1);
    fireEvent.pointerDown(point(), { button: 2, pointerId: 3 });
    expect(lanes()[0]!.points).toHaveLength(1);
  });

  it('drags a point straight up or down: its value, on the same beat', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    fireEvent.pointerDown(point(), {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 0,
    });
    fireEvent.pointerMove(point(), { pointerId: 1, clientX: 100, clientY: 48 });
    fireEvent.pointerUp(point(), { pointerId: 1, clientX: 100, clientY: 48 });
    expect(lanes()[0]!.points[0]).toMatchObject({ beat: 0 });
    expect(lanes()[0]!.points[0].value).toBeLessThan(0.5);
  });

  it('names its value in its tip, live while dragged', () => {
    const { addOpacity } = openTimeline();
    addOpacity();
    const valueOf = () =>
      point().getAttribute('aria-label')?.split(' · ').at(-1);
    expect(point()).toHaveAttribute('data-tip', valueOf());
    expect(point()).toHaveAttribute('data-tip-live');
    const before = point().dataset['tip'];
    fireEvent.pointerDown(point(), {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 0,
    });
    fireEvent.pointerMove(point(), { pointerId: 1, clientX: 100, clientY: 48 });
    expect(point().dataset['tip']).not.toBe(before);
    expect(point()).toHaveAttribute('data-tip', valueOf());
    fireEvent.pointerUp(point(), { pointerId: 1, clientX: 100, clientY: 48 });
  });

  it('leaves the point where it was on a click without movement', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    fireEvent.pointerDown(point(), { button: 0, pointerId: 1, clientX: 100 });
    fireEvent.pointerMove(point(), { pointerId: 1, clientX: 101 });
    fireEvent.pointerUp(point(), { pointerId: 1, clientX: 101 });
    expect(lanes()[0]!.points[0].beat).toBe(0);
  });

  it('cancels a drag with a right-click, or with Escape', () => {
    const { addOpacity, lanes, canvas } = openTimeline();
    addOpacity();
    fireEvent.pointerDown(point(), { button: 0, pointerId: 1, clientX: 100 });
    fireEvent.pointerMove(point(), { pointerId: 1, clientX: 200 });
    fireEvent.pointerDown(point(), { button: 2, pointerId: 2 });
    fireEvent.pointerUp(point(), { pointerId: 1, clientX: 200 });
    expect(lanes()[0]!.points[0].beat).toBe(0);
    fireEvent.pointerDown(point(), { button: 0, pointerId: 3, clientX: 100 });
    fireEvent.pointerMove(point(), { pointerId: 3, clientX: 200 });
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    expect(screen.getByText('Change canceled.')).toBeInTheDocument();
    expect(lanes()[0]!.points[0].beat).toBe(0);
  });

  it('takes a point in or out with Ctrl at the release, not at the press', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    fireEvent.pointerDown(point(), {
      button: 0,
      pointerId: 1,
      ctrlKey: true,
    });
    expect(point()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.pointerUp(point(), { pointerId: 1 });
    expect(point()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerDown(point(), {
      button: 0,
      pointerId: 2,
      ctrlKey: true,
    });
    expect(point()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(point(), { pointerId: 2 });
    expect(point()).toHaveAttribute('aria-pressed', 'false');
  });

  it('leaves the selection alone when Escape ends a Ctrl+press', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.pointerDown(point(), { button: 0, pointerId: 1, ctrlKey: true });
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    fireEvent.pointerUp(point(), { pointerId: 1 });
    expect(point()).toHaveAttribute('aria-pressed', 'true');
  });

  it('selects by keyboard on the point; a click on empty space keeps it, Escape clears it', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    fireEvent.click(point(), { detail: 0 });
    expect(point()).toHaveAttribute('aria-pressed', 'true');
    const row = canvas().querySelector('.timeline-row')!;
    fireEvent.pointerDown(row, {
      button: 0,
      pointerId: 4,
      clientX: 5,
      clientY: 5,
    });
    fireEvent.pointerUp(row, { pointerId: 4, clientX: 5, clientY: 5 });
    expect(point()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    expect(point()).toHaveAttribute('aria-pressed', 'false');
  });

  it('selects the points a marquee covers', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    const row = canvas().querySelector('.timeline-row')!;
    fireEvent.pointerDown(row, {
      button: 0,
      pointerId: 5,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(row, { pointerId: 5, clientX: 2000, clientY: 2000 });
    fireEvent.pointerUp(row, { pointerId: 5, clientX: 2000, clientY: 2000 });
    expect(point()).toHaveAttribute('aria-pressed', 'true');
  });

  it('adds a point with a click on a lane, its value from the height', () => {
    const { lanes, addOpacity, canvas, store } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    clickAt(row, { clientX: xOfBeat(2), clientY: LANE_MIDDLE_Y });
    expect(lanes()[0]!.points).toHaveLength(2);
    expect(lanes()[0]!.points[1]).toMatchObject({ beat: 2 });
    expect(lanes()[0]!.points[1]!.value).toBeGreaterThan(0.3);
    expect(lanes()[0]!.points[1]!.value).toBeLessThan(0.7);
    clickAt(row, { clientX: xOfBeat(16), clientY: LANE_MIDDLE_Y });
    expect(lanes()[0]!.points.at(-1)).toMatchObject({ beat: 16 });
    store.undo();
    clickAt(row, { clientX: 10, clientY: LANE_MIDDLE_Y });
    clickAt(screen.getAllByRole('button', { name: /^Control point/ })[0]!, {
      clientX: xOfBeat(4),
      clientY: LANE_MIDDLE_Y,
    });
    expect(lanes()[0]!.points).toHaveLength(2);
  });

  it('shows a hollow point where a click would add one, never on a taken beat', () => {
    const { addOpacity, lanes, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    const ghost = () => row.querySelector('.add-ghost:not(.by-key)');
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 723, clientY: 20 });
    const shown = ghost() as HTMLElement;
    expect(shown).not.toBeNull();
    clickAt(row, { clientX: 723, clientY: 20 });
    const added = screen.getByRole('button', { name: /beat 3 / });
    expect(added.style.left).toBe(shown.style.left);
    expect(added.style.top).toBe(shown.style.top);
    expect(lanes()[0]!.points).toHaveLength(2);
    fireEvent.pointerMove(added, { pointerId: 1, clientX: 720, clientY: 20 });
    expect(ghost()).toBeNull();
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 10, clientY: 20 });
    expect(ghost()).toBeNull();
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 722, clientY: 50 });
    expect(ghost()).toBeNull();
    clickAt(row, { clientX: 722, clientY: 50 });
    expect(lanes()[0]!.points).toHaveLength(2);
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 760, clientY: 20 });
    expect(ghost()).not.toBeNull();
    fireEvent.pointerLeave(row, { pointerId: 1 });
    expect(ghost()).toBeNull();
  });

  it('shows the hollow point at the preview cursor on the focused lane, for Enter', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    canvas().focus();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    const row = canvas().querySelector('.timeline-row.focused')!;
    const atKey = row.querySelector('.add-ghost.by-key') as HTMLElement;
    expect(atKey).not.toBeNull();
    const cursor = canvas().querySelector('.preview-cursor') as HTMLElement;
    expect(cursor.style.transform).toBe(`translateX(${atKey.style.left})`);
  });

  it('steps the cursor from the snap step nearest an off-step beat', () => {
    const { addOpacity, canvas, session, project } = openTimeline();
    addOpacity();
    const sceneId = project().scenes[0]!.id;
    act(() => {
      session.inspect({ sceneId, beat: 0.3 });
    });
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    expect(session.getState().inspect).toEqual({ sceneId, beat: 0.5 });
  });

  it('steps the cursor from beat 0, not from the clock, once it is at 0', () => {
    const { addOpacity, canvas, session, project } = openTimeline({
      clock: true,
    });
    addOpacity();
    const sceneId = project().scenes[0]!.id;
    const now = vi.spyOn(performance, 'now').mockReturnValue(5_000);
    act(() => {
      session.inspect({ sceneId, beat: 0 });
    });
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    expect(session.getState().inspect).toEqual({ sceneId, beat: 0.25 });
    now.mockRestore();
  });

  it('keeps a switch lane’s value where a click adds a point', () => {
    const { lanes, addSetting, canvas } = openTimeline();
    addSetting('Visible');
    const row = canvas().querySelector('.timeline-row')!;
    clickAt(row, { clientX: 720, clientY: 60 });
    expect(lanes()[0]!.points.map((point) => point.value)).toEqual([
      true,
      true,
    ]);
  });

  it('selects the point already at the cursor with Enter, and adds none', () => {
    const { lanes, addOpacity, canvas, inspector, session, project } =
      openTimeline();
    addOpacity();
    const sceneId = project().scenes[0]!.id;
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    act(() => {
      session.inspect({ sceneId, beat: 0 });
    });
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    expect(lanes()[0]!.points).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: /^Control point · .* · beat 1 · / }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(inspector()).getByRole('heading', { name: 'Point at beat 1' }),
    ).toBeInTheDocument();
  });

  it('adds a point at the cursor with Enter on the focused lane', () => {
    const { lanes, addSetting, canvas } = openTimeline();
    fireEvent.keyDown(canvas(), { key: 'ArrowDown' });
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    expect(lanes()).toEqual([]);
    addSetting('Visible');
    addSetting('Opacity (%)');
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(canvas(), { key: 'ArrowDown' });
    fireEvent.keyDown(canvas(), { key: 'ArrowDown' });
    expect(document.querySelectorAll('.lane-name')[1]).toHaveClass('focused');
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    const opacity = lanes().find((lane) => lane.target.key === 'opacity')!;
    expect(opacity.points.map((point) => point.beat)).toEqual([0, 0.25]);
    fireEvent.keyDown(canvas(), { key: 'ArrowUp' });
    fireEvent.keyDown(canvas(), { key: 'ArrowUp' });
    expect(document.querySelectorAll('.lane-name')[0]).toHaveClass('focused');
    fireEvent.keyDown(canvas(), { key: 'Enter' });
    const visible = lanes().find((lane) => lane.target.key === 'visible')!;
    expect(visible.points).toHaveLength(2);
  });
});

describe('the ruler', () => {
  it('moves the preview cursor where it is dragged, wrapped into the loop', () => {
    openTimeline();
    const ruler = screen.getByRole('group', { name: /^Ruler/ });
    fireEvent.pointerDown(ruler, {
      button: 0,
      pointerId: 1,
      clientX: xOfBeat(2),
    });
    expect(screen.getByText(/^Paused · beat 3$/)).toBeInTheDocument();
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: xOfBeat(17) });
    expect(screen.getByText(/^Paused · beat 2$/)).toBeInTheDocument();
    fireEvent.pointerUp(ruler, { pointerId: 1 });
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: xOfBeat(4) });
    expect(screen.getByText(/^Paused · beat 2$/)).toBeInTheDocument();
  });
});

describe('the lanes canvas, closely', () => {
  const canvas = () => screen.getByRole('group', { name: 'Timeline canvas' });
  const styleOf = (selector: string, index = 0) =>
    (canvas().querySelectorAll(selector)[index] as HTMLElement).style;

  it('takes ArrowDown with no lanes without an error', () => {
    const { canvas } = openTimeline();
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => {
      errors.push(event.error);
    };
    window.addEventListener('error', onError);
    fireEvent.keyDown(canvas(), { key: 'ArrowDown' });
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
  });

  it('nudges back with Alt+Left', () => {
    const { lanes, addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight', altKey: true });
    fireEvent.keyDown(canvas(), { key: 'ArrowRight', altKey: true });
    fireEvent.keyDown(canvas(), { key: 'ArrowLeft', altKey: true });
    expect(lanes()[0]!.points[0].beat).toBe(0.25);
  });

  it('leaves the cursor where it is on Ctrl or Cmd with an arrow', () => {
    const { addOpacity, canvas, session } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    fireEvent.keyDown(canvas(), { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(canvas(), { key: 'ArrowRight', metaKey: true });
    expect(session.getState().inspect?.beat).toBe(0.25);
  });

  it('deletes with Delete pressed on a point', () => {
    const { lanes, addOpacity, canvas } = openTimeline();
    addOpacity();
    clickAt(canvas().querySelector('.timeline-row')!, {
      clientX: 720,
      clientY: 32,
    });
    const second = screen.getByRole('button', { name: /beat 3 / });
    fireEvent.keyDown(second, { key: 'Delete' });
    expect(lanes()[0]!.points).toHaveLength(1);
  });

  it('adds no point with Enter pressed on a point', () => {
    const { lanes, addOpacity, canvas } = openTimeline();
    addOpacity();
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    const point = screen.getByRole('button', { name: /^Control point/ });
    fireEvent.keyDown(point, { key: 'Enter' });
    expect(lanes()[0]!.points).toHaveLength(1);
  });

  it('keeps the menu and the browser drag off a point', () => {
    const { addOpacity } = openTimeline();
    addOpacity();
    const point = screen.getByRole('button', { name: /^Control point/ });
    expect(fireEvent.contextMenu(point)).toBe(false);
    expect(fireEvent.dragStart(point)).toBe(false);
  });

  it('adds a point off the grid with an Alt+click on a lane', () => {
    const { lanes, addOpacity, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    const at = {
      clientX: xOfBeat(2) + PX_PER_BEAT / 10,
      clientY: LANE_MIDDLE_Y,
      altKey: true,
    };
    fireEvent.pointerDown(row, { button: 0, pointerId: 9, ...at });
    fireEvent.pointerUp(row, { pointerId: 9, ...at });
    expect(lanes()[0]!.points[1]!.beat).toBeCloseTo(2.1);
  });

  it('adds to the selection with Ctrl and Enter on a point', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    clickAt(canvas().querySelector('.timeline-row')!, {
      clientX: 720,
      clientY: 32,
    });
    const first = screen.getByRole('button', { name: /beat 1 / });
    fireEvent.click(first, { detail: 0, ctrlKey: true });
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /beat 3 / })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('adds a point on a lane where the lane above has one at that beat', () => {
    const { lanes, addSetting, canvas } = openTimeline();
    addSetting('Visible');
    addSetting('Opacity (%)');
    const [first, second] = canvas().querySelectorAll('.timeline-row');
    clickAt(first!, { clientX: 720, clientY: 32 });
    clickAt(second!, { clientX: 720, clientY: 32 });
    expect(lanes().map((lane) => lane.points.length)).toEqual([2, 2]);
  });

  it('shows the hollow point for Enter on the focused lane only', () => {
    const { addSetting, canvas } = openTimeline();
    addSetting('Visible');
    addSetting('Opacity (%)');
    fireEvent.keyDown(canvas(), { key: 'ArrowRight' });
    expect(canvas().querySelectorAll('.add-ghost.by-key')).toHaveLength(1);
  });

  it('stacks the lanes one row apart, and is as high as its lanes', () => {
    const { addSetting } = openTimeline();
    expect(canvas().style.height).toBe(`${String(LANE_ROW)}px`);
    addSetting('Visible');
    addSetting('Opacity (%)');
    expect(styleOf('.timeline-row', 1).top).toBe(`${String(LANE_ROW)}px`);
    expect(canvas().style.height).toBe(`${String(2 * LANE_ROW)}px`);
  });

  it('fades before beat 0 and after the cycle, with a seam at each', () => {
    openTimeline();
    expect(styleOf('.timeline-faded').width).toBe(`${String(xOfBeat(0))}px`);
    expect(styleOf('.cycle-seam').left).toBe(`${String(xOfBeat(0))}px`);
    expect(styleOf('.timeline-faded', 1).left).toBe(`${String(xOfBeat(16))}px`);
    expect(styleOf('.timeline-faded', 1).width).toBe('0px');
    fireEvent.change(
      screen.getByRole('slider', { name: 'Scroll through time' }),
      { target: { value: '700' } },
    );
    expect(styleOf('.timeline-faded').width).toBe('0px');
  });

  it('draws the marquee from corner to corner', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    fireEvent.pointerDown(row, {
      button: 0,
      pointerId: 6,
      clientX: 20,
      clientY: 10,
    });
    fireEvent.pointerMove(row, { pointerId: 6, clientX: 120, clientY: 50 });
    expect(styleOf('.marquee').width).toBe('100px');
    expect(styleOf('.marquee').height).toBe('40px');
  });
});

describe('dragging on the lanes, closely', () => {
  const pointAt = (beat: number) =>
    screen.getByRole('button', {
      name: new RegExp(`beat ${String(beat + 1)} `),
    });
  const placed = (left: number, top: number) =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left,
      top,
      right: left,
      bottom: top,
      width: 0,
      height: 0,
      x: left,
      y: top,
      toJSON: () => undefined,
    });
  const drag = (
    element: Element,
    from: { clientX: number; clientY: number },
    to: { clientX: number; clientY: number },
    fields: object = {},
  ) => {
    fireEvent.pointerDown(element, {
      button: 0,
      pointerId: 9,
      ...from,
      ...fields,
    });
    fireEvent.pointerMove(element, { pointerId: 9, ...to, ...fields });
    fireEvent.pointerUp(element, { pointerId: 9, ...to, ...fields });
  };
  const pressed = () =>
    screen
      .getAllByRole('button', { name: /^Control point/ })
      .filter((point) => point.getAttribute('aria-pressed') === 'true');
  function threePoints() {
    const kit = openTimeline();
    kit.addOpacity();
    const row = kit.canvas().querySelector('.timeline-row')!;
    clickAt(row, { clientX: xOfBeat(2), clientY: LANE_MIDDLE_Y });
    clickAt(row, { clientX: xOfBeat(4), clientY: LANE_MIDDLE_Y });
    return { ...kit, row };
  }
  const beats = (
    lanes: () => readonly { points: readonly { beat: number }[] }[],
  ) => lanes()[0]!.points.map((point) => point.beat);

  it('measures a click from the canvas’s own corner', () => {
    const { addOpacity, lanes, canvas } = openTimeline();
    addOpacity();
    const box = placed(100, 50);
    clickAt(canvas().querySelector('.timeline-row')!, {
      clientX: 820,
      clientY: 50,
    });
    box.mockRestore();
    expect(lanes()[0]!.points[1]).toMatchObject({ beat: 2, value: 1 });
  });

  it('drags a value from the row’s own top', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    const box = placed(0, 50);
    drag(
      pointAt(0),
      { clientX: 640, clientY: 114 },
      { clientX: 720, clientY: 50 },
    );
    box.mockRestore();
    expect(lanes()[0]!.points[0]).toMatchObject({ beat: 2, value: 1 });
  });

  for (const key of ['ctrlKey', 'metaKey']) {
    it(`copies the dragged points with ${key}: the copies selected, one Undo step`, () => {
      const { lanes, store } = threePoints();
      const undo = store.getState().undoStack.length;
      drag(
        pointAt(0),
        { clientX: 640, clientY: 0 },
        { clientX: 680, clientY: 32 },
        { [key]: true },
      );
      expect(beats(lanes)).toEqual([0, 1, 2, 4]);
      expect(lanes()[0]!.points[0].value).toBe(1);
      expect(lanes()[0]!.points[1]!.value).toBeLessThan(0.7);
      expect(pressed()).toEqual([pointAt(1)]);
      expect(store.getState().undoStack).toHaveLength(undo + 1);
      expect(store.getState().undoStack.at(-1)?.label).toBe(
        'timeline.point.copy',
      );
    });
  }

  it('copies the whole selection from a selected point, each copy on its beat', () => {
    const { lanes, row } = threePoints();
    drag(row, { clientX: 700, clientY: 0 }, { clientX: 900, clientY: 64 });
    expect(pressed()).toHaveLength(2);
    drag(
      pointAt(2),
      { clientX: 720, clientY: 32 },
      { clientX: 760, clientY: 32 },
      { ctrlKey: true },
    );
    expect(beats(lanes)).toEqual([0, 2, 3, 4, 5]);
    expect(pressed()).toEqual([pointAt(3), pointAt(5)]);
  });

  it('shows the sources in place while a copy is dragged, and nothing of it after Escape', () => {
    const { lanes, canvas, store } = threePoints();
    const undo = store.getState().undoStack.length;
    fireEvent.pointerDown(pointAt(0), {
      button: 0,
      pointerId: 9,
      clientX: 640,
      clientY: 32,
      ctrlKey: true,
    });
    fireEvent.pointerMove(pointAt(0), {
      pointerId: 9,
      clientX: 680,
      clientY: 32,
      ctrlKey: true,
    });
    expect(pointAt(0)).toBeInTheDocument();
    expect(pointAt(1)).toBeInTheDocument();
    fireEvent.keyDown(canvas(), { key: 'Escape' });
    fireEvent.pointerUp(document.body, { pointerId: 9, clientX: 680 });
    expect(beats(lanes)).toEqual([0, 2, 4]);
    expect(store.getState().undoStack).toHaveLength(undo);
  });

  it('moves, not copies, once Ctrl is let go during the drag', () => {
    const { lanes } = threePoints();
    fireEvent.pointerDown(pointAt(0), {
      button: 0,
      pointerId: 9,
      clientX: 640,
      clientY: 32,
      ctrlKey: true,
    });
    fireEvent.pointerMove(pointAt(0), {
      pointerId: 9,
      clientX: 680,
      clientY: 32,
    });
    fireEvent.pointerUp(pointAt(1), { pointerId: 9, clientX: 680 });
    expect(beats(lanes)).toEqual([1, 2, 4]);
  });

  it('makes no copy, and changes no value, without a move in time', () => {
    const { lanes, store } = threePoints();
    const before = lanes();
    const tip = pointAt(0).dataset['tip'];
    const undo = store.getState().undoStack.length;
    fireEvent.pointerDown(pointAt(0), {
      button: 0,
      pointerId: 9,
      clientX: 640,
      clientY: 0,
      ctrlKey: true,
    });
    fireEvent.pointerMove(pointAt(0), {
      pointerId: 9,
      clientX: 641,
      clientY: 48,
      ctrlKey: true,
    });
    expect(pointAt(0)).toHaveAttribute('data-tip', tip);
    fireEvent.pointerUp(pointAt(0), {
      pointerId: 9,
      clientX: 641,
      clientY: 48,
    });
    expect(lanes()).toBe(before);
    expect(store.getState().undoStack).toHaveLength(undo);
    expect(pointAt(0)).toHaveAttribute('aria-pressed', 'false');
  });

  it('replaces the point a copy lands on', () => {
    const { lanes } = threePoints();
    drag(
      pointAt(0),
      { clientX: 640, clientY: 0 },
      { clientX: 720, clientY: 0 },
      { ctrlKey: true },
    );
    expect(beats(lanes)).toEqual([0, 2, 4]);
    expect(lanes()[0]!.points[1]!.value).toBe(1);
  });

  it('locks a drag to time with Shift when it goes more sideways: no value changes', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    drag(
      pointAt(0),
      { clientX: 640, clientY: 0 },
      { clientX: 720, clientY: 60 },
      { shiftKey: true },
    );
    expect(lanes()[0]!.points[0]).toMatchObject({ beat: 2, value: 1 });
  });

  it('locks a drag to value with Shift when it goes more up or down: no beat changes', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    drag(
      pointAt(0),
      { clientX: 640, clientY: 0 },
      { clientX: 680, clientY: 48 },
      { shiftKey: true },
    );
    expect(lanes()[0]!.points[0].beat).toBe(0);
    expect(lanes()[0]!.points[0].value).toBeLessThan(0.5);
  });

  it('locks a drag as far sideways as down to time', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    drag(
      pointAt(0),
      { clientX: 640, clientY: 0 },
      { clientX: 680, clientY: 40 },
      { shiftKey: true },
    );
    expect(lanes()[0]!.points[0]).toMatchObject({ beat: 1, value: 1 });
  });

  it('reads Shift at each move: let go, the drag is free again', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    fireEvent.pointerDown(pointAt(0), {
      button: 0,
      pointerId: 9,
      clientX: 640,
      clientY: 0,
      shiftKey: true,
    });
    fireEvent.pointerMove(pointAt(0), {
      pointerId: 9,
      clientX: 720,
      clientY: 60,
    });
    fireEvent.pointerUp(document.body, { pointerId: 9, clientX: 720 });
    expect(lanes()[0]!.points[0].beat).toBe(2);
    expect(lanes()[0]!.points[0].value).toBeLessThan(0.2);
  });

  it('keeps the selection on a Shift+press on a selected point; released still, it takes the range', () => {
    const { row } = threePoints();
    drag(row, { clientX: 0, clientY: 0 }, { clientX: 2000, clientY: 64 });
    expect(pressed()).toHaveLength(3);
    fireEvent.pointerDown(pointAt(2), {
      button: 0,
      pointerId: 8,
      shiftKey: true,
    });
    expect(pressed()).toHaveLength(3);
    fireEvent.pointerUp(pointAt(2), { pointerId: 8 });
    expect(pressed()).toEqual([pointAt(0), pointAt(2)]);
  });

  it('takes the range at once on a Shift+press on an unselected point, and drags it', () => {
    const { lanes, row } = threePoints();
    drag(row, { clientX: 600, clientY: 0 }, { clientX: 660, clientY: 64 });
    expect(pressed()).toEqual([pointAt(0)]);
    fireEvent.pointerDown(pointAt(2), {
      button: 0,
      pointerId: 9,
      clientX: 720,
      clientY: 32,
      shiftKey: true,
    });
    expect(pressed()).toEqual([pointAt(0), pointAt(2)]);
    fireEvent.pointerMove(pointAt(2), {
      pointerId: 9,
      clientX: 760,
      clientY: 32,
      shiftKey: true,
    });
    fireEvent.pointerUp(pointAt(3), { pointerId: 9, clientX: 760 });
    expect(beats(lanes)).toEqual([1, 3, 4]);
  });

  it('selects a point of the selection alone on a plain click, at the release', () => {
    const { row } = threePoints();
    drag(row, { clientX: 0, clientY: 0 }, { clientX: 2000, clientY: 64 });
    fireEvent.pointerDown(pointAt(2), { button: 0, pointerId: 8 });
    expect(pressed()).toHaveLength(3);
    fireEvent.pointerUp(pointAt(2), { pointerId: 8 });
    expect(pressed()).toEqual([pointAt(2)]);
  });

  it('adds a marquee’s points to the selection with Ctrl; an empty one keeps it', () => {
    const { row } = threePoints();
    expect(pressed()).toEqual([pointAt(4)]);
    drag(
      row,
      { clientX: 600, clientY: 0 },
      { clientX: 660, clientY: 64 },
      { ctrlKey: true },
    );
    expect(pressed()).toEqual([pointAt(0), pointAt(4)]);
    drag(
      row,
      { clientX: 900, clientY: 0 },
      { clientX: 1000, clientY: 64 },
      { metaKey: true },
    );
    expect(pressed()).toEqual([pointAt(0), pointAt(4)]);
    drag(row, { clientX: 900, clientY: 0 }, { clientX: 1000, clientY: 64 });
    expect(pressed()).toEqual([]);
  });

  it('still adds a point on a Ctrl+click on a lane’s empty space', () => {
    const { lanes, row } = threePoints();
    fireEvent.pointerDown(row, {
      button: 0,
      pointerId: 9,
      clientX: 880,
      clientY: 32,
      ctrlKey: true,
    });
    fireEvent.pointerUp(row, { pointerId: 9, clientX: 880, clientY: 32 });
    expect(beats(lanes)).toEqual([0, 2, 4, 6]);
  });

  it('changes nothing on a press without a move', () => {
    const { addOpacity, store } = openTimeline();
    addOpacity();
    const undo = store.getState().undoStack.length;
    fireEvent.pointerDown(pointAt(0), {
      button: 0,
      pointerId: 9,
      clientX: 640,
    });
    expect(pointAt(0)).toBeInTheDocument();
    fireEvent.pointerUp(pointAt(0), { pointerId: 9, clientX: 640 });
    expect(store.getState().undoStack.length).toBe(undo);
  });

  it('takes a number’s value from the pointer’s height on a sideways drag', () => {
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    drag(
      pointAt(0),
      { clientX: 640, clientY: 32 },
      { clientX: 720, clientY: 32 },
    );
    expect(lanes()[0]!.points[0].value).toBeLessThan(1);
  });

  it('keeps a switch’s value on a sideways drag up to 3 px off', () => {
    const { addSetting, lanes } = openTimeline();
    addSetting('Visible');
    drag(
      pointAt(0),
      { clientX: 640, clientY: 60 },
      { clientX: 720, clientY: 63 },
    );
    expect(lanes()[0]!.points[0]).toMatchObject({ beat: 2, value: true });
  });

  it('draws no marquee on a right-press', () => {
    const { addOpacity, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    fireEvent.pointerDown(row, {
      button: 2,
      pointerId: 9,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(row, { pointerId: 9, clientX: 300, clientY: 40 });
    expect(canvas().querySelector('.marquee')).toBeNull();
  });

  it('reads a press moved 3 px as a click', () => {
    const { addOpacity, lanes, canvas } = openTimeline();
    addOpacity();
    const row = canvas().querySelector('.timeline-row')!;
    drag(row, { clientX: 720, clientY: 32 }, { clientX: 723, clientY: 32 });
    expect(lanes()[0]!.points).toHaveLength(2);
  });

  it('keeps a dragged point inside the measured lanes', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly tell: ResizeObserverCallback) {}
        observe(target: Element) {
          this.tell(
            [{ target, contentRect: { width: 1100, height: 400 } } as never],
            this as never,
          );
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const { addOpacity, lanes } = openTimeline();
    addOpacity();
    drag(pointAt(0), { clientX: 50, clientY: 0 }, { clientX: 175, clientY: 0 });
    vi.unstubAllGlobals();
    expect(lanes()[0]!.points[0].beat).toBe(2);
  });
});
