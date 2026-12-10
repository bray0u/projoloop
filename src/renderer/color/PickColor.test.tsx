import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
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
import { addEffect } from '../../domain/effect-edits';
import type { EffectId, Layer, Project } from '../../domain/project';
import { trialKey, trialProject } from '../../domain/trial';
import { newGeneratedSource } from '../../domain/sources';
import {
  averageAt,
  decodeStill,
  LOUPE,
  loupeAt,
  PickOverlay,
  REFRESH_MS,
  type Pixels,
} from './PickColor';
import { handlerErrorsOfAsync, newProject, renderScene } from '../test-kit';

const RED_BLUE: Pixels = {
  width: 2,
  height: 1,
  data: [255, 0, 0, 255, 0, 0, 255, 255],
};

const GRID: Pixels = {
  width: 3,
  height: 2,
  data: [0, 1, 2, 3, 4, 5].flatMap((index) => [index * 20, 0, 0, 255]),
};
const grid = (index: number) => [(index * 20) / 255, 0, 0];
const BLUE_AVERAGE = '#660099';
const KEY_EFFECT = '00000000-0000-4000-8000-0000000000d1' as EffectId;
const middleAt = (pixels: Pixels, u: number, v: number) =>
  loupeAt(pixels, u, v)[(LOUPE * LOUPE - 1) / 2];

describe('reading a bigger picture', () => {
  it('finds the row and the column of a point', () => {
    expect(middleAt(GRID, 0.5, 0.75)).toEqual(grid(4));
    expect(middleAt(GRID, 0, 0.75)).toEqual(grid(3));
    expect(middleAt(GRID, 1, 1)).toEqual(grid(5));
  });

  it('centers the loupe on the point, its edges repeated, at the far corner', () => {
    const loupe = loupeAt(GRID, 1, 1);
    expect(loupe[40]).toEqual(grid(5));
    expect(loupe[39]).toEqual(grid(4));
    expect(loupe[31]).toEqual(grid(2));
    expect(loupe[41]).toEqual(grid(5));
    expect(loupe[49]).toEqual(grid(5));
  });

  it('centers the loupe on the point at the near corner too', () => {
    const loupe = loupeAt(GRID, 0, 0);
    expect(loupe[0]).toEqual(grid(0));
    expect(loupe[40]).toEqual(grid(0));
    expect(loupe[41]).toEqual(grid(1));
    expect(loupe[49]).toEqual(grid(3));
    expect(loupe[50]).toEqual(grid(4));
  });
});

describe('reading the picture', () => {
  it('finds the pixel under a point, 0 to 1 across and down', () => {
    expect(middleAt(RED_BLUE, 0.2, 0.5)).toEqual([1, 0, 0]);
    expect(middleAt(RED_BLUE, 0.75, 0)).toEqual([0, 0, 1]);
    expect(middleAt(RED_BLUE, 1, 1)).toEqual([0, 0, 1]);
  });

  it('averages the 5 by 5 pixels around the point, the edges repeated', () => {
    const [red, green, blue] = averageAt(RED_BLUE, 0, 0.5);
    expect(red).toBeCloseTo(0.6, 9);
    expect(green).toBe(0);
    expect(blue).toBeCloseTo(0.4, 9);
    const [corner] = averageAt(GRID, 0, 0);
    expect(corner).toBeCloseTo(36 / 255, 9);
    const one = averageAt(
      { width: 1, height: 1, data: [51, 102, 153, 255] },
      0.5,
      0.5,
    );
    [0.2, 0.4, 0.6].forEach((part, index) => {
      expect(one[index]).toBeCloseTo(part, 9);
    });
  });

  it('gives the loupe 9 by 9 pixels around the point, the edges repeated', () => {
    const loupe = loupeAt(RED_BLUE, 0, 0.5);
    expect(loupe).toHaveLength(81);
    expect(loupe[40]).toEqual([1, 0, 0]);
    expect(loupe[39]).toEqual([1, 0, 0]);
    expect(loupe[41]).toEqual([0, 0, 1]);
  });
});

describe('picking from the preview', () => {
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
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => {
        const bitmap = {
          width: 2,
          height: 1,
          close() {
            bitmap.width = 0;
            bitmap.height = 0;
          },
        };
        return Promise.resolve(bitmap);
      }),
    );
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return {
            drawImage: vi.fn(),
            getImageData: (_x: number, _y: number, width: number) => {
              if (width === 0) throw new Error('The source width is 0.');
              return RED_BLUE;
            },
          };
        }
      },
    );
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function solid(previewActions?: React.ReactNode) {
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
    const view = renderScene({ select: 'source', project, previewActions });
    const inspector = within(
      screen.getByRole('complementary', { name: 'Inspector' }),
    );
    fireEvent.click(inspector.getByRole('button', { name: 'Color' }));
    const eyedropper = () =>
      inspector.getByRole('button', { name: 'Pick from the picture' });
    const overlay = () =>
      screen.queryByRole('group', { name: 'Pick from the picture' });
    const color = () => {
      const source = view.store.getState().project.scenes[0]!.layers[0]!.source;
      return source.definitionId === 'generated.solid-color'
        ? source.parameters.color
        : undefined;
    };
    return { ...view, eyedropper, overlay, color };
  }

  it('the eyedropper holds in and covers the preview; Escape cancels', () => {
    const { eyedropper, overlay, store } = solid();
    expect(eyedropper()).toHaveAttribute('aria-pressed', 'false');
    expect(overlay()).toBeNull();
    fireEvent.click(eyedropper());
    expect(eyedropper()).toHaveAttribute('aria-pressed', 'true');
    expect(overlay()).toBeVisible();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(overlay()).toBeNull();
    expect(eyedropper()).toHaveAttribute('aria-pressed', 'false');
    expect(store.getState().revision).toBe(0);
  });

  it('closing the color panel ends its pick', () => {
    const { eyedropper, overlay } = solid();
    fireEvent.click(eyedropper());
    fireEvent.click(
      within(
        screen.getByRole('complementary', { name: 'Inspector' }),
      ).getByRole('button', { name: 'Color' }),
    );
    expect(overlay()).toBeNull();
  });

  it('hides Show on display while a color is picked, so a press picks', () => {
    const { eyedropper } = solid(
      <button type="button">Show on display</button>,
    );
    const show = () =>
      screen.queryByRole('button', { name: 'Show on display' });
    expect(show()).toBeVisible();
    fireEvent.click(eyedropper());
    expect(show()).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(show()).toBeVisible();
  });

  it('a second press of the eyedropper stops picking', () => {
    const { eyedropper, overlay } = solid();
    fireEvent.click(eyedropper());
    fireEvent.click(eyedropper());
    expect(overlay()).toBeNull();
  });

  it('a click takes the color the preview shows there, as one edit, and ends the pick', async () => {
    const { eyedropper, overlay, color, calls, store } = solid();
    fireEvent.click(eyedropper());
    fireEvent.pointerMove(overlay()!, { clientX: 150, clientY: 50 });
    await waitFor(() => {
      expect(screen.getByText(BLUE_AVERAGE)).toBeVisible();
    });
    await act(async () => {
      fireEvent.click(overlay()!, { clientX: 150, clientY: 50 });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(color()?.map((part) => Math.round(part * 10) / 10)).toEqual([
        0.4, 0, 0.6, 1,
      ]);
    });
    expect(overlay()).toBeNull();
    expect(store.getState().undoStack.map((entry) => entry.label)).toEqual([
      'solid.color',
    ]);
    const key = store.getState().project.scenes[0]!.id;
    expect(new Set(calls.stills)).toEqual(new Set([key]));
  });

  it('paused, reads the held picture the preview shows', async () => {
    const { eyedropper, overlay, calls, store, session } = solid();
    const sceneId = store.getState().project.scenes[0]!.id;
    act(() => {
      session.inspect({ sceneId, beat: 0 });
    });
    fireEvent.click(eyedropper());
    fireEvent.pointerMove(overlay()!, { clientX: 150, clientY: 50 });
    await waitFor(() => {
      expect(calls.stills).toContain(`${sceneId}#preview`);
    });
    expect(calls.stills).not.toContain(sceneId);
  });

  it('picks an effect’s color from the picture before the effect, and drops that trial when done', async () => {
    const base = newProject();
    const layer = base.scenes[0]!.layers[0]!;
    const keyed = trialProject(
      base,
      addEffect(layer.id, 'mask.chroma-key', KEY_EFFECT),
    );
    const view = renderScene({ project: keyed });
    const sceneId = keyed.scenes[0]!.id;
    fireEvent.click(
      within(
        screen.getByRole('list', { name: 'Effects of Layer 1' }),
      ).getByRole('button', { name: 'Chroma key' }),
    );
    const inspector = within(
      screen.getByRole('complementary', { name: 'Inspector' }),
    );
    fireEvent.click(inspector.getByRole('button', { name: 'Key color' }));
    fireEvent.click(
      inspector.getByRole('button', { name: 'Pick from the picture' }),
    );
    const trial = () => view.session.getState().trial;
    expect(trial()?.modal).toBe(false);
    const tried = trialProject(keyed, trial()!.edit!);
    expect(tried.scenes[0]!.layers[0]!.effects[0]!.bypassed).toBe(true);
    await waitFor(() => {
      expect(view.calls.stills).toContain(trialKey(sceneId));
    });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(trial()).toBeUndefined();
  });

  it('picks a source’s color from the finished picture, with no trial', () => {
    const { eyedropper, session } = solid();
    fireEvent.click(eyedropper());
    expect(session.getState().trial).toBeUndefined();
  });

  it('a click beside the picture takes nothing and keeps picking', () => {
    const { eyedropper, overlay, store } = solid();
    fireEvent.click(eyedropper());
    fireEvent.click(overlay()!, { clientX: 250, clientY: 50 });
    expect(overlay()).toBeVisible();
    expect(store.getState().revision).toBe(0);
  });
});

describe('reading a still', () => {
  it('gives nothing when the browser has no 2D canvas to read it with', async () => {
    vi.stubGlobal('createImageBitmap', () =>
      Promise.resolve({ width: 2, height: 1, close: vi.fn() }),
    );
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return null;
        }
      },
    );
    expect(await decodeStill(new Blob())).toBeUndefined();
  });

  it('draws the whole still from its corner, and reads it all', async () => {
    const bitmap = { width: 4, height: 3, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', () => Promise.resolve(bitmap));
    const drawImage = vi.fn();
    const getImageData = vi.fn(() => RED_BLUE);
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return { drawImage, getImageData };
        }
      },
    );
    expect(await decodeStill(new Blob())).toBe(RED_BLUE);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
    expect(getImageData).toHaveBeenCalledWith(0, 0, 4, 3);
  });
});

describe('the overlay over a preview', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const previewSize = (width: number) =>
    vi
      .spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ left: 0, top: 0, width, height: 100 } as DOMRect);

  function overlayOn({
    still = vi.fn(() => Promise.resolve<Blob | undefined>(new Blob())),
    canvas = true,
    pixels = RED_BLUE,
  } = {}) {
    const take = vi.fn();
    const onDone = vi.fn();
    render(
      <div>
        {canvas && <canvas width={2} />}
        <PickOverlay
          client={{ still }}
          renderKey="scene"
          picking={{ token: 'panel', owner: 'panel', take }}
          onDone={onDone}
          read={() => Promise.resolve(pixels)}
        />
      </div>,
    );
    const overlay = screen.getByRole('group', {
      name: 'Pick from the picture',
    });
    return { take, onDone, still, overlay };
  }
  const blue = { clientX: 150, clientY: 50 };

  it('shows the loupe under the pointer, and hides it when the pointer leaves', async () => {
    previewSize(200);
    const { overlay, still } = overlayOn();
    expect(still).toHaveBeenCalledWith('scene', 2, { exact: true });
    fireEvent.pointerMove(overlay, blue);
    await waitFor(() => {
      expect(screen.getByText(BLUE_AVERAGE)).toBeVisible();
    });
    fireEvent.pointerLeave(overlay);
    expect(screen.queryByText(BLUE_AVERAGE)).toBeNull();
  });

  it('shows no loupe while the preview has no size, or is not there', async () => {
    previewSize(0);
    const sized = overlayOn();
    fireEvent.pointerMove(sized.overlay, blue);
    await act(() => Promise.resolve());
    expect(document.querySelector('.pick-loupe')).toBeNull();
    cleanup();
    const none = overlayOn({ canvas: false });
    expect(none.still).toHaveBeenCalledWith('scene', 1, { exact: true });
    expect(
      await handlerErrorsOfAsync(async () => {
        fireEvent.pointerMove(none.overlay, blue);
        fireEvent.click(none.overlay, blue);
        await act(() => Promise.resolve());
      }),
    ).toEqual([]);
    expect(document.querySelector('.pick-loupe')).toBeNull();
  });

  const placed = () => {
    vi.spyOn(
      HTMLCanvasElement.prototype,
      'getBoundingClientRect',
    ).mockReturnValue({
      left: 10,
      top: 20,
      width: 300,
      height: 200,
    } as DOMRect);
    vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
      { left: 4, top: 6, width: 320, height: 230 } as DOMRect,
    );
  };
  const loupe = () => document.querySelector<HTMLElement>('.pick-loupe');

  it('reads the point from where the preview is drawn, and puts the loupe at the pointer', async () => {
    placed();
    const { overlay } = overlayOn({ pixels: GRID });
    fireEvent.pointerMove(overlay, { clientX: 160, clientY: 170 });
    await waitFor(() => {
      expect(screen.getByText('#380000')).toBeVisible();
    });
    expect(loupe()).toHaveStyle({ left: '156px', top: '164px' });
  });

  it('shows the loupe on the picture’s edges, and none past them', async () => {
    placed();
    const { overlay } = overlayOn({ pixels: GRID });
    const at = async (clientX: number, clientY: number) => {
      fireEvent.pointerMove(overlay, { clientX, clientY });
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      return loupe() !== null;
    };
    expect(await at(10, 20)).toBe(true);
    expect(await at(310, 220)).toBe(true);
    expect(await at(311, 120)).toBe(false);
    expect(await at(160, 19)).toBe(false);
  });

  it('shows each of the loupe’s colors as it is', async () => {
    previewSize(200);
    const { overlay } = overlayOn({
      pixels: { width: 1, height: 1, data: [51, 102, 153, 255] },
    });
    fireEvent.pointerMove(overlay, blue);
    await waitFor(() => {
      expect(screen.getByText('#336699')).toBeVisible();
    });
    expect(document.querySelector('.pick-swatch')).toHaveStyle({
      background: 'rgb(51 102 153)',
    });
  });

  it('frames the 5 by 5 pixels a click averages, in the loupe’s middle', async () => {
    previewSize(200);
    const { overlay } = overlayOn();
    fireEvent.pointerMove(overlay, blue);
    await waitFor(() => {
      expect(screen.getByText(BLUE_AVERAGE)).toBeVisible();
    });
    const cells = [...document.querySelectorAll('.pick-pixels > span')];
    expect(cells).toHaveLength(LOUPE * LOUPE + 1);
    expect(document.querySelectorAll('.pick-middle')).toHaveLength(0);
    expect(cells.at(-1)).toHaveClass('pick-sample');
  });

  it('takes a still when it opens, then one per refresh, however often it redraws', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    previewSize(200);
    const { overlay, still } = overlayOn();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.pointerMove(overlay, blue);
    fireEvent.pointerMove(overlay, { clientX: 20, clientY: 50 });
    expect(screen.getByText('#990066')).toBeVisible();
    expect(still).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(REFRESH_MS);
    });
    expect(still).toHaveBeenCalledTimes(2);
  });

  it('keeps the loupe when a later still can’t be made', async () => {
    previewSize(200);
    const still = vi
      .fn<() => Promise<Blob | undefined>>()
      .mockResolvedValueOnce(new Blob())
      .mockResolvedValue(undefined);
    const { overlay } = overlayOn({ still });
    fireEvent.pointerMove(overlay, blue);
    await waitFor(() => {
      expect(screen.getByText(BLUE_AVERAGE)).toBeVisible();
    });
    await act(
      () => new Promise((resolve) => setTimeout(resolve, REFRESH_MS + 50)),
    );
    expect(still.mock.calls.length).toBeGreaterThan(1);
    expect(screen.getByText(BLUE_AVERAGE)).toBeVisible();
  });

  it('takes Escape before anything else in the window hears it', () => {
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    const { onDone } = overlayOn();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
    window.removeEventListener('keydown', heard);
  });

  it('stops listening for Escape once gone', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    overlayOn();
    cleanup();
    expect(removed).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  });

  it('ends on Escape only', () => {
    const { onDone } = overlayOn();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('takes the loupe’s color when a fresh still can’t be made', async () => {
    previewSize(200);
    const still = vi
      .fn<() => Promise<Blob | undefined>>()
      .mockResolvedValueOnce(new Blob())
      .mockResolvedValue(undefined);
    const { overlay, take, onDone } = overlayOn({ still });
    fireEvent.pointerMove(overlay, blue);
    await waitFor(() => {
      expect(screen.getByText(BLUE_AVERAGE)).toBeVisible();
    });
    fireEvent.click(overlay, blue);
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1);
    });
    const [[taken]] = take.mock.calls as [[number[]]];
    expect(taken.map((part) => Math.round(part * 10) / 10)).toEqual([
      0.4, 0, 0.6,
    ]);
  });

  it('takes nothing, and still ends the pick, when no still was ever made', async () => {
    previewSize(200);
    const { overlay, take, onDone } = overlayOn({
      still: vi.fn(() => Promise.resolve<Blob | undefined>(undefined)),
    });
    fireEvent.click(overlay, blue);
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1);
    });
    expect(take).not.toHaveBeenCalled();
  });
});
