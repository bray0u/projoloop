import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type {
  RemoteMouse,
  RemoteMove,
  RemotePress,
  RemoteShow,
} from '../domain/remote';
import type { RemoteLink, RemoteView } from './remote-link';
import { RemotePage } from './RemotePage';

const SHOW: RemoteShow = {
  name: 'Sample project',
  onAir: false,
  blackout: false,
  held: false,
  auto: {
    id: 'auto',
    name: 'Auto',
    state: 'idle',
    note: 'Scenes in order · every 8 bars',
  },
  presets: [
    { id: 'p1', name: 'Warm up', state: 'on', note: '' },
    {
      id: 'p2',
      name: 'Full on',
      state: 'waiting',
      note: 'Next bar · in 2 beats',
    },
    { id: 'p3', name: 'Broken', state: 'off', note: '' },
  ],
  arrangements: [
    { id: 'a1', name: 'Opening', state: 'idle', note: '16 bars · Loop' },
  ],
  mice: [],
  padRate: 30,
};

function open(view: Partial<RemoteView> = {}) {
  const store = createStore<RemoteView>(() => ({
    show: SHOW,
    connected: true,
    ...view,
  }));
  const presses: RemotePress[] = [];
  const moves: RemoteMove[] = [];
  const link: RemoteLink = {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    press: (press) => presses.push(press),
    mouse: (move) => moves.push(move),
    close: () => undefined,
  };
  render(<RemotePage link={link} />);
  return {
    presses,
    moves,
    set: (next: Partial<RemoteView>) => {
      act(() => {
        store.setState(next);
      });
    },
  };
}

const pad = (name: string | RegExp) => screen.getByRole('button', { name });
const blackout = () =>
  screen.getByRole('button', {
    name: /Blackout|Black out\?|Release\?|At the computer/,
  });

describe('the phone page', () => {
  it('names the project and says Off Air or On Air as a sign, not a button', () => {
    const { set } = open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Sample project',
    );
    expect(screen.getByRole('status').textContent).toBe('OFF AIR');
    set({ show: { ...SHOW, onAir: true } });
    expect(screen.getByRole('status').textContent).toBe('ON AIR');
    expect(screen.queryByRole('button', { name: /air/i })).toBeNull();
  });

  it('shows Auto, the show presets and the arrangements, in that order', () => {
    open();
    expect(
      screen.getAllByRole('button').map((button) => button.textContent),
    ).toEqual([
      'Blackout',
      'AutoScenes in order · every 8 bars',
      'Warm up',
      'Full onNext bar · in 2 beats',
      'Broken',
      'Opening16 bars · Loop',
    ]);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['Show presets', 'Arrangements']);
  });

  it('draws the loop icon on Auto only', () => {
    open();
    expect(pad(/^Auto/).querySelector('svg')).not.toBeNull();
    expect(pad(/Warm up/).querySelector('svg')).toBeNull();
    expect(pad(/Opening/).querySelector('svg')).toBeNull();
  });

  it('leaves out a group with nothing in it', () => {
    open({ show: { ...SHOW, presets: [], arrangements: [] } });
    expect(screen.queryAllByRole('heading', { level: 2 })).toEqual([]);
    expect(pad(/^Auto/)).toBeTruthy();
  });

  it('lights the pad that is on and marks the one that waits', () => {
    open();
    expect(pad('Warm up').getAttribute('aria-pressed')).toBe('true');
    expect(pad(/^Full on/).getAttribute('aria-pressed')).toBe('false');
    expect(pad(/^Full on/).classList.contains('waiting')).toBe(true);
  });

  it('one press on a pad asks for it', () => {
    const { presses } = open();
    fireEvent.click(pad(/^Auto/));
    fireEvent.click(pad('Warm up'));
    fireEvent.click(pad(/^Opening/));
    expect(presses).toEqual([
      { kind: 'auto' },
      { kind: 'recall', preset: 'p1' },
      { kind: 'arrangement', arrangement: 'a1' },
    ]);
  });

  it('a pad that can’t be pressed says so and asks nothing', () => {
    const { presses } = open();
    expect(pad('Broken').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(pad('Broken'));
    expect(presses).toEqual([]);
  });

  it('Blackout takes two presses: the first asks, the second blacks out', () => {
    const { presses } = open();
    fireEvent.click(blackout());
    expect(blackout().textContent).toBe('Black out?');
    expect(blackout().classList.contains('armed')).toBe(true);
    expect(presses).toEqual([]);
    fireEvent.click(blackout());
    expect(presses).toEqual([{ kind: 'blackout' }]);
    expect(blackout().textContent).toBe('Blackout');
  });

  it('the release takes two presses too', () => {
    const { presses } = open({ show: { ...SHOW, blackout: true } });
    expect(blackout().classList.contains('on')).toBe(true);
    expect(blackout().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(blackout());
    expect(blackout().textContent).toBe('Release?');
    expect(blackout().classList.contains('on')).toBe(false);
    fireEvent.click(blackout());
    expect(presses).toEqual([{ kind: 'release' }]);
  });

  it('while the computer’s review holds the release, says so and asks nothing', () => {
    const { presses, set } = open({
      show: { ...SHOW, blackout: true, held: true },
    });
    expect(blackout().textContent).toBe('At the computer');
    expect(blackout().getAttribute('aria-disabled')).toBe('true');
    expect(blackout().classList.contains('on')).toBe(true);
    fireEvent.click(blackout());
    fireEvent.click(blackout());
    expect(presses).toEqual([]);
    expect(blackout().textContent).toBe('At the computer');
    set({ show: { ...SHOW, blackout: true } });
    fireEvent.click(blackout());
    fireEvent.click(blackout());
    expect(presses).toEqual([{ kind: 'release' }]);
  });

  it('a held release does not stop a blackout', () => {
    const { presses } = open({ show: { ...SHOW, held: true } });
    expect(blackout().textContent).toBe('Blackout');
    fireEvent.click(blackout());
    fireEvent.click(blackout());
    expect(presses).toEqual([{ kind: 'blackout' }]);
  });

  it('a release armed when the review comes to hold it is put back', () => {
    const { presses, set } = open({ show: { ...SHOW, blackout: true } });
    fireEvent.click(blackout());
    expect(blackout().textContent).toBe('Release?');
    set({ show: { ...SHOW, blackout: true, held: true } });
    expect(blackout().textContent).toBe('At the computer');
    fireEvent.click(blackout());
    expect(presses).toEqual([]);
  });

  it('a press anywhere else puts an armed Blackout back', () => {
    const { presses } = open();
    fireEvent.click(blackout());
    fireEvent.pointerDown(blackout());
    expect(blackout().textContent).toBe('Black out?');
    fireEvent.pointerDown(pad('Warm up'));
    expect(blackout().textContent).toBe('Blackout');
    fireEvent.click(blackout());
    expect(presses).toEqual([]);
  });

  it('with the link lost, says Not connected, keeps the pads and takes no press', () => {
    const { presses, set } = open();
    set({ connected: false });
    expect(screen.getByRole('status').textContent).toBe('Not connected');
    expect(document.querySelector('.remote')?.classList.contains('lost')).toBe(
      true,
    );
    fireEvent.click(pad('Warm up'));
    fireEvent.click(blackout());
    fireEvent.click(blackout());
    expect(blackout().textContent).toBe('Blackout');
    expect(presses).toEqual([]);
    expect(pad('Warm up').getAttribute('aria-disabled')).toBe('true');
  });

  it('with no project open, says so under the app’s name', () => {
    open({ show: null });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Projoloop',
    );
    expect(screen.getByText('No project open')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('OFF AIR');
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('before anything is heard, shows only its name and Not connected', () => {
    open({ show: undefined, connected: false });
    expect(screen.getByRole('status').textContent).toBe('Not connected');
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryByText('No project open')).toBeNull();
  });
});

describe('the Mouse pad of the phone page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const ONE: RemoteMouse = {
    id: 's1',
    name: 'Scene 1 · Layer 2',
    aspect: 2,
    note: '',
  };
  const TWO: RemoteMouse = { ...ONE, id: 's2', name: 'Scene 2 · Layer 1' };

  function withPad(mice: RemoteMouse[], view: Partial<RemoteView> = {}) {
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 20, top: 300, width: 200, height: 100 } as DOMRect,
    );
    const made = open({ show: { ...SHOW, mice }, ...view });
    const pad = (name = ONE.name) =>
      screen.getByRole('group', { name: `${name} mouse` });
    const capture = vi.fn();
    pad(mice[0]!.name).setPointerCapture = capture;
    const dot = () => document.querySelector<HTMLElement>('.remote-mouse-dot');
    return { ...made, pad, dot, capture };
  }

  it('is left out while no shader uses the mouse', () => {
    open();
    expect(screen.queryByRole('heading', { name: 'Mouse' })).toBeNull();
    expect(document.querySelector('.remote-mouse-pad')).toBeNull();
  });

  it('comes last, in the scene’s shape, named by its scene and layer, with no dot yet', () => {
    const { pad, dot } = withPad([ONE]);
    const titles = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(['Show presets', 'Arrangements', 'Mouse']);
    expect(screen.getByText('Scene 1 · Layer 2')).toBeInTheDocument();
    expect(pad().style.aspectRatio).toBe('2 / 1');
    expect(dot()).toBeNull();
  });

  it('a finger down holds the mouse down where it is, from the left and the bottom', () => {
    const { pad, moves, dot, capture } = withPad([ONE]);
    fireEvent.pointerDown(pad(), { clientX: 70, clientY: 325, pointerId: 4 });
    expect(moves).toEqual([
      { kind: 'mouse', source: 's1', x: 0.25, y: 0.75, down: true },
    ]);
    expect(capture).toHaveBeenCalledWith(4);
    expect(dot()!.className).toBe('remote-mouse-dot held');
    expect(dot()!.style.left).toBe('25%');
    expect(dot()!.style.top).toBe('25%');
  });

  it('follows the finger, stays on the pad, and lifts where it ends; the dot stays', () => {
    const { pad, moves, dot } = withPad([ONE]);
    fireEvent.pointerMove(pad(), { clientX: 120, clientY: 350 });
    expect(moves).toEqual([]);
    fireEvent.pointerDown(pad(), { clientX: 70, clientY: 325 });
    fireEvent.pointerMove(pad(), { clientX: 120, clientY: 350 });
    fireEvent.pointerMove(pad(), { clientX: 900, clientY: 0 });
    fireEvent.pointerUp(pad(), { clientX: 900, clientY: 0 });
    fireEvent.pointerUp(pad(), { clientX: 900, clientY: 0 });
    expect(moves.slice(1).map(({ x, y, down }) => [x, y, down])).toEqual([
      [0.5, 0.5, true],
      [1, 1, true],
      [1, 1, false],
    ]);
    expect(dot()!.className).toBe('remote-mouse-dot');
    expect(dot()!.style.left).toBe('100%');
    expect(dot()!.style.top).toBe('0%');
  });

  it('lifts when the press is taken away', () => {
    const { pad, moves } = withPad([ONE]);
    fireEvent.pointerDown(pad(), { clientX: 70, clientY: 325 });
    fireEvent.pointerCancel(pad(), { clientX: 70, clientY: 325 });
    expect(moves.at(-1)).toMatchObject({ x: 0.25, y: 0.75, down: false });
  });

  it('says which settings the Timeline moves', () => {
    withPad([{ ...ONE, note: 'Timeline moves Mouse X' }]);
    expect(screen.getByText('Timeline moves Mouse X')).toBeInTheDocument();
  });

  it('with several shaders, a button each picks whose pad shows', () => {
    const { pad, moves } = withPad([ONE, TWO]);
    expect(pad(ONE.name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ONE.name })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: TWO.name }));
    expect(
      screen.queryByRole('group', { name: `${ONE.name} mouse` }),
    ).toBeNull();
    const second = pad(TWO.name);
    second.setPointerCapture = vi.fn();
    fireEvent.pointerDown(second, { clientX: 70, clientY: 325 });
    expect(moves.at(-1)).toMatchObject({ source: 's2', down: true });
  });

  it('lifts the finger of a pad that goes away mid-press', () => {
    const { pad, moves, set } = withPad([ONE]);
    fireEvent.pointerDown(pad(), { clientX: 70, clientY: 325 });
    set({ show: { ...SHOW, mice: [] } });
    expect(moves.at(-1)).toEqual({
      kind: 'mouse',
      source: 's1',
      x: 0.25,
      y: 0.75,
      down: false,
    });
    expect(document.querySelector('.remote-mouse-pad')).toBeNull();
  });

  it('with the link lost, takes no finger and shows the held one up', () => {
    const { pad, moves, dot, set } = withPad([ONE]);
    fireEvent.pointerDown(pad(), { clientX: 70, clientY: 325 });
    set({ connected: false });
    expect(dot()!.className).toBe('remote-mouse-dot');
    expect(pad()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.pointerMove(pad(), { clientX: 120, clientY: 350 });
    fireEvent.pointerDown(pad(), { clientX: 120, clientY: 350 });
    expect(moves).toHaveLength(1);
  });

  it('takes no finger on a pad with no width, and shows no button for one shader', () => {
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 0, top: 0, width: 0, height: 100 } as DOMRect,
    );
    const made = open({ show: { ...SHOW, mice: [ONE] } });
    expect(screen.queryByRole('button', { name: ONE.name })).toBeNull();
    fireEvent.pointerDown(screen.getByRole('group', { name: /mouse/ }), {
      clientX: 0,
      clientY: 50,
    });
    expect(made.moves).toEqual([]);
  });

  it('takes no finger before the pad has a size', () => {
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 0, top: 0, width: 0, height: 0 } as DOMRect,
    );
    const made = open({ show: { ...SHOW, mice: [ONE] } });
    fireEvent.pointerDown(screen.getByRole('group', { name: /mouse/ }), {
      clientX: 0,
      clientY: 0,
    });
    expect(made.moves).toEqual([]);
  });
});
