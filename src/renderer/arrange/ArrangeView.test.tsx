import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import {
  addArrangement,
  dropClips,
  setArrangementEnd,
  setArrangementLength,
  setArrangementUnit,
  setClipLength,
  setClipTransition,
} from '../../domain/arrangement-edits';
import { addSurface, deleteSurface } from '../../domain/map-edits';
import { createProjectStore } from '../../domain/project-store';
import { addScene, setTransition } from '../../domain/scene-edits';
import { enter, groupAction, newProject, pressGroupAction } from '../test-kit';
import { createArrangeSession } from './arrange-session';
import { ArrangeTabs } from './ArrangeTabs';
import { createStore } from 'zustand/vanilla';
import type { ScenePictures } from '../pictures/scene-pictures';
import { dropPlace } from './ArrangeTracks';
import { ArrangeView, type ArrangeParts } from './ArrangeView';
import { ClipSide } from './ArrangeClips';

class SizedObserver {
  constructor(
    private readonly report: (
      entries: { contentRect: DOMRectReadOnly }[],
    ) => void,
  ) {}
  observe() {
    this.report([
      { contentRect: { width: 800, height: 400 } as DOMRectReadOnly },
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
});
afterEach(() => {
  window.removeEventListener('error', keep);
  expect(thrown).toEqual([]);
});

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

const MAIN = id(0xe1);

function setup(parts: Partial<ArrangeParts> = {}, length = 64) {
  const store = createProjectStore(newProject());
  store.commit(
    addScene({ scene: id(0xa0), layer: id(0xa1), source: id(0xa2) }),
  );
  const output =
    store.getState().project.projectionArrangement.outputDestinations[0]!.id;
  store.commit(addSurface(output, id(0x92)));
  const surface = store.getState().project.projectionArrangement
    .mappingSurfaces[0]!.id as string;
  store.commit(addArrangement(MAIN));
  store.commit(setArrangementLength(MAIN, length));
  let next = 0xc00;
  for (const start of [0, 32]) {
    store.commit(
      dropClips(
        MAIN,
        {
          surfaces: [surface],
          scene: id(0xa0),
          start,
        },
        () => id((next += 1)),
      ),
    );
  }
  const session = createArrangeSession();
  const onRename = vi.fn();
  render(
    <ArrangeView
      parts={{
        store,
        session,
        pictures: undefined,
        bpm: () => 120,
        onAir: false,
        editable: true,
        onRename,
        ...parts,
      }}
    />,
  );
  const project = () => store.getState().project;
  const clips = () => project().arrangements[0]!.clips;
  const clip = (index: number) =>
    screen.getAllByRole('button', { name: 'Clip Scene 2' })[index]!;
  return { store, session, onRename, project, clips, clip, surface };
}

describe('the Timeline view', () => {
  it('moves a clip with the pointer by snapped steps; a click alone selects it', () => {
    const { session, clips, clip } = setup();
    fireEvent.pointerDown(clip(0), { button: 0, pointerId: 3, clientX: 0 });
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
    fireEvent.pointerMove(clip(0), { pointerId: 3, clientX: 95 });
    fireEvent.pointerMove(clip(0), { pointerId: 9, clientX: 300 });
    fireEvent.pointerUp(clip(0), { pointerId: 3, clientX: 95 });
    expect(clips()[0]!.start).toBe(8);
    fireEvent.pointerDown(clip(0), { button: 0, pointerId: 4, clientX: 0 });
    fireEvent.pointerUp(clip(0), { pointerId: 4, clientX: 0 });
    expect(clips()[0]!.start).toBe(8);
    fireEvent.pointerDown(clip(0), { button: 2, pointerId: 5 });
  });

  it('moves the selected clip with the arrows; other keys do nothing', () => {
    const { clips, clip } = setup();
    fireEvent.keyDown(clip(0), { key: 'ArrowRight' });
    expect(clips()[0]!.start).toBe(4);
    fireEvent.keyDown(clip(0), { key: 'ArrowLeft' });
    expect(clips()[0]!.start).toBe(0);
    fireEvent.keyDown(clip(0), { key: 'x' });
    expect(clips()).toHaveLength(2);
    fireEvent.keyDown(clip(1), { key: 'Backspace' });
    expect(clips()).toHaveLength(1);
  });

  it('leaves clips alone while it may not change them', () => {
    const { clips, clip, session } = setup({ editable: false, onAir: true });
    fireEvent.pointerDown(clip(0), { button: 0, pointerId: 3, clientX: 0 });
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
    fireEvent.pointerMove(clip(0), { pointerId: 3, clientX: 95 });
    fireEvent.pointerUp(clip(0), { pointerId: 3, clientX: 95 });
    fireEvent.keyDown(clip(0), { key: 'Delete' });
    expect(clips()).toHaveLength(2);
    expect(clips()[0]!.start).toBe(0);
  });

  it('keeps the cursor at its place when the arrangement counts in another unit, and back with Undo', () => {
    const { store, session } = setup();
    act(() => {
      session.setState({ cursor: 16 });
    });
    act(() => {
      store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    });
    expect(session.getState().cursor).toBe(8);
    act(() => {
      store.commit(setArrangementUnit(MAIN, 'minutes', 120));
    });
    expect(session.getState().cursor).toBe(8);
    act(() => {
      store.undo();
      store.undo();
    });
    expect(session.getState().cursor).toBe(16);
  });

  it('sets the cursor where the ruler is clicked or dragged, snapped', () => {
    const { session } = setup();
    const ruler = screen.getByRole('group', {
      name: 'Ruler. Click to set the cursor.',
    });
    fireEvent.pointerDown(ruler, { button: 0, pointerId: 1, clientX: 170 });
    expect(session.getState().cursor).toBe(16);
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 330 });
    expect(session.getState().cursor).toBe(32);
    fireEvent.pointerUp(ruler, { pointerId: 1 });
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 500 });
    expect(session.getState().cursor).toBe(32);
    fireEvent.pointerDown(ruler, { button: 2, pointerId: 2, clientX: 600 });
    expect(session.getState().cursor).toBe(32);
  });

  it('changes its length, its end and Snap; a length past the limit is refused', () => {
    const { project, session } = setup();
    const length = screen.getByRole('textbox', { name: 'Length (bars)' });
    enter(length, '8');
    expect(project().arrangements[0]!.length).toBe(32);
    enter(length, '1000');
    expect(project().arrangements[0]!.length).toBe(32);
    fireEvent.click(
      within(screen.getByRole('group', { name: 'At the end' })).getByRole(
        'button',
        { name: 'Hold' },
      ),
    );
    expect(project().arrangements[0]!.atEnd).toBe('hold');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Snap' })).getByRole('button', {
        name: '1/2',
      }),
    );
    expect(session.getState().snaps.bars).toBe('1/2');
  });

  it('renames through its tab, duplicates and opens the copy, deletes in two clicks', () => {
    const { project, session, onRename } = setup();
    const actions = screen.getByRole('region', { name: 'Arrangement' });
    pressGroupAction(actions, 'Actions for Arrangement 1', 'Rename');
    expect(onRename).toHaveBeenCalledWith(MAIN);
    pressGroupAction(actions, 'Actions for Arrangement 1', 'Duplicate');
    const copy = project().arrangements[1]!;
    expect(copy.name).toBe('Arrangement 1 copy');
    expect(session.getState().open).toBe(copy.id);
    pressGroupAction(actions, 'Actions for Arrangement 1 copy', 'Delete');
    expect(project().arrangements.map((entry) => entry.id)).toEqual([MAIN]);
    expect(session.getState().open).toBe(MAIN);
  });

  it('zooms with its buttons and Ctrl and the wheel, and scrolls with its slider', () => {
    const { clip } = setup();
    const left = () => clip(1).style.left;
    expect(left()).toBe('320px');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(left()).toBe('320px');
    const body = document.querySelector('.arrange-body')!;
    const wheel = (deltaY: number, ctrlKey: boolean) => {
      const event = createEvent.wheel(body, { deltaY });
      Object.defineProperties(event, {
        ctrlKey: { value: ctrlKey },
        clientX: { value: 160 },
      });
      fireEvent(body, event);
    };
    wheel(-1, true);
    expect(left()).toBe('400px');
    wheel(1, false);
    expect(left()).toBe('400px');
    const slider = () =>
      screen.getByRole('slider', { name: 'Scroll through time' });
    fireEvent.click(screen.getByRole('button', { name: 'Fit arrangement' }));
    expect(left()).toBe('320px');
    fireEvent.change(slider(), { target: { value: '20' } });
    expect(left()).toBe('320px');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.change(slider(), { target: { value: '20' } });
    expect(left()).toBe('460px');
    expect(slider()).toHaveAttribute('max', '320');
  });
});

describe('a clip’s start and end parts', () => {
  const part = (clip: HTMLElement, side: 'start' | 'end') =>
    clip.querySelector<HTMLElement>(`.clip-side.${side}`)!;
  const click = (clip: HTMLElement, side: 'start' | 'end', pointerId = 21) => {
    fireEvent.pointerDown(part(clip, side), {
      button: 0,
      pointerId,
      clientX: 5,
    });
    fireEvent.pointerUp(part(clip, side), { pointerId, clientX: 5 });
  };
  const list = (side: 'Start' | 'End') =>
    screen.queryByRole('listbox', { name: `${side} of the clip Scene 2` });
  const lines = (side: 'Start' | 'End') =>
    within(list(side)!)
      .getAllByRole('option')
      .map((line) => line.textContent);
  const choose = (side: 'Start' | 'End', name: string) => {
    fireEvent.click(within(list(side)!).getByRole('option', { name }));
  };

  it('shows the show’s start and end, muted; its own in the text color', () => {
    const { store, clip, clips } = setup();
    expect(part(clip(0), 'start')).toHaveAttribute('data-tip', 'Start: Cut');
    expect(part(clip(0), 'end')).toHaveAttribute('data-tip', 'End: Cut');
    expect(part(clip(0), 'start')).not.toHaveClass('own');
    act(() => {
      store.commit(setTransition('start', { kind: 'crossfade' }));
      store.commit(
        setClipTransition(MAIN, new Set([clips()[0]!.id]), 'end', {
          kind: 'fade',
          length: 2,
        }),
      );
    });
    expect(part(clip(0), 'start')).toHaveAttribute(
      'data-tip',
      'Start: Crossfade',
    );
    expect(part(clip(0), 'end')).toHaveAttribute('data-tip', 'End: Fade');
    expect(part(clip(0), 'end')).toHaveClass('own');
    expect(part(clip(1), 'end')).toHaveAttribute('data-tip', 'End: Cut');
    expect(part(clip(1), 'end')).not.toHaveClass('own');
  });

  const ownSides = (
    store: ReturnType<typeof setup>['store'],
    clip: string,
    start: { kind: 'fade' | 'crossfade' | 'cut'; length: number },
    end: { kind: 'fade' | 'cut'; length: number },
  ) => {
    act(() => {
      store.commit(setClipTransition(MAIN, new Set([clip]), 'start', start));
      store.commit(setClipTransition(MAIN, new Set([clip]), 'end', end));
    });
  };
  const strokes = (side: HTMLElement) => side.querySelectorAll('line').length;

  it('a Fade or Crossfade part is as wide as its beats, never under a Cut part, with a line over it', () => {
    const { store, clip, clips } = setup();
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 4 },
      { kind: 'fade', length: 1 },
    );
    expect(part(clip(0), 'start').style.width).toBe('40px');
    expect(strokes(part(clip(0), 'start'))).toBe(1);
    expect(part(clip(0), 'end').style.width).toBe('24px');
    expect(strokes(part(clip(0), 'end'))).toBe(1);
    expect(part(clip(0), 'start')).toHaveAttribute('data-tip', 'Start: Fade');
    expect(part(clip(0), 'start')).not.toHaveClass('kept');
    expect(part(clip(1), 'start').style.width).toBe('24px');
    expect(part(clip(1), 'start')).toHaveClass('kept');
    expect(strokes(part(clip(1), 'start'))).toBe(0);
    expect(part(clip(1), 'start').querySelector('svg')).not.toBeNull();
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'crossfade', length: 2 },
      { kind: 'cut', length: 1 },
    );
    expect(part(clip(0), 'start').style.width).toBe('24px');
    expect(strokes(part(clip(0), 'start'))).toBe(2);
    expect(part(clip(0), 'end').style.width).toBe('24px');
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 1 },
      { kind: 'cut', length: 1 },
    );
    expect(part(clip(0), 'start').style.width).toBe('24px');
    expect(strokes(part(clip(0), 'start'))).toBe(1);
  });

  it('a press anywhere on a wide part opens its list, on its line too', () => {
    const { store, clip, clips } = setup();
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 8 },
      { kind: 'cut', length: 1 },
    );
    const line = part(clip(0), 'start').querySelector('line')!;
    fireEvent.pointerDown(line, { button: 0, pointerId: 31, clientX: 60 });
    fireEvent.pointerUp(line, { pointerId: 31, clientX: 60 });
    expect(list('Start')).not.toBeNull();
  });

  it('draws the played length: two long sides on a short clip share it', () => {
    const { store, clip, clips } = setup();
    act(() => {
      store.commit(setClipLength(MAIN, clips()[0]!.id, 8));
    });
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 16 },
      { kind: 'fade', length: 8 },
    );
    expect(part(clip(0), 'start').style.width).toBe('53.333px');
    expect(part(clip(0), 'end').style.width).toBe('26.667px');
  });

  it('under 28 px between the parts, the picture goes and the name stays', () => {
    const { store, clip, clips } = setup();
    const face = () => clip(0).querySelector('.clip-face')!;
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 8 },
      { kind: 'fade', length: 5 },
    );
    expect(face().querySelector('.clip-picture')).not.toBeNull();
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 8 },
      { kind: 'fade', length: 6 },
    );
    expect(face().querySelector('.clip-picture')).toBeNull();
    expect(face()).toHaveClass('bare');
    expect(face()).toHaveTextContent('Scene 2');
  });

  it('a side that is not played keeps its kind at a Cut part’s width', () => {
    const { store, clip, clips } = setup({}, 16);
    act(() => {
      store.commit(setArrangementEnd(MAIN, 'hold'));
    });
    ownSides(
      store,
      clips()[0]!.id,
      { kind: 'fade', length: 2 },
      { kind: 'fade', length: 4 },
    );
    expect(part(clip(0), 'end')).toHaveAttribute('data-tip', 'End: Fade');
    expect(part(clip(0), 'end').style.width).toBe('');
    expect(strokes(part(clip(0), 'end'))).toBe(0);
  });

  it('zoomed in, a side that is not played still takes a Cut part’s width only', () => {
    const { store, clip, clips } = setup({}, 48);
    act(() => {
      store.commit(setArrangementEnd(MAIN, 'hold'));
    });
    ownSides(
      store,
      clips()[1]!.id,
      { kind: 'fade', length: 15.1 },
      { kind: 'fade', length: 4 },
    );
    for (let times = 0; times < 4; times += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    }
    const width = parseFloat(clip(1).style.width);
    expect(width / 16).toBeGreaterThan(24);
    expect(part(clip(1), 'end').style.width).toBe('');
    expect(width - parseFloat(part(clip(1), 'start').style.width)).toBeCloseTo(
      60.75,
    );
    expect(clip(1).querySelector('.clip-face')).not.toHaveClass('bare');
  });

  it('counting seconds, a part is as wide as its seconds at any tempo, or with none known', () => {
    for (const bpm of [120, 60, 0]) {
      const { store, clip, clips } = setup({ bpm: () => bpm });
      act(() => {
        store.commit(setArrangementUnit(MAIN, 'seconds', 120));
        store.commit(setTransition('end', { kind: 'fade', seconds: 3 }));
      });
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 2 },
        { kind: 'cut', length: 1 },
      );
      expect(clip(0).style.width).toBe('160px');
      expect(part(clip(0), 'start').style.width).toBe('40px');
      expect(part(clip(0), 'start')).toHaveAttribute('data-tip', 'Start: Fade');
      expect(strokes(part(clip(0), 'start'))).toBe(1);
      expect(part(clip(1), 'end').style.width).toBe('60px');
      cleanup();
    }
  });

  it('a clip under 72 px keeps its picture and drops both parts', () => {
    const { store, clip, clips } = setup();
    act(() => {
      store.commit(setClipLength(MAIN, clips()[0]!.id, 7.2));
    });
    expect(clip(0).querySelectorAll('.clip-side')).toHaveLength(2);
    act(() => {
      store.commit(setClipLength(MAIN, clips()[0]!.id, 7));
    });
    expect(clip(0).querySelectorAll('.clip-side')).toHaveLength(0);
    expect(clip(0).querySelector('.clip-picture')).not.toBeNull();
    expect(clip(0).querySelector('.clip-face')).not.toHaveClass('bare');
  });

  it('a click on a part opens its list: Show default, then the kinds; Crossfade is a start only', () => {
    const { clip, session, clips } = setup();
    click(clip(0), 'start');
    expect(lines('Start')).toEqual([
      'Show default',
      'Cut',
      'Fade',
      'Crossfade',
    ]);
    expect(part(clip(0), 'start')).toHaveClass('open');
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
    expect(
      within(list('Start')!).getByRole('option', { name: 'Show default' }),
    ).toHaveAttribute('aria-selected', 'true');
    click(clip(0), 'end');
    expect(list('Start')).toBeNull();
    expect(lines('End')).toEqual(['Show default', 'Cut', 'Fade']);
    expect(part(clip(0), 'start')).not.toHaveClass('open');
    expect(part(clip(0), 'end')).toHaveClass('open');
  });

  it('a list follows its part when a redraw moves the part', () => {
    let left = 100;
    const rect = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        const x = this.hasAttribute('data-side') ? left : 0;
        return {
          left: x,
          right: x,
          x,
          top: 50,
          bottom: 70,
          y: 50,
          width: 0,
          height: 20,
          toJSON: () => ({}),
        };
      });
    onTestFinished(() => {
      rect.mockRestore();
    });
    const { clip } = setup();
    click(clip(0), 'start');
    const place = () =>
      list('Start')!.closest<HTMLElement>('.pop-list')!.style.left;
    expect(place()).toBe('100px');
    left = 300;
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(place()).toBe('300px');
  });

  it('a kind sets the clip’s own side, with the show’s length; Show default takes it back', () => {
    const { store, clip, clips } = setup();
    act(() => {
      store.commit(setTransition('start', { beats: 3 }));
    });
    click(clip(0), 'start');
    choose('Start', 'Fade');
    expect(clips()[0]!.transitions).toEqual({
      start: { kind: 'fade', length: 3 },
    });
    expect(list('Start')).not.toBeNull();
    expect(part(clip(0), 'start')).toHaveClass('own');
    expect(within(list('Start')!).queryByRole('textbox')).toBeNull();
    choose('Start', 'Cut');
    expect(clips()[0]!.transitions.start).toEqual({ kind: 'cut', length: 3 });
    act(() => {
      store.commit(setTransition('start', { beats: 5 }));
    });
    choose('Start', 'Fade');
    expect(clips()[0]!.transitions.start).toEqual({ kind: 'fade', length: 3 });
    choose('Start', 'Show default');
    expect(clips()[0]!.transitions).toEqual({});
    expect(clips()[1]!.transitions).toEqual({});
  });

  it('with several clips selected, a choice goes to the same side of all, in one step', () => {
    const { store, session, clip, clips } = setup();
    act(() => {
      session.setState({ clips: clips().map((entry) => entry.id) });
    });
    click(clip(1), 'end');
    expect(session.getState().clips).toHaveLength(2);
    choose('End', 'Fade');
    const fade = { end: { kind: 'fade', length: 1 } };
    expect(clips().map((entry) => entry.transitions)).toEqual([fade, fade]);
    act(() => {
      store.undo();
    });
    expect(clips().map((entry) => entry.transitions)).toEqual([{}, {}]);
  });

  it('a clip outside the selection changes alone, and comes selected', () => {
    const { session, clip, clips } = setup();
    act(() => {
      session.setState({ clips: [clips()[0]!.id] });
    });
    click(clip(1), 'end');
    expect(session.getState().clips).toEqual([clips()[1]!.id]);
    choose('End', 'Fade');
    expect(clips().map((entry) => entry.transitions)).toEqual([
      {},
      { end: { kind: 'fade', length: 1 } },
    ]);
  });

  describe('a drag of a part’s inner edge', () => {
    const zone = (clip: HTMLElement, side: 'start' | 'end') =>
      part(clip, side).querySelector<HTMLElement>('[data-zone]')!;
    const pull = (
      clip: HTMLElement,
      side: 'start' | 'end',
      from: number,
      to: number,
      keys: { altKey?: boolean } = {},
    ) => {
      fireEvent.pointerDown(zone(clip, side), {
        button: 0,
        pointerId: 41,
        clientX: from,
      });
      fireEvent.pointerMove(clip, { pointerId: 41, clientX: to, ...keys });
    };
    const drop = (clip: HTMLElement, to: number, keys = {}) => {
      fireEvent.pointerUp(clip, { pointerId: 41, clientX: to, ...keys });
    };
    const steps = (store: ReturnType<typeof setup>['store']) =>
      store.getState().undoStack.length;
    const readout = () => document.querySelector('.side-readout');

    it('sets the side’s length on the snap, in one Undo step, and shows it while dragging', () => {
      const { store, clip, clips } = setup();
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 4 },
        { kind: 'cut', length: 1 },
      );
      const before = steps(store);
      pull(clip(0), 'start', 38, 76);
      expect(clip(0)).toHaveClass('sizing-start');
      expect(clip(1)).not.toHaveClass('sizing-start');
      expect(part(clip(0), 'start').style.width).toBe('80px');
      expect(readout()).toHaveTextContent('8 beats');
      expect((readout() as HTMLElement).style.left).toBe('80px');
      const was = document.querySelector<HTMLElement>('.side-was')!;
      expect(was.style.left).toBe('40px');
      const lane = clip(0).closest('.track-lane')!;
      expect(lane).toHaveClass('sizing');
      expect(document.querySelectorAll('.track-lane.sizing')).toHaveLength(1);
      expect(lane).toContainElement(readout() as HTMLElement);
      expect(lane).toContainElement(was);
      expect(clips()[0]!.transitions.start).toEqual({
        kind: 'fade',
        length: 4,
      });
      drop(clip(0), 76);
      expect(clips()[0]!.transitions).toEqual({
        start: { kind: 'fade', length: 8 },
        end: { kind: 'cut', length: 1 },
      });
      expect(steps(store)).toBe(before + 1);
      expect(readout()).toBeNull();
      expect(document.querySelector('.side-was')).toBeNull();
      expect(clip(0)).not.toHaveClass('sizing-start');
      expect(clip(0).closest('.track-lane')).not.toHaveClass('sizing');
      expect(list('Start')).toBeNull();
      expect(clips()[0]!.start).toBe(0);
    });

    it('a clip being moved leaves its lane as it is', () => {
      const { clip } = setup();
      fireEvent.pointerDown(clip(0), { button: 0, pointerId: 41, clientX: 80 });
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: 120 });
      expect(document.querySelector('.clip.ghost')).not.toBeNull();
      expect(document.querySelector('.track-lane.sizing')).toBeNull();
      expect(readout()).toBeNull();
      drop(clip(0), 120);
    });

    it('a part drawn outside the tracks has no zone and no hatch', () => {
      cleanup();
      const { container } = render(<ClipSide side="start" kind="cut" />);
      const plain = container.querySelector('.clip-side')!;
      expect(plain.querySelector('[data-zone]')).toBeNull();
      expect(plain).not.toHaveClass('kept');
      expect(plain).not.toHaveClass('ramp');
      expect(plain).not.toHaveClass('own');
      expect(plain).not.toHaveClass('open');
      cleanup();
      const played = render(<ClipSide side="end" kind="fade" plays />);
      const line = played.container.querySelector('.clip-side')!;
      expect(line.querySelectorAll('line')).toHaveLength(1);
      expect(line).toHaveClass('ramp');
      expect(line).not.toHaveClass('kept');
      expect(line.querySelector('[data-zone]')).toBeNull();
    });

    it('with Alt, lands on the finest step', () => {
      const { store, clip, clips } = setup();
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 4 },
        { kind: 'cut', length: 1 },
      );
      pull(clip(0), 'start', 38, 51, { altKey: true });
      expect(readout()).toHaveTextContent('5.25 beats');
      drop(clip(0), 51, { altKey: true });
      expect(clips()[0]!.transitions.start).toEqual({
        kind: 'fade',
        length: 5.25,
      });
    });

    it('an end grows to the left; a side that follows the show becomes the clip’s own, a Cut still', () => {
      const { clip, clips } = setup();
      expect(part(clip(0), 'end')).not.toHaveClass('own');
      pull(clip(0), 'end', 138, 108);
      expect(clip(0)).toHaveClass('sizing-end');
      expect(part(clip(0), 'end').style.width).toBe('40px');
      expect(part(clip(0), 'end')).toHaveClass('kept');
      expect(part(clip(0), 'end')).toHaveClass('own');
      expect((readout() as HTMLElement).style.left).toBe('120px');
      drop(clip(0), 108);
      expect(clips()[0]!.transitions).toEqual({
        end: { kind: 'cut', length: 4 },
      });
      expect(clips()[1]!.transitions).toEqual({});
    });

    it('is never under one snap step, and stops at the other side’s played beats', () => {
      const { store, clip, clips } = setup();
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 8 },
        { kind: 'fade', length: 6 },
      );
      pull(clip(0), 'start', 78, 0);
      expect(readout()).toHaveTextContent('4 beats');
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: 400 });
      expect(readout()).toHaveTextContent('10 beats');
      drop(clip(0), 400);
      expect(clips()[0]!.transitions).toEqual({
        start: { kind: 'fade', length: 10 },
        end: { kind: 'fade', length: 6 },
      });
    });

    it('changes the same side of every selected clip, each with its own kind', () => {
      const { store, session, clip, clips } = setup();
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 4 },
        { kind: 'cut', length: 1 },
      );
      act(() => {
        session.setState({ clips: clips().map((entry) => entry.id) });
      });
      const before = steps(store);
      pull(clip(0), 'start', 38, 78);
      expect(clip(1)).toHaveClass('sizing-start');
      expect(document.querySelectorAll('.side-readout')).toHaveLength(1);
      drop(clip(0), 78);
      expect(clips().map((entry) => entry.transitions.start)).toEqual([
        { kind: 'fade', length: 8 },
        { kind: 'cut', length: 8 },
      ]);
      expect(steps(store)).toBe(before + 1);
      expect(session.getState().clips).toHaveLength(2);
    });

    it('a still press on the zone opens the part’s list', () => {
      const { clip, clips } = setup();
      pull(clip(0), 'start', 20, 22);
      expect(readout()).toBeNull();
      drop(clip(0), 22);
      expect(list('Start')).not.toBeNull();
      expect(clips()[0]!.transitions).toEqual({});
    });

    it('a drag back to the same length changes nothing and opens no list', () => {
      const { store, clip } = setup();
      const before = steps(store);
      pull(clip(0), 'start', 20, 26);
      expect(readout()).toHaveTextContent('4 beats');
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: 24 });
      expect(readout()).toHaveTextContent('4 beats');
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: -400 });
      drop(clip(0), -400);
      expect(steps(store)).toBe(before + 1);
      cleanup();
      const same = setup();
      act(() => {
        same.store.commit(setTransition('start', { beats: 4 }));
      });
      const stepsBefore = steps(same.store);
      pull(same.clip(0), 'start', 38, 44);
      drop(same.clip(0), 44);
      expect(steps(same.store)).toBe(stepsBefore);
      expect(same.clips()[0]!.transitions).toEqual({});
      expect(list('Start')).toBeNull();
    });

    const snap = (name: string) => {
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Snap' })).getByRole(
          'button',
          { name },
        ),
      );
    };

    it('counting seconds, snaps to the seconds grid and reads in seconds, with no tempo known', () => {
      const { store, clip, clips } = setup({ bpm: () => 0 });
      act(() => {
        store.commit(setArrangementUnit(MAIN, 'seconds', 120));
      });
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 2 },
        { kind: 'cut', length: 1 },
      );
      snap('1 s');
      pull(clip(0), 'start', 38, 54);
      expect(readout()).toHaveTextContent('3 s');
      expect(part(clip(0), 'start').style.width).toBe('60px');
      drop(clip(0), 54);
      expect(clips()[0]!.transitions.start).toEqual({
        kind: 'fade',
        length: 3,
      });
    });

    it('counting seconds on the 1/10 s snap, lands on tenths; a drag back to the start changes nothing', () => {
      const { store, clip, clips } = setup({ bpm: () => 90 });
      act(() => {
        store.commit(setArrangementUnit(MAIN, 'seconds', 120));
      });
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 2 },
        { kind: 'cut', length: 1 },
      );
      snap('1/10 s');
      pull(clip(0), 'start', 38, 4);
      expect(readout()).toHaveTextContent(/^0\.3 s$/);
      drop(clip(0), 4);
      expect(clips()[0]!.transitions.start).toEqual({
        kind: 'fade',
        length: 0.3,
      });
      const before = steps(store);
      pull(clip(0), 'start', 4, 24);
      expect(readout()).toHaveTextContent(/^1\.3 s$/);
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: 4 });
      expect(readout()).toHaveTextContent(/^0\.3 s$/);
      drop(clip(0), 4);
      expect(steps(store)).toBe(before);
      expect(clips()[0]!.transitions.start).toEqual({
        kind: 'fade',
        length: 0.3,
      });
      expect(list('Start')).toBeNull();
    });

    it('counting seconds, a 10 s snap still moves a side by 1 s; never under one step', () => {
      const { store, clip, clips } = setup();
      act(() => {
        store.commit(setArrangementUnit(MAIN, 'seconds', 120));
      });
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'fade', length: 2 },
        { kind: 'cut', length: 1 },
      );
      snap('10 s');
      pull(clip(0), 'start', 38, 54);
      expect(readout()).toHaveTextContent('3 s');
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: -400 });
      expect(readout()).toHaveTextContent('1 s');
      drop(clip(0), -400);
      expect(clips()[0]!.transitions.start).toEqual({
        kind: 'fade',
        length: 1,
      });
    });

    it('has no zone protected, or on a side that is not played; counting seconds with no tempo known, it has one', () => {
      const locked = setup({ editable: false });
      expect(zone(locked.clip(0), 'start')).toBeNull();
      cleanup();
      const still = setup({ bpm: () => 0 });
      act(() => {
        still.store.commit(setArrangementUnit(MAIN, 'seconds', 120));
      });
      expect(zone(still.clip(0), 'start')).not.toBeNull();
      expect(zone(still.clip(0), 'end')).not.toBeNull();
      cleanup();
      const held = setup({}, 48);
      act(() => {
        held.store.commit(setArrangementEnd(MAIN, 'hold'));
        held.store.commit(
          setClipTransition(MAIN, new Set([held.clips()[1]!.id]), 'end', {
            kind: 'fade',
            length: 4,
          }),
        );
      });
      expect(zone(held.clip(1), 'end')).toBeNull();
      expect(zone(held.clip(1), 'start')).not.toBeNull();
      expect(zone(held.clip(0), 'end')).not.toBeNull();
    });

    it('a Cut the other side leaves no room has no zone: a drag there moves the clip', () => {
      const { store, clip, clips } = setup();
      act(() => {
        store.commit(setClipLength(MAIN, clips()[0]!.id, 8));
      });
      ownSides(
        store,
        clips()[0]!.id,
        { kind: 'cut', length: 4 },
        { kind: 'fade', length: 16 },
      );
      expect(zone(clip(0), 'start')).toBeNull();
      expect(part(clip(0), 'start')).toHaveClass('kept');
      expect(part(clip(0), 'start').style.width).toBe('24px');
      expect(zone(clip(0), 'end')).not.toBeNull();
      fireEvent.pointerDown(part(clip(0), 'start'), {
        button: 0,
        pointerId: 41,
        clientX: 20,
      });
      fireEvent.pointerMove(clip(0), { pointerId: 41, clientX: 60 });
      drop(clip(0), 60);
      expect(clips()[0]!.start).toBe(4);
      expect(clips()[0]!.transitions.start).toEqual({ kind: 'cut', length: 4 });
    });

    it('Ctrl on the zone takes the clip in or out, as on the part', () => {
      const { clip, session, clips } = setup();
      fireEvent.pointerDown(zone(clip(0), 'start'), {
        button: 0,
        pointerId: 41,
        clientX: 20,
        ctrlKey: true,
      });
      fireEvent.pointerMove(clip(0), {
        pointerId: 41,
        clientX: 20,
        ctrlKey: true,
      });
      drop(clip(0), 20, { ctrlKey: true });
      expect(session.getState().clips).toEqual([clips()[0]!.id]);
      expect(clips()[0]!.transitions).toEqual({});
    });
  });

  it('a drag from a part moves the clip and opens no list', () => {
    const { clip, clips } = setup();
    fireEvent.pointerDown(part(clip(0), 'start'), {
      button: 0,
      pointerId: 3,
      clientX: 5,
    });
    fireEvent.pointerMove(clip(0), { pointerId: 3, clientX: 85 });
    fireEvent.pointerUp(clip(0), { pointerId: 3, clientX: 85 });
    expect(clips()[0]!.start).toBe(8);
    expect(list('Start')).toBeNull();
  });

  it('closes on a second click on its part, on a press outside, and on Escape', () => {
    const { clip } = setup();
    click(clip(0), 'start');
    click(clip(0), 'start');
    expect(list('Start')).toBeNull();
    click(clip(0), 'start');
    fireEvent.pointerDown(list('Start')!);
    expect(list('Start')).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(list('Start')).toBeNull();
    click(clip(0), 'start');
    fireEvent.keyDown(list('Start')!, { key: 'Escape' });
    expect(list('Start')).toBeNull();
  });

  it('a key in the list is the list’s: Delete there deletes no clip', () => {
    const { clip, clips } = setup();
    click(clip(0), 'start');
    const line = within(list('Start')!).getByRole('option', { name: 'Cut' });
    fireEvent.keyDown(line, { key: 'Delete' });
    fireEvent.keyDown(line, { key: 'ArrowRight' });
    expect(clips()).toHaveLength(2);
    expect(clips()[0]!.start).toBe(0);
  });

  it('Ctrl+click on a part takes the clip in or out, and opens no list', () => {
    const { clip, session, clips } = setup();
    fireEvent.pointerDown(part(clip(0), 'start'), {
      button: 0,
      pointerId: 3,
      clientX: 5,
      ctrlKey: true,
    });
    fireEvent.pointerUp(part(clip(0), 'start'), {
      pointerId: 3,
      clientX: 5,
      ctrlKey: true,
    });
    expect(list('Start')).toBeNull();
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
  });

  it('protected, a click on a part selects the clip and opens no list', () => {
    const { clip, session, clips } = setup({ editable: false });
    click(clip(0), 'start');
    expect(list('Start')).toBeNull();
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
  });

  it('the list closes when its clip is gone or grows too narrow for its parts', () => {
    const { store, clip, clips } = setup();
    click(clip(0), 'start');
    act(() => {
      store.commit(setClipLength(MAIN, clips()[0]!.id, 4));
    });
    expect(list('Start')).toBeNull();
  });
});

describe('the clips’ pictures', () => {
  it('show the scene’s picture once it has one', () => {
    const pictures = createStore(() => ({
      loaded: true,
      urls: { [id(0xa0)]: 'blob:scene-2' },
      pictured: new Map(),
    })) as unknown as ScenePictures;
    setup({ pictures });
    const picture = document.querySelector('.clip-picture img');
    expect(picture?.getAttribute('src')).toBe('blob:scene-2');
    expect(picture).toHaveAttribute('draggable', 'false');
  });

  it('show none before', () => {
    setup();
    expect(document.querySelector('.clip-picture img')).toBeNull();
  });
});

describe('the arrangement’s settings and actions', () => {
  it('takes a length down to a beat and up to 999 bars; 0 shows its problem', () => {
    const { project } = setup();
    const length = () => screen.getByRole('textbox', { name: 'Length (bars)' });
    enter(length(), '999');
    expect(project().arrangements[0]!.length).toBe(999 * 4);
    enter(length(), '0.25');
    expect(project().arrangements[0]!.length).toBe(1);
    enter(length(), '0');
    expect(length()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Type a length above 0',
    );
    expect(project().arrangements[0]!.length).toBe(1);
  });

  it('names the musical Snap steps in words; says nothing of On Air or protection while free', () => {
    setup();
    const snap = within(screen.getByRole('group', { name: 'Snap' }));
    expect(snap.getByRole('button', { name: 'Beat' })).toBeInTheDocument();
    expect(snap.getByRole('button', { name: '1/4' })).toBeInTheDocument();
    expect(screen.queryByText('Leave On Air to change this.')).toBeNull();
    expect(document.body).not.toHaveTextContent('protected');
  });

  it('deletes only on a second click; the last one gone, the cursor back at 0', () => {
    const { project, session } = setup();
    act(() => {
      session.setState({ cursor: 16 });
    });
    const actions = screen.getByRole('region', { name: 'Arrangement' });
    const remove = groupAction(actions, 'Actions for Arrangement 1', 'Delete');
    fireEvent.click(remove);
    expect(project().arrangements).toHaveLength(1);
    fireEvent.click(remove);
    expect(project().arrangements).toEqual([]);
    expect(session.getState()).toMatchObject({ open: undefined, cursor: 0 });
  });
});

describe('the tracks, measured', () => {
  const lane = (surface = 'Surface 1') =>
    screen.getByRole('group', { name: surface }).querySelector('.track-lane')!;
  const over = (x: number) => {
    const event = createEvent.dragOver(lane());
    Object.defineProperty(event, 'clientX', { value: x });
    fireEvent(lane(), event);
  };
  const wheel = (deltaY: number) => {
    const body = document.querySelector('.arrange-body')!;
    const event = createEvent.wheel(body, { deltaY });
    Object.defineProperties(event, {
      ctrlKey: { value: true },
      clientX: { value: 160 },
    });
    fireEvent(body, event);
  };

  it('sizes each clip by its length; the selected one is marked; Instant has no ramp', () => {
    const { clip, clips, session } = setup();
    expect(clip(0).style.width).toBe('160px');
    expect(document.querySelector('.clip-ramp')).toBeNull();
    act(() => {
      session.setState({ clips: [clips()[1]!.id] });
    });
    expect(clip(1)).toHaveClass('selected');
    expect(clip(0)).not.toHaveClass('selected');
  });

  it('shows where a dragged scene would land, cut short by the next clip', () => {
    const { session, store, surface } = setup();
    over(200);
    expect(document.querySelector('.landing')).toBeNull();
    act(() => {
      session.setState({ dragging: id(0xa0) });
    });
    over(200);
    const landing = document.querySelector<HTMLElement>('.clip.landing')!;
    expect(landing.style.left).toBe('200px');
    expect(landing.style.width).toBe('120px');
    expect(landing).toHaveTextContent('Scene 2');
    fireEvent.dragLeave(lane());
    expect(document.querySelector('.landing')).toBeNull();
    const main = store.getState().project.arrangements[0]!;
    expect(dropPlace(main, surface, 20)).toEqual({ start: 20, length: 12 });
    expect(dropPlace(main, surface, 64)).toBeUndefined();
  });

  it('moves a clip by how far the pointer went; a move with no press does nothing', () => {
    const { clips, clip } = setup();
    fireEvent.pointerMove(clip(0), { pointerId: 7, clientX: 300 });
    fireEvent.pointerUp(clip(0), { pointerId: 7, clientX: 300 });
    expect(clips()[0]!.start).toBe(0);
    fireEvent.pointerDown(clip(0), { button: 0, pointerId: 3, clientX: 100 });
    fireEvent.pointerMove(clip(0), { pointerId: 3, clientX: 195 });
    fireEvent.pointerUp(clip(0), { pointerId: 3, clientX: 195 });
    expect(clips()[0]!.start).toBe(8);
  });

  it('keeps the selection through arrow moves; Delete clears it', () => {
    const { clips, clip, session } = setup();
    fireEvent.pointerDown(clip(0), { button: 0, pointerId: 3, clientX: 0 });
    fireEvent.pointerUp(clip(0), { pointerId: 3, clientX: 0 });
    const selected = clips()[0]!.id;
    fireEvent.keyDown(clip(0), { key: 'ArrowRight' });
    expect(session.getState().clips).toEqual([selected]);
    fireEvent.keyDown(clip(0), { key: 'Delete' });
    expect(session.getState().clips).toEqual([]);
    expect(clips()).toHaveLength(1);
  });

  it('fits a new length, unless zoomed; another arrangement starts fitted', () => {
    const { clip, session } = setup();
    const length = screen.getByRole('textbox', { name: 'Length (bars)' });
    enter(length, '8');
    expect(clip(0).style.width).toBe('320px');
    fireEvent.click(screen.getByRole('button', { name: 'Fit arrangement' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const zoomed = clip(0).style.width;
    enter(length, '16');
    expect(clip(0).style.width).toBe(zoomed);
    const actions = screen.getByRole('region', { name: 'Arrangement' });
    pressGroupAction(actions, 'Actions for Arrangement 1', 'Duplicate');
    expect(session.getState().open).not.toBe(MAIN);
    expect(clip(0).style.width).toBe('160px');
  });

  it('fits the arrangement from the start; fitted, the slider has nowhere to go', () => {
    const { clip } = setup({}, 32);
    expect(clip(0).style.width).toBe('320px');
    expect(
      screen.getByRole('slider', { name: 'Scroll through time' }),
    ).toHaveAttribute('max', '0');
  });

  it('zooms out on a small wheel turn; its scroll slider starts at 0 by pixels', () => {
    const { clip } = setup();
    wheel(0.5);
    expect(clip(1).style.left).toBe('256px');
    const slider = screen.getByRole('slider', { name: 'Scroll through time' });
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('step', '1');
  });

  it('heads each output with surfaces, even a single one', () => {
    const { store } = setup();
    act(() => {
      store.commit(deleteSurface(id(0x92)));
    });
    expect(
      screen
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Output 1', 'Scenes']);
  });
});

describe('several clips and the track names', () => {
  const OTHER = id(0x92) as string;
  const trackName = (name: string) =>
    within(screen.getByRole('group', { name })).getByRole('button', { name });
  const lane = (name: string) =>
    screen.getByRole('group', { name }).querySelector('.track-lane')!;
  function drag(
    element: Element,
    from: number,
    to: number,
    keys: { ctrlKey?: boolean; shiftKey?: boolean } = {},
  ) {
    fireEvent.pointerDown(element, {
      button: 0,
      pointerId: 1,
      clientX: from,
      ...keys,
    });
    fireEvent.pointerMove(element, { pointerId: 1, clientX: to, ...keys });
    fireEvent.pointerUp(element, { pointerId: 1, clientX: to, ...keys });
  }
  const click = (
    element: Element,
    keys: { ctrlKey?: boolean; shiftKey?: boolean } = {},
  ) => {
    drag(element, 0, 0, keys);
  };
  const edge = (element: Element, side: 'start' | 'end') =>
    element.querySelector(`.clip-edge.${side}`)!;
  function dragEvent(kind: 'dragOver' | 'drop', name: string, x: number) {
    const event = createEvent[kind](lane(name));
    Object.defineProperty(event, 'clientX', { value: x });
    fireEvent(lane(name), event);
  }
  const key = (target: Element, name: string, ctrlKey = false) =>
    fireEvent.keyDown(target, { key: name, ctrlKey });
  const times = (clips: readonly { start: number; length: number }[]) =>
    clips.map((clip) => [clip.start, clip.length]);

  it('picks a surface by its track name; Ctrl+click adds or takes it out; On Air too', () => {
    const { session, surface } = setup({ editable: false, onAir: true });
    fireEvent.click(trackName('Surface 2'));
    expect(session.getState().surfaces).toEqual([OTHER]);
    fireEvent.click(trackName('Surface 1'), { ctrlKey: true });
    expect(session.getState().surfaces).toEqual([OTHER, surface]);
    expect(screen.getByRole('group', { name: 'Surface 1' })).toHaveClass(
      'picked',
    );
    expect(trackName('Surface 1')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(trackName('Surface 2'), { ctrlKey: true });
    expect(session.getState().surfaces).toEqual([surface]);
    fireEvent.click(trackName('Surface 2'));
    expect(session.getState().surfaces).toEqual([OTHER]);
  });

  it('drops a scene on every picked track when it lands on one of them', () => {
    const { session, surface, clips } = setup();
    act(() => {
      session.setState({ surfaces: [surface, OTHER], dragging: id(0xa0) });
    });
    dragEvent('dragOver', 'Surface 2', 160);
    expect(document.querySelectorAll('.clip.landing')).toHaveLength(2);
    dragEvent('drop', 'Surface 2', 160);
    expect(document.querySelectorAll('.clip.landing')).toHaveLength(0);
    expect(
      clips()
        .filter((clip) => clip.start === 16)
        .map((clip) => clip.surface),
    ).toEqual([surface, OTHER]);
    act(() => {
      session.setState({ surfaces: [surface], dragging: id(0xa0) });
    });
    dragEvent('dragOver', 'Surface 2', 480);
    expect(document.querySelectorAll('.clip.landing')).toHaveLength(1);
    dragEvent('drop', 'Surface 2', 480);
    expect(clips().filter((clip) => clip.start === 48)).toHaveLength(1);
  });

  it('selects several clips with Ctrl+click; a still Ctrl+click takes one out; a click picks one alone', () => {
    const { session, clips, clip } = setup();
    click(clip(0));
    click(clip(1), { ctrlKey: true });
    const [a, b] = clips().map((entry) => entry.id);
    expect(session.getState().clips).toEqual([a, b]);
    expect(clip(0)).toHaveClass('selected');
    expect(clip(1)).toHaveClass('selected');
    click(clip(0), { ctrlKey: true });
    expect(session.getState().clips).toEqual([b]);
    click(clip(0), { ctrlKey: true });
    click(clip(0));
    expect(session.getState().clips).toEqual([a]);
  });

  it('moves the selected clips together by the pointer, in one step', () => {
    const { store, session, clips, clip } = setup();
    click(clip(0));
    click(clip(1), { ctrlKey: true });
    drag(clip(1), 0, 40);
    expect(times(clips())).toEqual([
      [4, 16],
      [36, 16],
    ]);
    expect(session.getState().clips).toHaveLength(2);
    drag(clip(0), 0, 400);
    expect(times(clips())).toEqual([
      [16, 16],
      [48, 16],
    ]);
    store.undo();
    store.undo();
    expect(times(clips())).toEqual([
      [0, 16],
      [32, 16],
    ]);
  });

  it('copies with a Ctrl+drag, the originals kept, and selects the copies', () => {
    const { session, clips, clip } = setup();
    drag(clip(1), 0, 160, { ctrlKey: true });
    expect(times(clips())).toEqual([
      [0, 16],
      [32, 16],
      [48, 16],
    ]);
    expect(session.getState().clips).toEqual([clips()[2]!.id]);
    drag(clip(0), 0, 40, { ctrlKey: true });
    expect(clips()).toHaveLength(3);
  });

  it('resizes by either edge, each stopped by its neighbor; a group together', () => {
    const { clips, clip } = setup();
    drag(edge(clip(0), 'end'), 0, 40);
    expect(times(clips())).toEqual([
      [0, 20],
      [32, 16],
    ]);
    drag(edge(clip(1), 'start'), 0, -80);
    expect(times(clips())).toEqual([
      [0, 20],
      [24, 24],
    ]);
    drag(edge(clip(0), 'end'), 0, 400);
    expect(times(clips())[0]).toEqual([0, 24]);
    click(clip(1), { ctrlKey: true });
    drag(edge(clip(1), 'end'), 0, -40);
    expect(times(clips())).toEqual([
      [0, 20],
      [24, 20],
    ]);
  });

  it('takes the usual keys: Ctrl+A, the arrows, Delete, Escape', () => {
    const { session, clips, clip } = setup();
    key(clip(0), 'a', true);
    expect(session.getState().clips).toHaveLength(2);
    key(clip(0), 'ArrowRight');
    expect(times(clips())).toEqual([
      [4, 16],
      [36, 16],
    ]);
    key(clip(0), 'Escape');
    expect(session.getState().clips).toEqual([]);
    key(clip(0), 'a', true);
    key(clip(1), 'Delete');
    expect(clips()).toEqual([]);
  });

  it('copies, cuts, pastes at the cursor and duplicates with the Ctrl keys', () => {
    const { session, clips, clip } = setup();
    click(clip(0));
    key(clip(0), 'c', true);
    act(() => {
      session.setState({ cursor: 48 });
    });
    key(clip(0), 'v', true);
    expect(times(clips())).toEqual([
      [0, 16],
      [32, 16],
      [48, 16],
    ]);
    expect(session.getState().clips).toEqual([clips()[2]!.id]);
    key(clip(2), 'x', true);
    expect(clips()).toHaveLength(2);
    click(clip(0));
    key(clip(0), 'd', true);
    expect(times(clips())).toEqual([
      [0, 16],
      [32, 16],
      [16, 16],
    ]);
    expect(session.getState().clips).toEqual([clips()[2]!.id]);
  });

  it('clears the selection on a click in an empty part of a track', () => {
    const { session, clip } = setup();
    click(clip(0));
    click(lane('Surface 2'));
    expect(session.getState().clips).toEqual([]);
  });

  it('draws a box on a drag over empty tracks; Ctrl keeps what was selected', () => {
    const { session, clips, clip } = setup();
    click(clip(0));
    const empty = lane('Surface 2');
    fireEvent.pointerDown(empty, {
      button: 0,
      pointerId: 2,
      clientX: 300,
      ctrlKey: true,
    });
    fireEvent.pointerMove(empty, { pointerId: 2, clientX: 100, ctrlKey: true });
    expect(document.querySelector('.arrange-body .marquee')).not.toBeNull();
    fireEvent.pointerUp(empty, { pointerId: 2, clientX: 100 });
    expect(document.querySelector('.arrange-body .marquee')).toBeNull();
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
    drag(empty, 300, 100);
    expect(session.getState().clips).toEqual([]);
  });

  function more(store: ReturnType<typeof setup>['store'], surface: string) {
    act(() => {
      for (const [n, on, start] of [
        [0xcfe, surface, 48],
        [0xcff, OTHER, 0],
      ] as const) {
        store.commit(
          dropClips(MAIN, { surfaces: [on], scene: id(0xa0), start }, () =>
            id(n),
          ),
        );
      }
    });
  }

  it('selects a range on the track with Shift+click, from the last clip clicked, at the release', () => {
    const { store, session, clips, clip, surface } = setup();
    more(store, surface);
    const [a, b, c, other] = clips().map((entry) => entry.id);
    const picked = () => session.getState().clips;
    click(clip(0));
    fireEvent.pointerDown(clip(2), { button: 0, pointerId: 1, shiftKey: true });
    expect(picked()).toEqual([a]);
    fireEvent.pointerUp(clip(2), { pointerId: 1, shiftKey: true });
    expect(picked()).toEqual([a, b, c]);
    click(clip(1), { shiftKey: true });
    expect(picked()).toEqual([a, b]);
    click(clip(0), { shiftKey: true, ctrlKey: true });
    expect(picked()).toEqual([b]);
    click(clip(2), { shiftKey: true });
    expect(picked()).toEqual([c]);
    click(clip(3));
    expect(picked()).toEqual([other]);
    click(clip(1), { shiftKey: true });
    expect(picked()).toEqual([b]);
    click(clip(0), { shiftKey: true });
    expect(picked()).toEqual([a, b].reverse());
  });

  it('starts no range from a clip after Ctrl+A or a box', () => {
    const { session, clips, clip } = setup();
    const [a, b] = clips().map((entry) => entry.id);
    click(clip(0));
    key(clip(0), 'a', true);
    click(clip(1), { shiftKey: true });
    expect(session.getState().clips).toEqual([b]);
    click(clip(0));
    const empty = lane('Surface 2');
    fireEvent.pointerDown(empty, {
      button: 0,
      pointerId: 2,
      clientX: 300,
      ctrlKey: true,
    });
    fireEvent.pointerMove(empty, { pointerId: 2, clientX: 100, ctrlKey: true });
    fireEvent.pointerUp(empty, { pointerId: 2, clientX: 100 });
    expect(session.getState().clips).toEqual([a]);
    click(clip(1), { shiftKey: true });
    expect(session.getState().clips).toEqual([b]);
  });

  it('Shift on a start part takes the clip, and opens no list; a clip names its drag binds', () => {
    const { session, clips, clip } = setup();
    click(clip(0));
    click(clip(1).querySelector('[data-side="start"]')!, { shiftKey: true });
    expect(session.getState().side).toBeUndefined();
    expect(session.getState().clips).toEqual(clips().map((entry) => entry.id));
    expect(clip(0).dataset.tip).toBe(
      'Ctrl+drag: copy\nShift+drag: keep the track\nAlt+drag: no snap',
    );
  });

  it('moves the clips 4 snap steps with Shift and the arrows, the finest step with Alt', () => {
    const { clips, clip } = setup({}, 128);
    click(clip(1));
    fireEvent.keyDown(clip(1), { key: 'ArrowRight', shiftKey: true });
    expect(clips()[1]!.start).toBe(48);
    fireEvent.keyDown(clip(1), { key: 'ArrowLeft', altKey: true });
    expect(clips()[1]!.start).toBe(47.75);
    fireEvent.keyDown(clip(1), {
      key: 'ArrowLeft',
      altKey: true,
      shiftKey: true,
    });
    expect(clips()[1]!.start).toBe(47.75);
  });

  it('Escape drops a move, an edge drag and a press not moved yet: the release changes nothing', () => {
    const { store, session, clips, clip } = setup();
    const steps = store.getState().undoStack.length;
    const held = (element: Element, to: number, keys = {}) => {
      fireEvent.pointerDown(element, {
        button: 0,
        pointerId: 1,
        clientX: 0,
        ...keys,
      });
      fireEvent.pointerMove(element, { pointerId: 1, clientX: to, ...keys });
    };
    held(clip(0), 40);
    expect(clip(0)).toHaveClass('moving-from');
    key(clip(0), 'Escape');
    expect(clip(0)).not.toHaveClass('moving-from');
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
    fireEvent.pointerUp(clip(0), { pointerId: 1, clientX: 40 });
    held(edge(clip(0), 'end'), 40);
    expect(clip(0)).toHaveClass('resizing-end');
    key(clip(0), 'Escape');
    fireEvent.pointerUp(clip(0), { pointerId: 1, clientX: 40 });
    expect(times(clips())).toEqual([
      [0, 16],
      [32, 16],
    ]);
    expect(store.getState().undoStack).toHaveLength(steps);
    held(clip(1), 0, { ctrlKey: true });
    key(clip(1), 'Escape');
    fireEvent.pointerUp(clip(1), { pointerId: 1, clientX: 0, ctrlKey: true });
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
  });

  it('Escape removes a box and gives back the selection it started with', () => {
    const { session, clips, clip } = setup();
    click(clip(0));
    const empty = lane('Surface 2');
    fireEvent.pointerDown(empty, { button: 0, pointerId: 2, clientX: 300 });
    fireEvent.pointerMove(empty, { pointerId: 2, clientX: 100 });
    expect(session.getState().clips).toEqual([]);
    key(empty, 'Escape');
    expect(document.querySelector('.arrange-body .marquee')).toBeNull();
    expect(session.getState()).toMatchObject({
      clips: [clips()[0]!.id],
      anchor: clips()[0]!.id,
    });
    fireEvent.pointerUp(empty, { pointerId: 2, clientX: 300 });
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
  });

  it('Escape clears the clips first; with none selected, the picked surfaces', () => {
    const { session, clip, surface } = setup();
    click(clip(0));
    fireEvent.click(trackName('Surface 1'));
    key(trackName('Surface 1'), 'Escape');
    expect(session.getState()).toMatchObject({
      clips: [],
      surfaces: [surface],
    });
    key(clip(1), 'Escape');
    expect(session.getState()).toMatchObject({ clips: [], surfaces: [] });
  });

  it('selects and copies while protected, but changes nothing', () => {
    const { session, clips, clip } = setup({ editable: false, onAir: true });
    expect(clip(0).dataset.tip).toBeUndefined();
    click(clip(0));
    click(clip(1), { ctrlKey: true });
    expect(session.getState().clips).toHaveLength(2);
    key(clip(0), 'c', true);
    expect(clip(0).querySelector('.clip-edge')).toBeNull();
    drag(clip(0), 0, 40);
    act(() => {
      session.setState({ cursor: 48 });
    });
    for (const name of ['v', 'x', 'd']) key(clip(0), name, true);
    key(clip(0), 'Delete');
    key(clip(0), 'ArrowRight');
    expect(times(clips())).toEqual([
      [0, 16],
      [32, 16],
    ]);
    expect(session.getState().copied?.clips).toHaveLength(2);
  });
});

describe('clip drags, as they go', () => {
  const OTHER = id(0x92) as string;
  const track = (name: string) => screen.getByRole('group', { name });
  const lane = (name: string) => track(name).querySelector('.track-lane')!;
  const ghost = () => document.querySelector<HTMLElement>('.clip.ghost');
  const root = () => document.querySelector('.arrange-tracks')!;
  type Keys = { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean };
  const down = (element: Element, x: number, y = 110, keys: Keys = {}) =>
    fireEvent.pointerDown(element, {
      button: 0,
      pointerId: 1,
      clientX: x,
      clientY: y,
      ...keys,
    });
  const move = (element: Element, x: number, y = 110, keys: Keys = {}) =>
    fireEvent.pointerMove(element, {
      pointerId: 1,
      clientX: x,
      clientY: y,
      ...keys,
    });
  const up = (element: Element, x: number, y = 110, keys: Keys = {}) =>
    fireEvent.pointerUp(element, {
      pointerId: 1,
      clientX: x,
      clientY: y,
      ...keys,
    });

  function layout() {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const box = (left: number, top: number, height: number) =>
          ({
            left,
            top,
            height,
            width: 0,
            x: left,
            y: top,
            right: left,
            bottom: top + height,
            toJSON: () => ({}),
          }) as DOMRect;
        if (this.classList.contains('arrange-body')) return box(0, 80, 400);
        const owner = this.closest('[data-surface]');
        const rows = [...document.querySelectorAll('[data-surface]')];
        if (!owner) return box(0, 0, 0);
        const top = 100 + rows.indexOf(owner) * 44;
        return box(this.classList.contains('track-lane') ? 160 : 0, top, 44);
      },
    );
  }
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('moves a clip to the track under the pointer, drawn there before the release', () => {
    layout();
    const { store, clips, clip } = setup();
    const named = (surface: string) =>
      within(track(surface)).queryAllByRole('button', { name: /^Clip/ });
    expect(named('Surface 2')).toHaveLength(0);
    expect(document.querySelector('.arrange-tracks')).toHaveAttribute(
      'tabindex',
      '-1',
    );
    act(() => {
      store.commit(
        dropClips(
          MAIN,
          {
            surfaces: [clips()[1]!.surface],
            scene: store.getState().project.scenes[0]!.id,
            start: 32,
          },
          () => id(0xcff),
        ),
      );
    });
    down(clip(0), 200);
    move(clip(0), 240, 160);
    expect(clip(0)).toHaveClass('moving-from');
    expect(clip(0)).not.toHaveClass('resizing-end');
    expect(lane('Surface 2').querySelector('.clip.ghost')).not.toBeNull();
    expect(ghost()!.style.left).toBe('40px');
    expect(ghost()!.style.width).toBe('160px');
    expect(ghost()).toHaveTextContent('Scene 2');
    up(clip(0), 240, 160);
    expect(clips()[0]).toMatchObject({ surface: OTHER, start: 4 });
    expect(named('Surface 2')).toHaveLength(1);
    expect(named('Surface 1')).toHaveLength(1);
  });

  it('keeps a clip on its track while Shift is held, a copy too; let go, it follows the pointer again', () => {
    layout();
    const { clips, clip, surface } = setup();
    const shift = { shiftKey: true };
    down(clip(0), 200);
    move(clip(0), 240, 160, shift);
    expect(lane('Surface 2').querySelector('.clip.ghost')).toBeNull();
    expect(lane('Surface 1').querySelector('.clip.ghost')).not.toBeNull();
    move(clip(0), 240, 160);
    expect(lane('Surface 2').querySelector('.clip.ghost')).not.toBeNull();
    move(clip(0), 240, 160, shift);
    up(clip(0), 240, 160, shift);
    expect(clips()[0]).toMatchObject({ surface, start: 4 });
    const both = { shiftKey: true, ctrlKey: true };
    down(clip(1), 200, 110, both);
    move(clip(1), 360, 160, both);
    up(clip(1), 360, 160, both);
    expect(clips()[2]).toMatchObject({ surface, start: 48 });
  });

  it('moves a clip up a track too', () => {
    layout();
    const { store, clips } = setup();
    act(() => {
      store.commit(
        dropClips(
          MAIN,
          {
            surfaces: [OTHER],
            scene: id(0xa0),
            start: 48,
          },
          () => id(0xc09),
        ),
      );
    });
    const low = within(track('Surface 2')).getByRole('button', {
      name: 'Clip Scene 2',
    });
    down(low, 0, 160);
    move(low, 0, 110);
    up(low, 0, 110);
    expect(clips().find((entry) => entry.id === id(0xc09))).toMatchObject({
      surface: clips()[0]!.surface,
      start: 48,
    });
  });

  it('shows a move with no room in red, its clip faded in place, and changes nothing', () => {
    layout();
    const { store, clips, clip } = setup();
    act(() => {
      store.commit(
        dropClips(
          MAIN,
          {
            surfaces: [OTHER],
            scene: id(0xa0),
            start: 0,
          },
          () => id(0xc09),
        ),
      );
    });
    down(clip(1), 400);
    move(clip(1), 160, 160);
    expect(ghost()).toHaveClass('refused');
    expect(clip(1)).toHaveClass('dragged-from');
    expect(root()).toHaveClass('refusing');
    up(clip(1), 160, 160);
    expect(clips()[1]).toMatchObject({ start: 32 });
    expect(root()).not.toHaveClass('refusing');
  });

  it('shows a Ctrl+drag as a copy with its plus sign, the original kept in sight', () => {
    layout();
    const { clip } = setup();
    down(clip(1), 0, 110, { ctrlKey: true });
    move(clip(1), 160, 110, { ctrlKey: true });
    expect(ghost()).toHaveClass('copy');
    expect(ghost()!.querySelector('.clip-plus')).not.toBeNull();
    expect(clip(1)).not.toHaveClass('moving-from');
    expect(root()).toHaveClass('copying');
    up(clip(1), 160, 110);
  });

  it('marks the dragged edge and sizes the clip before the release', () => {
    const { clip } = setup();
    const edge = clip(0).querySelector('.clip-edge.end')!;
    down(edge, 0);
    move(edge, 40);
    expect(clip(0)).toHaveClass('resizing-end');
    expect(clip(0).style.width).toBe('200px');
    up(edge, 40);
    expect(clip(0)).not.toHaveClass('resizing-end');
  });

  it('snaps the dragged end, not the start, to the grid', () => {
    const { store, clips, clip } = setup();
    act(() => {
      store.commit(setClipLength(MAIN, clips()[0]!.id, 14));
    });
    const edge = clip(0).querySelector('.clip-edge.end')!;
    down(edge, 0);
    move(edge, 10);
    up(edge, 10);
    expect(clips()[0]!.length).toBe(16);
  });

  it('leaves a clip as short as the finest step with Alt held', () => {
    const { clips, clip } = setup();
    const edge = clip(0).querySelector('.clip-edge.end')!;
    down(edge, 0, 110, { altKey: true });
    move(edge, -400, 110, { altKey: true });
    up(edge, -400, 110, { altKey: true });
    expect(clips()[0]!.length).toBe(0.25);
  });

  it('takes a press that travels under 3 px as a click, 3 px as a drag', () => {
    const { session, clips, clip } = setup();
    act(() => {
      session.setState({ clips: clips().map((entry) => entry.id) });
    });
    down(clip(0), 100);
    up(clip(0), 103);
    expect(session.getState().clips).toHaveLength(2);
    down(clip(0), 100);
    up(clip(0), 101);
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
  });

  it('draws the box at its size, and selects the clips it touches by their time and tracks', () => {
    layout();
    const { session, clips } = setup();
    down(lane('Surface 1'), 330, 110);
    move(lane('Surface 1'), 490, 170);
    const box = document.querySelector<HTMLElement>('.arrange-body .marquee')!;
    expect(box.style.left).toBe('330px');
    expect(box.style.top).toBe('30px');
    expect(box.style.width).toBe('160px');
    expect(box.style.height).toBe('60px');
    up(lane('Surface 1'), 490, 170);
    expect(session.getState().clips).toEqual([clips()[1]!.id]);
  });

  it('shows the box only past 3 px, either way', () => {
    layout();
    setup();
    const marquee = () => document.querySelector('.arrange-body .marquee');
    down(lane('Surface 1'), 300, 110);
    move(lane('Surface 1'), 298, 111);
    expect(marquee()).toBeNull();
    move(lane('Surface 1'), 303, 110);
    expect(marquee()).not.toBeNull();
    up(lane('Surface 1'), 303, 110);
    down(lane('Surface 1'), 300, 110);
    move(lane('Surface 1'), 300, 113);
    expect(marquee()).not.toBeNull();
    up(lane('Surface 1'), 300, 113);
  });

  it('keeps the selection on a Ctrl+click in an empty part', () => {
    const { session, clips, clip } = setup();
    down(clip(0), 0);
    up(clip(0), 0);
    down(lane('Surface 2'), 300, 110, { ctrlKey: true });
    up(lane('Surface 2'), 300, 110, { ctrlKey: true });
    expect(session.getState().clips).toEqual([clips()[0]!.id]);
  });

  it('drops a scene where the pointer is across the lane, past the names', () => {
    layout();
    const { session, clips } = setup();
    act(() => {
      session.setState({ dragging: id(0xa0) });
    });
    const event = createEvent.drop(lane('Surface 2'));
    Object.defineProperty(event, 'clientX', { value: 320 });
    fireEvent(lane('Surface 2'), event);
    expect(clips().find((entry) => entry.surface === OTHER)?.start).toBe(16);
  });

  it('pastes bars into seconds at the show’s tempo', () => {
    const { store, session, clips, clip } = setup();
    fireEvent.keyDown(clip(0), { key: 'c', ctrlKey: true });
    act(() => {
      store.commit(setArrangementUnit(MAIN, 'seconds', 120));
    });
    act(() => {
      session.setState({ cursor: 8, clips: [clips()[1]!.id] });
    });
    fireEvent.keyDown(clip(1), { key: 'Delete' });
    fireEvent.keyDown(clip(0), { key: 'v', ctrlKey: true });
    expect(clips()[1]).toMatchObject({ start: 8, length: 8 });
  });

  it('stops an arrow move at the neighbor', () => {
    const { store, clips, clip } = setup();
    act(() => {
      store.commit(setClipLength(MAIN, clips()[0]!.id, 30));
    });
    fireEvent.keyDown(clip(0), { key: 'ArrowRight' });
    expect(clips()[0]!.start).toBe(2);
  });

  it('leaves the keys to a field: Ctrl+A on the scroll slider selects nothing', () => {
    const { session } = setup();
    fireEvent.keyDown(
      screen.getByRole('slider', { name: 'Scroll through time' }),
      {
        key: 'a',
        ctrlKey: true,
      },
    );
    expect(session.getState().clips).toEqual([]);
  });

  it('keeps the selection when Ctrl+D finds no room', () => {
    const { session, clips, clip } = setup(undefined, 48);
    act(() => {
      session.setState({ clips: [clips()[1]!.id] });
    });
    fireEvent.keyDown(clip(1), { key: 'd', ctrlKey: true });
    expect(clips()).toHaveLength(2);
    expect(session.getState().clips).toEqual([clips()[1]!.id]);
  });

  it('leaves the focus on a clip still there after a key', async () => {
    const { clip } = setup();
    clip(0).focus();
    fireEvent.keyDown(clip(0), { key: 'ArrowRight' });
    await Promise.resolve();
    expect(document.activeElement).toBe(clip(0));
  });

  it('gives the focus to the tracks once a key deletes the focused clip', async () => {
    const { clip, clips } = setup();
    clip(0).focus();
    fireEvent.keyDown(clip(0), { key: 'Delete' });
    expect(clips()).toHaveLength(1);
    await Promise.resolve();
    expect(document.activeElement).toBe(
      document.querySelector('.arrange-tracks'),
    );
  });
});

describe('the arrangement tabs', () => {
  it('open one on a press, type a name on a double-click, and say nothing On Air', () => {
    const store = createProjectStore(newProject());
    store.commit(addArrangement(MAIN));
    store.commit(addArrangement(id(0xe2)));
    const session = createArrangeSession();
    const onRename = vi.fn();
    const { rerender } = render(
      <ArrangeTabs
        store={store}
        session={session}
        renaming={undefined}
        onRename={onRename}
        locked={false}
      />,
    );
    act(() => {
      session.setState({ cursor: 16 });
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Arrangement 2' }));
    expect(session.getState()).toMatchObject({ open: id(0xe2), cursor: 0 });
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Arrangement 2' }));
    expect(onRename).toHaveBeenCalledWith(id(0xe2));
    rerender(
      <ArrangeTabs
        store={store}
        session={session}
        renaming={undefined}
        onRename={onRename}
        locked
      />,
    );
    onRename.mockClear();
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Arrangement 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add arrangement' }));
    expect(onRename).not.toHaveBeenCalled();
    expect(store.getState().project.arrangements).toHaveLength(2);
  });

  it('adds one at its start, and keeps the tab being renamed selected', () => {
    const store = createProjectStore(newProject());
    store.commit(addArrangement(MAIN));
    const session = createArrangeSession();
    session.setState({ cursor: 16 });
    const onRename = vi.fn();
    const { rerender } = render(
      <ArrangeTabs
        store={store}
        session={session}
        renaming={undefined}
        onRename={onRename}
        locked={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add arrangement' }));
    const added = store.getState().project.arrangements[1]!.id;
    expect(session.getState()).toMatchObject({ open: added, cursor: 0 });
    expect(onRename).toHaveBeenCalledWith(added);
    rerender(
      <ArrangeTabs
        store={store}
        session={session}
        renaming={added}
        onRename={onRename}
        locked={false}
      />,
    );
    expect(
      screen
        .getByRole('textbox', { name: 'Arrangement name' })
        .closest('[role="tab"]'),
    ).toHaveAttribute('aria-selected', 'true');
  });
});
