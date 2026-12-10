import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipLayer, tipPlace } from './Tooltip';

const shown = () => document.querySelector('.tooltip');

function setup(delay = 0) {
  render(
    <>
      <TooltipLayer delay={delay} />
      <button type="button" aria-label="Zoom in" data-tip="Zoom in (+)">
        +
      </button>
      <button type="button" aria-label="Zoom out" data-tip="Zoom out (−)">
        −
      </button>
      <p>plain</p>
    </>,
  );
  return {
    zoomIn: screen.getByRole('button', { name: 'Zoom in' }),
    zoomOut: screen.getByRole('button', { name: 'Zoom out' }),
    plain: screen.getByText('plain'),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the tooltip layer', () => {
  it('draws the tip inside the full screen part, the only part shown then', () => {
    const { zoomIn } = setup();
    const full = zoomIn.parentElement ?? document.body;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => full,
    });
    try {
      fireEvent.pointerOver(zoomIn);
      expect(shown()?.parentElement).toBe(full);
    } finally {
      Reflect.deleteProperty(document, 'fullscreenElement');
    }
  });

  it('shows an element’s tip at once when the pointer is on it, and hides it when it leaves', () => {
    const { zoomIn, plain } = setup();
    expect(shown()).toBeNull();
    fireEvent.pointerOver(zoomIn);
    expect(shown()).toHaveTextContent('Zoom in (+)');
    expect(shown()).toHaveAttribute('aria-hidden', 'true');
    fireEvent.pointerOut(zoomIn, { relatedTarget: plain });
    fireEvent.pointerOver(plain);
    expect(shown()).toBeNull();
  });

  it('keeps the element’s own name: the tip is drawn only', () => {
    const { zoomIn } = setup();
    fireEvent.pointerOver(zoomIn);
    expect(zoomIn).toHaveAccessibleName('Zoom in');
    expect(zoomIn).not.toHaveAttribute('title');
  });

  it('shows one at a time, and hides on a press or on Escape', () => {
    const { zoomIn, zoomOut } = setup();
    fireEvent.pointerOver(zoomIn);
    fireEvent.pointerOver(zoomOut);
    expect(document.querySelectorAll('.tooltip')).toHaveLength(1);
    expect(shown()).toHaveTextContent('Zoom out (−)');
    fireEvent.pointerDown(zoomOut);
    expect(shown()).toBeNull();
    fireEvent.pointerOver(zoomIn);
    fireEvent.keyDown(zoomIn, { key: 'Escape' });
    expect(shown()).toBeNull();
  });

  it('keeps a live tip on through a press and the drag after it, following its value', async () => {
    const { plain } = setup();
    const point = document.createElement('button');
    point.dataset.tip = '49.09';
    point.dataset.tipLive = '';
    document.body.append(point);
    try {
      fireEvent.pointerDown(point, { button: 0 });
      expect(shown()).toHaveTextContent('49.09');
      fireEvent.focusOut(plain);
      fireEvent.pointerOver(plain);
      expect(shown()).toHaveTextContent('49.09');
      await act(async () => {
        point.dataset.tip = '60';
        await Promise.resolve();
      });
      expect(shown()).toHaveTextContent('60');
      fireEvent.pointerUp(window);
      expect(shown()).toBeNull();
      fireEvent.pointerDown(point, { button: 0 });
      fireEvent.keyDown(point, { key: 'Escape' });
      expect(shown()).toBeNull();
      fireEvent.pointerUp(window);
      fireEvent.pointerDown(point, { button: 2 });
      expect(shown()).toBeNull();
    } finally {
      point.remove();
    }
  });

  it('after a press, shows the pressed part’s tip again once the pointer has left it', () => {
    const { zoomIn, plain } = setup();
    fireEvent.pointerOver(zoomIn);
    fireEvent.pointerDown(zoomIn);
    expect(shown()).toBeNull();
    fireEvent.pointerOver(zoomIn);
    act(() => {
      zoomIn.focus();
    });
    expect(shown()).toBeNull();
    fireEvent.pointerOver(plain);
    fireEvent.pointerOver(zoomIn);
    expect(shown()).toHaveTextContent('Zoom in (+)');
  });

  it('shows on keyboard focus too, and hides when the focus leaves', () => {
    const { zoomIn } = setup();
    act(() => {
      zoomIn.focus();
    });
    expect(shown()).toHaveTextContent('Zoom in (+)');
    act(() => {
      zoomIn.blur();
    });
    expect(shown()).toBeNull();
  });

  it('shows the tip of an SVG part’s group when the pointer is on a shape inside it', () => {
    render(
      <>
        <TooltipLayer delay={0} />
        <svg>
          <g data-tip="A button">
            <path data-testid="shape" d="M0 0h4v4z" />
          </g>
        </svg>
      </>,
    );
    fireEvent.pointerOver(screen.getByTestId('shape'));
    expect(shown()).toHaveTextContent('A button');
  });

  it('waits the delay for the first tip, then shows the next ones at once', () => {
    vi.useFakeTimers();
    const { zoomIn, zoomOut } = setup(400);
    fireEvent.pointerOver(zoomIn);
    expect(shown()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(shown()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(shown()).toHaveTextContent('Zoom in (+)');
    fireEvent.pointerOut(zoomIn, { relatedTarget: zoomOut });
    fireEvent.pointerOver(zoomOut);
    expect(shown()).toHaveTextContent('Zoom out (−)');
  });
});

describe('where a tip goes', () => {
  const window = { width: 1000, height: 800 };
  const tip = { width: 80, height: 40 };
  const box = (top: number, left: number) => ({
    top,
    bottom: top + 20,
    left,
    width: 40,
  });

  it('goes 6 px under its element, centered on it', () => {
    expect(tipPlace(box(100, 200), tip, window)).toEqual({
      left: 180,
      top: 126,
    });
  });

  it('goes above when it would reach the last 8 px of the window', () => {
    expect(tipPlace(box(726, 200), tip, window).top).toBe(752);
    expect(tipPlace(box(727, 200), tip, window).top).toBe(727 - 6 - 40);
  });

  it('stops 8 px from the right edge', () => {
    expect(tipPlace(box(100, 960), tip, window).left).toBe(1000 - 8 - 80);
  });
});

describe('the tooltip layer, closely', () => {
  const sealed = (type: string, live = false) => {
    const element = document.createElement('button');
    element.dataset.tip = 'Sealed';
    if (live) element.dataset.tipLive = '';
    element.addEventListener(type, (event) => {
      event.stopPropagation();
    });
    document.body.append(element);
    return element;
  };

  afterEach(() => {
    for (const element of document.querySelectorAll('[data-tip="Sealed"]')) {
      element.remove();
    }
  });

  it('places the tip once it is drawn', () => {
    const { zoomIn } = setup();
    fireEvent.pointerOver(zoomIn);
    expect((shown() as HTMLElement).style.visibility).toBe('');
  });

  it('hides when the pointer leaves for a part with no tip', () => {
    const { zoomIn, plain } = setup();
    fireEvent.pointerOver(zoomIn);
    fireEvent.pointerOut(zoomIn, { relatedTarget: plain });
    expect(shown()).toBeNull();
  });

  it('hides on a press on a part with no tip', () => {
    const { zoomIn, plain } = setup();
    fireEvent.pointerOver(zoomIn);
    fireEvent.pointerDown(plain, { button: 0 });
    expect(shown()).toBeNull();
  });

  it('keeps a held live tip when the pointer leaves it', () => {
    const { plain } = setup();
    const point = sealed('nothing', true);
    fireEvent.pointerDown(point, { button: 0 });
    fireEvent.pointerOut(point, { relatedTarget: plain });
    expect(shown()).toHaveTextContent('Sealed');
  });

  it('keeps the tip on a key other than Escape', () => {
    const { zoomIn } = setup();
    fireEvent.pointerOver(zoomIn);
    fireEvent.keyDown(zoomIn, { key: 'a' });
    expect(shown()).toHaveTextContent('Zoom in (+)');
  });

  it('hides on a press or Escape that the part keeps to itself', () => {
    setup();
    const pressed = sealed('pointerdown');
    fireEvent.pointerOver(pressed);
    fireEvent.pointerDown(pressed, { button: 2 });
    expect(shown()).toBeNull();
    const keyed = sealed('keydown');
    fireEvent.pointerOver(keyed);
    fireEvent.keyDown(keyed, { key: 'Escape' });
    expect(shown()).toBeNull();
  });

  for (const type of ['pointerup', 'pointercancel']) {
    it(`ends a held live tip on a ${type} the part keeps to itself`, () => {
      setup();
      const point = sealed(type, true);
      fireEvent.pointerDown(point, { button: 0 });
      fireEvent(point, new PointerEvent(type, { bubbles: true }));
      expect(shown()).toBeNull();
    });
  }

  it('waits the delay again once no tip has shown for a while', () => {
    vi.useFakeTimers();
    const { zoomIn, zoomOut, plain } = setup(400);
    fireEvent.pointerOver(zoomIn);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    fireEvent.pointerOut(zoomIn, { relatedTarget: plain });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.pointerOver(zoomOut);
    expect(shown()).toBeNull();
  });
});
