import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRowDrag } from './row-drag';

type Row = { id: string };
type Lands = (
  dragged: Row,
  place: Row,
  below: boolean,
  copy: boolean,
) => string | null | undefined;

const ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const ROW = 40;
const LIST_TOP = 100;
const LIST_BOTTOM = 300;

let copies: boolean[] = [];
const landsEverywhere: Lands = (_dragged, place, below, copy) => {
  copies.push(copy);
  return `${place.id} ${below ? 'after' : 'before'}`;
};

function List({
  count = ROWS.length,
  lands = landsEverywhere,
  commit = () => undefined,
  copy,
  scrolls = true,
  outside = false,
  foot = false,
}: {
  count?: number;
  lands?: Lands;
  commit?: (drop: string) => void;
  copy?: boolean;
  scrolls?: boolean;
  outside?: boolean;
  foot?: boolean;
}) {
  const drag = useRowDrag<Row, string>(
    lands,
    commit,
    copy ? 'layers.drag.copy' : undefined,
  );
  return (
    <>
      {outside && (
        <div data-testid="other" style={{ overflowY: 'auto' }}>
          <div data-testid="hidden" {...drag.target({ id: 'hidden' })}>
            hidden
          </div>
          <div data-testid="top" {...drag.target({ id: 'top' })}>
            top
          </div>
        </div>
      )}
      <div data-testid="scroller" style={scrolls ? { overflowY: 'auto' } : {}}>
        <ul>
          {ROWS.slice(0, count).map((id) => (
            <li key={id} data-testid={id} {...drag.target({ id })}>
              <span data-testid={`grip ${id}`} {...drag.grip({ id })} />
              {id}
            </li>
          ))}
        </ul>
        {foot && (
          <div
            data-testid="foot"
            {...drag.alsoOn({ id: ROWS[count - 1]! }, 'after')}
          >
            foot
          </div>
        )}
      </div>
    </>
  );
}

let scrolled = 0;
let frames: FrameRequestCallback[] = [];

const box = (top: number, height: number) => ({
  top,
  bottom: top + height,
  left: 0,
  right: 100,
  width: 100,
  height,
  x: 0,
  y: top,
  toJSON: () => undefined,
});

beforeEach(() => {
  copies = [];
  scrolled = 0;
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    frames.push(frame);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const element = this as HTMLElement;
      const place = element.dataset['dropPlace'];
      if (place === 'top' || element.dataset['testid'] === 'other') {
        return box(40, ROW);
      }
      if (place === 'hidden') return box(0, ROW);
      if (element.dataset['testid'] === 'foot') return box(180, ROW);
      if (place !== undefined) {
        return box(LIST_TOP + ROWS.indexOf(place) * ROW - scrolled, ROW);
      }
      if (element.dataset['testid'] === 'scroller') {
        return box(LIST_TOP, LIST_BOTTOM - LIST_TOP);
      }
      return box(0, 0);
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

const row = (id: string) => screen.getByTestId(id);
const scroller = () => screen.getByTestId('scroller');

function setup(props: Parameters<typeof List>[0] = {}) {
  render(<List {...props} />);
  Object.defineProperty(scroller(), 'scrollTop', {
    configurable: true,
    get: () => scrolled,
    set: (value: number) => {
      scrolled = value;
    },
  });
}

const start = (id: string) => {
  fireEvent.dragStart(screen.getByTestId(`grip ${id}`), {
    dataTransfer: { setDragImage: vi.fn(), effectAllowed: '' },
  });
};

function drag(
  kind: 'dragOver' | 'drop' | 'dragLeave',
  target: Element,
  at: {
    clientX?: number;
    clientY?: number;
    ctrlKey?: boolean;
    metaKey?: boolean;
  },
) {
  const event = createEvent[kind](target, { dataTransfer: { dropEffect: '' } });
  for (const [key, value] of Object.entries({
    clientX: 50,
    clientY: 150,
    ctrlKey: false,
    metaKey: false,
    ...at,
  })) {
    Object.defineProperty(event, key, { value });
  }
  fireEvent(target, event);
  return event as DragEvent;
}

const frame = (now: number) => {
  const next = frames.shift();
  if (!next) throw new Error('No frame asked for.');
  act(() => {
    next(now);
  });
};

const UNDER = LIST_BOTTOM + 8;

describe('a row’s marks', () => {
  it('marks the half of a row the pointer is over, its middle above', () => {
    setup();
    start('a');
    drag('dragOver', row('b'), { clientY: 150 });
    expect(row('b')).toHaveClass('drop-before');
    drag('dragOver', row('b'), { clientY: 160 });
    expect(row('b')).toHaveClass('drop-before');
    drag('dragOver', row('b'), { clientY: 170 });
    expect(row('b')).toHaveClass('drop-after');
  });

  it('gives a quiet row no class, and a draggable grip', () => {
    setup();
    expect(row('b')).not.toHaveAttribute('class');
    expect(screen.getByTestId('grip b')).toHaveAttribute('draggable', 'true');
  });

  it('drops on a row released over without a mark before', () => {
    const commit = vi.fn();
    setup({ commit });
    start('a');
    drag('drop', row('c'), { clientY: 190 });
    expect(commit).toHaveBeenCalledWith('c before', { id: 'a' });
  });

  it('asks for no copy without `copies`, Ctrl held or not', () => {
    setup();
    start('a');
    const over = drag('dragOver', scroller(), { clientY: 150, ctrlKey: true });
    expect(over.dataTransfer?.dropEffect).toBe('move');
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.every((copy) => !copy)).toBe(true);
  });

  it('over a row, asks for no copy without `copies`, Ctrl held or not', () => {
    setup();
    start('a');
    const over = drag('dragOver', row('b'), { ctrlKey: true });
    expect(over.dataTransfer?.dropEffect).toBe('move');
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.every((copy) => !copy)).toBe(true);
  });

  it('over a row, with `copies`, copies with Ctrl or Cmd held only', () => {
    setup({ copy: true });
    start('a');
    const plain = drag('dragOver', row('b'), {});
    expect(plain.dataTransfer?.dropEffect).toBe('move');
    expect(copies.every((copy) => !copy)).toBe(true);
    copies = [];
    const ctrl = drag('dragOver', row('b'), { ctrlKey: true });
    expect(ctrl.dataTransfer?.dropEffect).toBe('copy');
    expect(copies.every((copy) => copy)).toBe(true);
    copies = [];
    const cmd = drag('dragOver', row('b'), { metaKey: true });
    expect(cmd.dataTransfer?.dropEffect).toBe('copy');
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.every((copy) => copy)).toBe(true);
  });
});

describe('the nearest place, away from every row', () => {
  it('marks the row at the pointer’s height, beside the list', () => {
    setup();
    start('a');
    drag('dragOver', scroller(), { clientY: 230 });
    expect(row('d')).toHaveClass('drop-before');
  });

  it('marks the one row of a list without a scrolling box', () => {
    setup({ count: 1, scrolls: false });
    start('a');
    drag('dragOver', scroller(), { clientY: 500 });
    expect(row('a')).toHaveClass('drop-after');
  });

  it('marks a row that takes a drop on one side only', () => {
    const above: Lands = (_dragged, place, below) =>
      below ? undefined : `${place.id} before`;
    setup({ count: 1, lands: above });
    start('a');
    drag('dragOver', scroller(), { clientY: 20 });
    expect(row('a')).toHaveClass('drop-before');
  });

  it('above everything, marks the first place shown, even in another panel', () => {
    setup({ outside: true });
    start('a');
    drag('dragOver', scroller(), { clientY: 0 });
    expect(row('top')).toHaveClass('drop-before');
    expect(row('a')).not.toHaveClass('drop-before');
    expect(row('hidden')).not.toHaveClass('drop-before');
  });

  it('never marks a row scrolled out of its box, even beside a place outside it', () => {
    setup({ outside: true });
    scrolled = 80;
    start('c');
    drag('dragOver', scroller(), { clientY: 85 });
    expect(row('top')).toHaveClass('drop-after');
    expect(row('b')).not.toHaveClass('drop-after');
  });

  it('shows an area’s mark on the row it drops on; the row keeps both halves', () => {
    setup({ count: 2, foot: true });
    start('a');
    drag('dragOver', screen.getByTestId('foot'), { clientY: 190 });
    expect(row('b')).toHaveClass('drop-after');
    expect(screen.getByTestId('foot')).not.toHaveClass('drop-after');
    drag('dragOver', scroller(), { clientY: 145 });
    expect(row('b')).toHaveClass('drop-before');
    drag('dragOver', scroller(), { clientY: 290 });
    expect(row('b')).toHaveClass('drop-after');
  });

  it('marks a row that takes a drop below it only', () => {
    const under: Lands = (_dragged, place, below) =>
      below ? `${place.id} after` : undefined;
    setup({ count: 1, lands: under });
    start('a');
    drag('dragOver', scroller(), { clientY: 500 });
    expect(row('a')).toHaveClass('drop-after');
  });
});

describe('scrolling at the list’s edges', () => {
  it('scrolls whole pixels each frame, the rest carried, none when away from an edge', () => {
    setup();
    start('a');
    drag('dragOver', scroller(), { clientY: UNDER });
    frame(3);
    expect(scrolled).toBe(1);
    frame(103);
    expect(scrolled).toBe(40);
    drag('dragOver', scroller(), { clientY: 200 });
    frame(1103);
    expect(scrolled).toBe(40);
    drag('dragOver', scroller(), { clientY: UNDER });
    frame(1203);
    expect(scrolled).toBe(79);
  });

  it('marks the row the scroll brings under the pointer', () => {
    setup();
    start('a');
    drag('dragOver', scroller(), { clientY: UNDER });
    expect(row('e')).toHaveClass('drop-after');
    frame(100);
    expect(row('f')).toHaveClass('drop-after');
  });

  it('follows a pointer over a row that keeps its events to itself', () => {
    setup();
    start('a');
    drag('dragOver', row('e'), { clientY: UNDER });
    frame(100);
    expect(scrolled).toBe(39);
  });

  it.each([
    [0, 150],
    [150, 0],
    ['width', 150],
    [150, 'height'],
  ] as const)('stops once the pointer leaves the window at %s, %s', (x, y) => {
    setup();
    start('a');
    drag('dragOver', scroller(), { clientY: UNDER });
    drag('dragLeave', scroller(), {
      clientX: x === 'width' ? window.innerWidth : x,
      clientY: y === 'height' ? window.innerHeight : y,
    });
    frame(1000);
    expect(scrolled).toBe(0);
    drag('dragOver', scroller(), { clientY: UNDER });
    frame(1100);
    expect(scrolled).toBe(39);
  });

  it.each([
    [1, 150],
    [150, 1],
  ])('keeps scrolling when the pointer leaves a part at %s, %s', (x, y) => {
    setup();
    start('a');
    drag('dragOver', scroller(), { clientY: UNDER });
    drag('dragLeave', scroller(), { clientX: x, clientY: y });
    frame(100);
    expect(scrolled).toBe(39);
  });
});
