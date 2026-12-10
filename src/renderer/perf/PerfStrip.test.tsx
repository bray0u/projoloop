import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MachineLoad } from '../../domain/machine-load';
import type { FrameCost } from '../../runtime/frame-cost';
import { createCostRuntime } from '../cost/cost-runtime';
import { PerfStrip } from './PerfStrip';
import { createMachineLoadRuntime } from './perf-services';
import { STRIP } from './perf-strip';

function setup() {
  let time = 0;
  let listener: ((cost: FrameCost) => void) | undefined;
  let timer: (() => void) | undefined;
  const cost = createCostRuntime({
    client: {
      measure(next) {
        listener = next;
      },
    },
    now: () => time,
    every(_, run) {
      timer = run;
      return () => {
        timer = undefined;
      };
    },
    frames: () => () => undefined,
  });
  let watchingLoad = 0;
  const load = createMachineLoadRuntime({});
  const watchLoad = load.watch.bind(load);
  load.watch = () => {
    watchingLoad += 1;
    const stop = watchLoad();
    return () => {
      watchingLoad -= 1;
      stop();
    };
  };
  const opened: string[] = [];
  return {
    cost,
    load,
    opened,
    onOpen: () => {
      opened.push('open');
    },
    measuring: () => listener !== undefined,
    watchingLoad: () => watchingLoad,
    draw: (gpu: number, prepare = 0.5) => {
      listener?.({
        gpu: {
          draws: [{ owner: { part: 'clear', render: 'scene' }, ms: gpu }],
          betweenMs: 0,
        },
        prepareMs: prepare,
        behindMs: 0,
        uploads: [],
        covered: [],
      });
    },
    pass: (ms: number) => {
      act(() => {
        time += ms;
        timer?.();
      });
    },
    setLoad: (next: MachineLoad) => {
      act(() => {
        load.state.setState(next, true);
      });
    },
  };
}

const LOAD: MachineLoad = {
  cpuPercent: 18,
  ramBytes: 1.6 * 1024 ** 3,
  ramFree: 0.5,
  gpuPercent: 41,
  decodePercent: 2,
  vramBytes: 0.9 * 1024 ** 3,
};

describe('the performance strip', () => {
  it('measures the frames and reads the load only while shown', () => {
    const s = setup();
    const view = render(
      <PerfStrip cost={s.cost} load={s.load} shown={false} onOpen={s.onOpen} />,
    );
    expect(s.measuring()).toBe(false);
    expect(s.watchingLoad()).toBe(0);
    view.rerender(
      <PerfStrip cost={s.cost} load={s.load} shown onOpen={s.onOpen} />,
    );
    expect(s.measuring()).toBe(true);
    expect(s.watchingLoad()).toBe(1);
    view.unmount();
    expect(s.measuring()).toBe(false);
    expect(s.watchingLoad()).toBe(0);
  });

  it('shows GPU over VRAM, CPU over RAM, and no word while the frame fits', () => {
    const s = setup();
    render(<PerfStrip cost={s.cost} load={s.load} shown onOpen={s.onOpen} />);
    s.setLoad(LOAD);
    act(() => {
      s.draw(8);
    });
    s.pass(500);
    const open = screen.getByRole('button', {
      name: "Performance. Opens Run's Performance",
    });
    expect(
      [...open.querySelectorAll('.perf-readings > span')].map(
        (reading) => reading.textContent,
      ),
    ).toEqual(['GPU41%', 'CPU18%', 'VRAM0.9 GB', 'RAM1.6 GB']);
    expect(open.querySelector('.perf-limit')).toBeNull();
  });

  it('names what limits the frame, with the warning sign', () => {
    const s = setup();
    render(<PerfStrip cost={s.cost} load={s.load} shown onOpen={s.onOpen} />);
    s.setLoad(LOAD);
    act(() => {
      s.draw(20);
    });
    s.pass(500);
    const open = screen.getByRole('button', {
      name: "Performance: GPU limits the frame. Opens Run's Performance",
    });
    expect(open.querySelector('.perf-limit')?.textContent).toBe('GPU');
  });

  it('draws the recent frames on every display frame, in the theme’s colors', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (tick: FrameRequestCallback) => {
      frames.push(tick);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const drawn: string[] = [];
    let style = '';
    const context = {
      setTransform: () => undefined,
      clearRect: () => undefined,
      set fillStyle(value: string) {
        style = value;
      },
      fillRect: () => {
        drawn.push(style);
      },
      strokeStyle: '',
      lineWidth: 1,
      setLineDash: () => undefined,
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      stroke: () => undefined,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(150);
    const s = setup();
    const view = render(
      <PerfStrip cost={s.cost} load={s.load} shown onOpen={s.onOpen} />,
    );
    const canvas = view.container.querySelector('canvas');
    canvas?.style.setProperty('--part-prepare', 'olive');
    canvas?.style.setProperty('--part-gpu', 'blue');
    frames.shift()?.(0);
    act(() => {
      s.draw(4, 2);
    });
    frames.shift()?.(0);
    expect(drawn).toEqual(['olive', 'blue']);
    expect(frames).toHaveLength(1);
    view.rerender(
      <PerfStrip cost={s.cost} load={s.load} shown={false} onOpen={s.onOpen} />,
    );
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('the canvas', () => {
    function stubCanvas(
      options: { context?: boolean; ratio?: number; width?: number } = {},
    ) {
      let width = options.width ?? 200;
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
        () => width,
      );
      const frames: FrameRequestCallback[] = [];
      vi.stubGlobal('requestAnimationFrame', (tick: FrameRequestCallback) => {
        frames.push(tick);
        return frames.length;
      });
      vi.stubGlobal('cancelAnimationFrame', () => undefined);
      vi.stubGlobal('devicePixelRatio', options.ratio);
      const transforms: number[][] = [];
      const context = {
        setTransform: (...args: number[]) => {
          transforms.push(args);
        },
        clearRect: () => undefined,
        fillStyle: '',
        fillRect: () => undefined,
        strokeStyle: '',
        lineWidth: 1,
        setLineDash: () => undefined,
        beginPath: () => undefined,
        moveTo: () => undefined,
        lineTo: () => undefined,
        stroke: () => undefined,
      };
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
        options.context === false
          ? null
          : (context as unknown as CanvasRenderingContext2D),
      );
      return {
        frames,
        transforms,
        resize: (next: number) => {
          width = next;
        },
      };
    }

    const strip = (shown: boolean) => {
      const s = setup();
      const view = render(
        <PerfStrip
          cost={s.cost}
          load={s.load}
          shown={shown}
          onOpen={s.onOpen}
        />,
      );
      const canvas = view.container.querySelector('canvas');
      return { canvas, s };
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('is drawn at the screen’s pixel ratio', () => {
      const { frames, transforms } = stubCanvas({ ratio: 2, width: 200 });
      const { canvas } = strip(true);
      frames.shift()?.(0);
      expect([canvas?.width, canvas?.height]).toEqual([400, STRIP.height * 2]);
      expect(transforms).toEqual([[2, 0, 0, 2, 0, 0]]);
    });

    it('is drawn at one pixel a pixel when the screen gives no ratio', () => {
      const { frames } = stubCanvas({ ratio: 0, width: 200 });
      const { canvas } = strip(true);
      frames.shift()?.(0);
      expect([canvas?.width, canvas?.height]).toEqual([200, STRIP.height]);
    });

    it('follows its width, and keeps the frames as far back as it shows', () => {
      vi.spyOn(performance, 'now').mockReturnValue(0);
      const { frames, resize } = stubCanvas({ width: 200 });
      const { canvas, s } = strip(true);
      act(() => {
        s.draw(4);
      });
      expect(s.cost.recent()).toHaveLength(0);
      frames.shift()?.(0);
      const at = (ms: number) => {
        s.pass(ms);
        act(() => {
          s.draw(4);
        });
      };
      at(0);
      at(6400);
      expect(s.cost.recent()).toHaveLength(2);
      at(1);
      expect(s.cost.recent()).toHaveLength(2);
      resize(100);
      frames.shift()?.(0);
      expect(canvas?.width).toBe(100);
      at(3000);
      expect(s.cost.recent()).toHaveLength(3);
      at(201);
      expect(s.cost.recent()).toHaveLength(2);
    });

    it('takes its size on its first display frame, even with no room', () => {
      for (const width of [0, 1]) {
        const { frames } = stubCanvas({ ratio: 1, width });
        const { canvas } = strip(true);
        frames.shift()?.(0);
        expect(canvas?.width).toBe(width);
        vi.restoreAllMocks();
      }
    });

    it('is not drawn while hidden, nor without a 2D context', () => {
      const hidden = stubCanvas();
      strip(false);
      expect(hidden.frames).toHaveLength(0);
      vi.restoreAllMocks();
      const none = stubCanvas({ context: false });
      strip(true);
      expect(none.frames).toHaveLength(0);
    });
  });

  it("opens Run's Performance on a click", () => {
    const s = setup();
    render(<PerfStrip cost={s.cost} load={s.load} shown onOpen={s.onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /^Performance/ }));
    expect(s.opened).toEqual(['open']);
  });
});
