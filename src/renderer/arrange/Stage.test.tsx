import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { addArrangement, dropClips } from '../../domain/arrangement-edits';
import { addSurface } from '../../domain/map-edits';
import { createProjectStore } from '../../domain/project-store';
import { addScene } from '../../domain/scene-edits';
import { autoPlace, boundsOf, stageOutline } from '../../domain/stage';
import { placeSurfaces } from '../../domain/stage-edits';
import type { ScenePictures } from '../pictures/scene-pictures';
import { fakeClient, newProject } from '../test-kit';
import { createArrangeSession } from './arrange-session';
import { Stage, type StageLive, type StageParts } from './Stage';
import { createStageScenes, NO_STAGE_SCENES } from './stage-scenes';
import { fitStage, toPixels } from './stage-view';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const MAIN = id(0xe1);
const BAND = { left: 100, top: 50 };

class SizedObserver {
  constructor(
    private readonly report: (
      entries: { contentRect: DOMRectReadOnly }[],
    ) => void,
  ) {}
  observe() {
    this.report([
      { contentRect: { width: 800, height: 240 } as DOMRectReadOnly },
    ]);
  }
  disconnect() {
    return undefined;
  }
}

let thrown: unknown[] = [];
const keep = (event: ErrorEvent) => {
  thrown.push(event.error);
};

beforeEach(() => {
  thrown = [];
  window.addEventListener('error', keep);
  vi.stubGlobal('ResizeObserver', SizedObserver);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    ...BAND,
    x: BAND.left,
    y: BAND.top,
    width: 800,
    height: 240,
    right: BAND.left + 800,
    bottom: BAND.top + 240,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  window.removeEventListener('error', keep);
  vi.restoreAllMocks();
  expect(thrown).toEqual([]);
});

function setup(parts: Partial<StageParts> = {}, single = false) {
  const store = createProjectStore(newProject());
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  const output =
    store.getState().project.projectionArrangement.outputDestinations[0]!.id;
  if (!single) store.commit(addSurface(output, id(0x92)));
  store.commit(addArrangement(MAIN));
  const project = () => store.getState().project;
  const [one, two] = project().projectionArrangement.mappingSurfaces;
  store.commit(
    dropClips(
      MAIN,
      {
        surfaces: [one!.id],
        scene: id(0xa0),
        start: 0,
      },
      () => id(0xc01),
    ),
  );
  const session = createArrangeSession();
  const view = render(
    <Stage
      store={store}
      session={session}
      pictures={undefined}
      arrangement={project().arrangements[0]}
      editable
      {...parts}
    />,
  );
  const stage = project().projectionArrangement;
  const fit = fitStage(
    boundsOf(
      stage.mappingSurfaces.map((entry) => stageOutline(stage, [], entry)),
    )!,
    800,
    240,
  );
  const surface = (name: string) => screen.getByRole('button', { name });
  const page = ([x, y]: [number, number]) => ({
    clientX: BAND.left + x * fit.scale + fit.x,
    clientY: BAND.top + y * fit.scale + fit.y,
  });
  const auto = (index: number) =>
    autoPlace(stage, stage.mappingSurfaces[index]!);
  return {
    store,
    session,
    project,
    one: one!,
    two: two!,
    fit,
    surface,
    page,
    auto,
    view,
  };
}

const svg = () => document.querySelector('.arrange-stage svg')!;

const click = (target: Element, pointerId: number, more = {}) => {
  fireEvent.pointerDown(target, { button: 0, pointerId, ...more });
  fireEvent.pointerUp(svg(), { pointerId });
};

describe('the stage', () => {
  it('picks a surface on a click; Ctrl+click adds one or takes it out', () => {
    const { session, surface, one, two } = setup();
    click(surface('Surface 1'), 1);
    expect(surface('Surface 1')).toHaveAttribute('aria-pressed', 'true');
    click(surface('Surface 2'), 2, { ctrlKey: true });
    expect(session.getState().surfaces).toEqual([one.id, two.id]);
    click(surface('Surface 1'), 3, { ctrlKey: true });
    expect(session.getState().surfaces).toEqual([two.id]);
    fireEvent.pointerDown(surface('Surface 1'), { button: 2, pointerId: 4 });
    expect(session.getState().surfaces).toEqual([two.id]);
  });

  it('moves the picked surfaces together, one step on release; a still click picks one alone', () => {
    const { store, project, session, surface, page, auto, one, two } = setup();
    click(surface('Surface 1'), 1);
    click(surface('Surface 2'), 2, { ctrlKey: true });
    expect(project().stagePlaces).toEqual([]);
    const steps = store.getState().undoStack.length;
    fireEvent.pointerDown(surface('Surface 2'), {
      button: 0,
      pointerId: 3,
      ...page([auto(1).x, auto(1).y]),
    });
    fireEvent.pointerMove(svg(), { pointerId: 9, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(svg(), {
      pointerId: 3,
      ...page([auto(1).x + 0.5, auto(1).y + 0.25]),
    });
    fireEvent.pointerUp(svg(), { pointerId: 3 });
    expect(store.getState().undoStack).toHaveLength(steps + 1);
    const places = project().stagePlaces;
    expect(places.map((place) => place.surface)).toEqual([one.id, two.id]);
    expect(places[0]!.x).toBeCloseTo(auto(0).x + 0.5);
    expect(places[0]!.y).toBeCloseTo(auto(0).y + 0.25);
    expect(places[1]!.x).toBeCloseTo(auto(1).x + 0.5);
    click(surface('Surface 1'), 4, page([auto(0).x + 0.5, auto(0).y + 0.25]));
    expect(session.getState().surfaces).toEqual([one.id]);
    expect(store.getState().undoStack).toHaveLength(steps + 1);
  });

  it('nudges the picked surfaces with the arrows, ten times more with Shift', () => {
    const { project, surface, auto } = setup();
    fireEvent.keyDown(surface('Surface 1'), { key: 'ArrowRight' });
    expect(project().stagePlaces).toEqual([]);
    click(surface('Surface 1'), 1);
    fireEvent.keyDown(surface('Surface 1'), { key: 'ArrowRight' });
    fireEvent.keyDown(surface('Surface 1'), {
      key: 'ArrowDown',
      shiftKey: true,
    });
    fireEvent.keyDown(surface('Surface 1'), { key: 'x' });
    const [place] = project().stagePlaces;
    expect(place!.x).toBeCloseTo(auto(0).x + 0.01);
    expect(place!.y).toBeCloseTo(auto(0).y + 0.1);
  });

  it('resizes from a corner and turns with the round handle, around its center', () => {
    const { project, surface, page, auto } = setup();
    click(surface('Surface 1'), 1);
    const { x, y } = auto(0);
    const corner = document.querySelectorAll('.stage-corner')[2]!;
    fireEvent.pointerDown(corner, {
      button: 0,
      pointerId: 2,
      ...page([x + 0.2, y + 0.1]),
    });
    fireEvent.pointerMove(svg(), { pointerId: 2, ...page([x + 0.4, y + 0.2]) });
    fireEvent.pointerUp(svg(), { pointerId: 2 });
    expect(project().stagePlaces[0]!.size).toBeCloseTo(2);
    const knob = document.querySelector('.stage-turn')!;
    fireEvent.pointerDown(knob, {
      button: 0,
      pointerId: 3,
      ...page([x, y - 0.3]),
    });
    fireEvent.pointerMove(svg(), { pointerId: 3, ...page([x + 0.3, y]) });
    fireEvent.pointerUp(svg(), { pointerId: 3 });
    expect(project().stagePlaces[0]!.turn).toBeCloseTo(90);
  });

  it('names every surface; amber marks only the picked; the selected clip’s surface is dashed', () => {
    const { session, surface } = setup();
    const tags = () =>
      [...document.querySelectorAll('.stage-tag')].map((tag) => [
        tag.textContent,
        tag.classList.contains('picked'),
      ]);
    expect(tags()).toEqual([
      ['Surface 1', false],
      ['Surface 2', false],
    ]);
    expect(surface('Surface 1').getAttribute('class')).toBe('stage-surface');
    click(surface('Surface 2'), 1);
    expect(tags()).toEqual([
      ['Surface 1', false],
      ['Surface 2', true],
    ]);
    expect(surface('Surface 2')).toHaveClass('picked');
    expect(document.querySelector('.stage-name')).toBeNull();
    act(() => {
      session.setState({ clips: [id(0xc01)] });
    });
    expect(surface('Surface 1')).toHaveClass('played');
    expect(surface('Surface 1')).not.toHaveClass('picked');
  });

  it('only picks while protected: no move, no nudge, no handles, no drop', () => {
    const { project, session, surface, page, auto, one } = setup({
      editable: false,
    });
    click(surface('Surface 2'), 1, { ctrlKey: true });
    fireEvent.pointerDown(surface('Surface 1'), {
      button: 0,
      pointerId: 2,
      ...page([auto(0).x, auto(0).y]),
    });
    fireEvent.pointerMove(svg(), {
      pointerId: 2,
      ...page([auto(0).x + 1, auto(0).y]),
    });
    fireEvent.pointerUp(svg(), { pointerId: 2 });
    expect(session.getState().surfaces).toEqual([one.id]);
    fireEvent.keyDown(surface('Surface 1'), { key: 'ArrowRight' });
    expect(project().stagePlaces).toEqual([]);
    expect(document.querySelector('.stage-corner')).toBeNull();
    act(() => {
      session.setState({ dragging: id(0xa0) });
    });
    fireEvent.drop(surface('Surface 2'));
    expect(project().arrangements[0]!.clips).toHaveLength(1);
  });
});

describe('the standard binds on the stage', () => {
  const band = () => document.querySelector<HTMLElement>('.arrange-stage')!;
  const pick = (
    session: ReturnType<typeof setup>['session'],
    ids: string[],
  ) => {
    act(() => {
      session.setState({ surfaces: ids });
    });
  };

  it('clears the picked surfaces on a press on its empty space, not while a scene is dragged', () => {
    const { session, surface, one } = setup();
    click(surface('Surface 1'), 1);
    fireEvent.pointerDown(svg(), { button: 2, pointerId: 2 });
    expect(session.getState().surfaces).toEqual([one.id]);
    act(() => {
      session.setState({ dragging: id(0xa0) });
    });
    fireEvent.pointerDown(svg(), { button: 0, pointerId: 3 });
    expect(session.getState().surfaces).toEqual([one.id]);
    act(() => {
      session.setState({ dragging: undefined });
    });
    fireEvent.pointerDown(svg(), { button: 0, pointerId: 4 });
    expect(session.getState().surfaces).toEqual([]);
  });

  it('clears them on Escape; a press anywhere keeps the keys on the stage', () => {
    const { session, surface } = setup();
    expect(band()).toHaveAttribute('tabindex', '-1');
    click(surface('Surface 1'), 1);
    fireEvent.keyDown(surface('Surface 1'), { key: 'Enter' });
    expect(session.getState().surfaces).toHaveLength(1);
    fireEvent.keyDown(band(), { key: 'Escape' });
    expect(session.getState().surfaces).toEqual([]);
  });

  it('Escape drops a move, a resize and a turn: the places go back, with no step', () => {
    const { store, project, session, surface, page, auto, one } = setup();
    const steps = store.getState().undoStack.length;
    const { x, y } = auto(0);
    const starts: [() => Element, [number, number]][] = [
      [() => surface('Surface 1'), [x, y]],
      [
        () => document.querySelectorAll('.stage-corner')[2]!,
        [x + 0.2, y + 0.1],
      ],
      [() => document.querySelector('.stage-turn')!, [x, y - 0.3]],
    ];
    for (const [part, from] of starts) {
      fireEvent.pointerDown(part(), { button: 0, pointerId: 2, ...page(from) });
      fireEvent.pointerMove(svg(), {
        pointerId: 2,
        ...page([from[0] + 0.3, from[1] + 0.2]),
      });
      const shown = surface('Surface 1').getAttribute('points');
      fireEvent.keyDown(band(), { key: 'Escape' });
      expect(surface('Surface 1').getAttribute('points')).not.toBe(shown);
      fireEvent.pointerUp(svg(), { pointerId: 2 });
    }
    expect(project().stagePlaces).toEqual([]);
    expect(store.getState().undoStack).toHaveLength(steps);
    expect(session.getState().surfaces).toEqual([one.id]);
  });

  it('locks a move to where it went furthest while Shift is held', () => {
    const { project, surface, page, auto } = setup();
    const { x, y } = auto(0);
    const moved = (to: [number, number], shiftKey: boolean) => {
      fireEvent.pointerDown(surface('Surface 1'), {
        button: 0,
        pointerId: 2,
        ...page([x, y]),
      });
      fireEvent.pointerMove(svg(), { pointerId: 2, shiftKey, ...page(to) });
      const points = surface('Surface 1').getAttribute('points');
      fireEvent.keyDown(band(), { key: 'Escape' });
      fireEvent.pointerUp(svg(), { pointerId: 2 });
      return points;
    };
    expect(moved([x + 0.5, y + 0.25], true)).toBe(moved([x + 0.5, y], false));
    expect(moved([x + 0.1, y - 0.4], true)).toBe(moved([x, y - 0.4], false));
    fireEvent.pointerDown(surface('Surface 1'), {
      button: 0,
      pointerId: 3,
      ...page([x, y]),
    });
    fireEvent.pointerMove(svg(), {
      pointerId: 3,
      shiftKey: true,
      ...page([x + 0.1, y - 0.4]),
    });
    fireEvent.pointerUp(svg(), { pointerId: 3 });
    expect(project().stagePlaces[0]!.x).toBeCloseTo(x);
    expect(project().stagePlaces[0]!.y).toBeCloseTo(y - 0.4);
  });

  it('nudges a tenth of a step with Alt and the arrows', () => {
    const { project, surface, auto } = setup();
    click(surface('Surface 1'), 1);
    fireEvent.keyDown(surface('Surface 1'), { key: 'ArrowLeft', altKey: true });
    expect(project().stagePlaces[0]!.x).toBeCloseTo(auto(0).x - 0.001, 6);
  });

  it('protected, still clears; locked, a press and Escape do nothing', () => {
    const { session, one, view } = setup({ editable: false });
    expect(
      screen.getByRole('button', { name: 'Surface 1' }).dataset.tip,
    ).toBeUndefined();
    pick(session, [one.id]);
    fireEvent.pointerDown(svg(), { button: 0, pointerId: 1 });
    expect(session.getState().surfaces).toEqual([]);
    pick(session, [one.id]);
    fireEvent.keyDown(band(), { key: 'Escape' });
    expect(session.getState().surfaces).toEqual([]);
    view.unmount();
    const locked = setup({ locked: true });
    pick(locked.session, [locked.one.id]);
    fireEvent.pointerDown(svg(), { button: 0, pointerId: 1 });
    fireEvent.keyDown(band(), { key: 'Escape' });
    expect(locked.session.getState().surfaces).toEqual([locked.one.id]);
    expect(
      screen.getByRole('img', { name: 'Surface 1' }).dataset.tip,
    ).toBeUndefined();
  });

  it('a surface names its drag bind while it may move', () => {
    const { surface } = setup();
    expect(surface('Surface 1').dataset.tip).toBe(
      'Shift+drag: lock the direction',
    );
  });
});

describe('what the stage shows', () => {
  const pictures = createStore(() => ({
    loaded: true,
    urls: { [id(0xa0)]: 'blob:scene-2' },
    pictured: new Map(),
  })) as unknown as ScenePictures;
  const fills = () =>
    [...document.querySelectorAll('.stage-fill')].map((fill) =>
      fill.getAttribute('href'),
    );

  it('with no arrangement, fills the surfaces with the scenes held for it', () => {
    setup({
      pictures,
      arrangement: undefined,
      held: new Map([[id(0x92), id(0xa0)]]),
    });
    expect(fills()).toEqual(['blob:scene-2']);
  });

  it('fills each surface with its scene at the cursor; a gap or no clip shows nothing', () => {
    const { session } = setup({ pictures });
    expect(fills()).toEqual(['blob:scene-2']);
    act(() => {
      session.setState({ cursor: 20 });
    });
    expect(fills()).toEqual([]);
  });

  it('follows the playhead while the arrangement plays', async () => {
    let played: number | undefined = 20;
    setup({ pictures, played: () => played });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(fills()).toEqual([]);
    played = 2;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(fills()).toEqual(['blob:scene-2']);
  });
});

describe('a scene dropped on the stage', () => {
  const drop = (target: Element) => {
    const over = createEvent.dragOver(target);
    fireEvent(target, over);
    expect(over.defaultPrevented).toBe(true);
    fireEvent.drop(target);
  };

  it('adds a clip at the cursor; on a picked surface, one on each picked', () => {
    const { project, session, surface, one, two } = setup();
    act(() => {
      session.setState({ dragging: id(0xa0), cursor: 32 });
    });
    drop(surface('Surface 2'));
    const clips = () =>
      project().arrangements[0]!.clips.map((clip) => [
        clip.surface,
        clip.start,
      ]);
    expect(clips()).toEqual([
      [one.id, 0],
      [two.id, 32],
    ]);
    click(surface('Surface 1'), 1);
    click(surface('Surface 2'), 2, { ctrlKey: true });
    act(() => {
      session.setState({ cursor: 48 });
    });
    drop(surface('Surface 1'));
    expect(clips()).toEqual([
      [one.id, 0],
      [two.id, 32],
      [one.id, 48],
      [two.id, 48],
    ]);
  });

  it('is not taken with no arrangement open', () => {
    const { project, session, surface } = setup({ arrangement: undefined });
    act(() => {
      session.setState({ dragging: id(0xa0), cursor: 32 });
    });
    const before = project();
    fireEvent.drop(surface('Surface 2'));
    expect(project()).toBe(before);
  });

  it('is not taken while no scene is dragged', () => {
    const { surface } = setup();
    const over = createEvent.dragOver(surface('Surface 1'));
    fireEvent(surface('Surface 1'), over);
    expect(over.defaultPrevented).toBe(false);
  });
});

describe('the stage, measured by hand', () => {
  const left = 400 - (16 / 9) * 96;
  const right = 400 + (16 / 9) * 96;
  const numbers = (element: Element | null, ...names: string[]) =>
    names.map((name) => Number(element?.getAttribute(name)));

  it('draws nothing before the band is measured', () => {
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
    setup();
    expect(document.querySelector('.arrange-stage svg')).toBeNull();
  });

  it('puts the picked surface’s corners and turn handle around it, its name in its corner', () => {
    const { surface } = setup({}, true);
    expect(surface('Surface 1')).toHaveAttribute('tabindex', '0');
    click(surface('Surface 1'), 1);
    const corners = [...document.querySelectorAll('.stage-corner')].map(
      (corner) => numbers(corner, 'x', 'y'),
    );
    const expected = [
      [left, 24],
      [right, 24],
      [right, 216],
      [left, 216],
    ];
    corners.forEach(([x, y], index) => {
      expect(x).toBeCloseTo(expected[index]![0]! - 4);
      expect(y).toBeCloseTo(expected[index]![1]! - 4);
    });
    const [cx, cy] = numbers(document.querySelector('.stage-turn'), 'cx', 'cy');
    expect(cx).toBeCloseTo(400);
    expect(cy).toBeCloseTo(4);
    const line = numbers(
      document.querySelector('line.stage-box'),
      'x1',
      'y1',
      'x2',
      'y2',
    );
    [400, 24, 400, 4].forEach((value, index) => {
      expect(line[index]).toBeCloseTo(value);
    });
    const tag = document.querySelector<HTMLElement>('.stage-tag')!;
    expect(parseFloat(tag.style.left)).toBeCloseTo(left + 4);
    expect(parseFloat(tag.style.top)).toBeCloseTo(28);
  });

  it('puts the turn handle beyond its turned top, away from its center', () => {
    const { store, surface, auto } = setup({}, true);
    act(() => {
      store.commit(placeSurfaces([{ ...auto(0), turn: 90 }]));
    });
    click(surface('Surface 1'), 1);
    const [cx, cy] = numbers(document.querySelector('.stage-turn'), 'cx', 'cy');
    expect(cx).toBeCloseTo(474);
    expect(cy).toBeCloseTo(120);
  });

  it('fills the surface with its picture over its box', () => {
    const pictures = createStore(() => ({
      loaded: true,
      urls: { [id(0xa0)]: 'blob:scene-2' },
      pictured: new Map(),
    })) as unknown as ScenePictures;
    setup({ pictures }, true);
    const fill = numbers(
      document.querySelector('.stage-fill'),
      'x',
      'y',
      'width',
      'height',
    );
    [left, 24, right - left, 192].forEach((value, index) => {
      expect(fill[index]).toBeCloseTo(value);
    });
  });

  it('shows a dragged surface where the pointer is, before the release', () => {
    const { store, project, surface, page, auto } = setup();
    act(() => {
      store.commit(placeSurfaces([{ ...auto(0), x: auto(0).x + 0.1 }]));
    });
    const from = page([auto(0).x + 0.1, auto(0).y]);
    fireEvent.pointerDown(surface('Surface 1'), {
      button: 0,
      pointerId: 1,
      ...from,
    });
    const before = surface('Surface 1').getAttribute('points');
    fireEvent.pointerMove(svg(), {
      pointerId: 1,
      ...page([auto(0).x + 0.6, auto(0).y]),
    });
    expect(surface('Surface 1').getAttribute('points')).not.toBe(before);
    expect(project().stagePlaces[0]!.x).toBeCloseTo(auto(0).x + 0.1);
  });

  it('keeps a pressed group picked while it moves', () => {
    const { session, surface, one, two } = setup();
    click(surface('Surface 1'), 1);
    click(surface('Surface 2'), 2, { ctrlKey: true });
    expect(document.querySelectorAll('.stage-tag.picked')).toHaveLength(2);
    fireEvent.pointerDown(surface('Surface 1'), { button: 0, pointerId: 3 });
    expect(session.getState().surfaces).toEqual([two.id, one.id]);
  });
});

describe('live pictures on the stage', () => {
  function live(more: Partial<StageLive> = {}) {
    const fake = fakeClient();
    const run = createStore(() => ({
      picks: new Map<string, string | null>(),
      fades: new Map(),
      onAir: false,
    }));
    const playing = createStore(() => ({
      playing: undefined as { id: string } | undefined,
    }));
    const scenes = createStageScenes();
    const parts: StageLive = {
      client: fake.client,
      run,
      playing,
      scenes,
      shown: true,
      ...more,
    };
    return { parts, calls: fake.calls, run, playing, scenes };
  }
  const canvas = () => document.querySelector('canvas.stage-canvas');
  const fills = () => document.querySelectorAll('.stage-fill');
  const routes = (calls: ReturnType<typeof live>['calls']) =>
    calls.stage.at(-1)?.map((surface) => surface.routes[0]?.key ?? null);

  it('renders the scenes at the cursor, stopped Off Air, and asks Prepare for them', () => {
    const show = live();
    const { session, one } = setup({ live: show.parts });
    expect(canvas()).not.toBeNull();
    expect(fills()).toHaveLength(0);
    expect(show.calls.targets).toContainEqual({ kind: 'stage' });
    expect(routes(show.calls)).toEqual([id(0xa0), null]);
    expect([...show.scenes.getState()]).toEqual([[one.id, id(0xa0)]]);
    act(() => {
      session.setState({ cursor: 20 });
    });
    expect(routes(show.calls)).toEqual([null, null]);
    expect([...show.scenes.getState().values()]).toEqual([null]);
  });

  it('puts each picture in its outline, as the band shows it', () => {
    const show = live();
    const { project, one, fit } = setup({ live: show.parts });
    const stage = project().projectionArrangement;
    expect(show.calls.stage.at(-1)?.[0]?.corners).toEqual(
      stageOutline(stage, [], one).map((point) => {
        const [x, y] = toPixels(point, fit);
        return [x / 800, y / 240];
      }),
    );
  });

  it('shows what each surface projects now while its arrangement plays', () => {
    const show = live();
    const { one, two } = setup({ live: show.parts });
    act(() => {
      show.playing.setState({ playing: { id: MAIN } });
      show.run.setState({
        picks: new Map([
          [one.id, null],
          [two.id, id(0xa0)],
        ]),
      });
    });
    expect(routes(show.calls)).toEqual([null, id(0xa0)]);
    expect(show.scenes.getState()).toBe(NO_STAGE_SCENES);
    act(() => {
      show.run.setState({ onAir: true });
    });
    expect(canvas()).not.toBeNull();
  });

  it('shows what each surface projects On Air, and with no arrangement open; nothing is asked of Prepare', () => {
    for (const onAir of [true, false]) {
      const show = live();
      show.run.setState({ onAir, picks: new Map([[id(0x92), id(0xa0)]]) });
      const { view } = setup({
        live: show.parts,
        ...(!onAir && { arrangement: undefined }),
      });
      expect(canvas()).not.toBeNull();
      expect(routes(show.calls)).toEqual([null, id(0xa0)]);
      expect(show.scenes.getState()).toBe(NO_STAGE_SCENES);
      view.unmount();
    }
  });

  it('with no arrangement, renders the scenes held for it while stopped Off Air; playing or On Air, what projects', () => {
    const show = live();
    const { one, two } = setup({
      live: show.parts,
      arrangement: undefined,
      held: new Map([[id(0x92), id(0xa0)]]),
    });
    expect(canvas()).not.toBeNull();
    expect(routes(show.calls)).toEqual([null, id(0xa0)]);
    expect([...show.scenes.getState()]).toEqual([[two.id, id(0xa0)]]);
    act(() => {
      show.run.setState({ picks: new Map([[one.id, id(0xa0)]]) });
      show.playing.setState({ playing: { id: MAIN } });
    });
    expect(routes(show.calls)).toEqual([id(0xa0), null]);
    expect(show.scenes.getState()).toBe(NO_STAGE_SCENES);
    act(() => {
      show.playing.setState({ playing: undefined });
    });
    expect(routes(show.calls)).toEqual([null, id(0xa0)]);
    act(() => {
      show.run.setState({ onAir: true });
    });
    expect(routes(show.calls)).toEqual([id(0xa0), null]);
  });

  it('keeps the stills while hidden: nothing drawn or asked', () => {
    const show = live({ shown: false });
    setup({ live: show.parts, pictures: stills });
    expect(canvas()).toBeNull();
    expect(fills()).toHaveLength(1);
    expect(show.calls.targets).not.toContainEqual({ kind: 'stage' });
    expect(show.scenes.getState()).toBe(NO_STAGE_SCENES);
  });

  it('moves the live picture with a dragged surface, before the release', () => {
    const show = live();
    const { surface, page, auto } = setup({ live: show.parts });
    fireEvent.pointerDown(surface('Surface 1'), {
      button: 0,
      pointerId: 1,
      ...page([auto(0).x, auto(0).y]),
    });
    const before = show.calls.stage.at(-1)?.[0]?.corners;
    fireEvent.pointerMove(svg(), {
      pointerId: 1,
      ...page([auto(0).x + 0.5, auto(0).y]),
    });
    expect(show.calls.stage.at(-1)?.[0]?.corners).not.toEqual(before);
  });

  it('never asks for nothing while the cursor moves', () => {
    const show = live();
    const { session } = setup({ live: show.parts });
    const asked: number[] = [];
    show.scenes.subscribe((state) => asked.push(state.size));
    act(() => {
      session.setState({ cursor: 20 });
    });
    act(() => {
      session.setState({ cursor: 2 });
    });
    expect(asked).toEqual([1, 1]);
  });

  it('stops asking once it goes', () => {
    const show = live();
    const { view } = setup({ live: show.parts });
    expect(show.scenes.getState().size).toBe(1);
    view.unmount();
    expect(show.scenes.getState()).toBe(NO_STAGE_SCENES);
  });
});

const stills = createStore(() => ({
  loaded: true,
  urls: { [id(0xa0)]: 'blob:scene-2' },
  pictured: new Map(),
})) as unknown as ScenePictures;
