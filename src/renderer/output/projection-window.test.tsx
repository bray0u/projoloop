import { describe, expect, it, vi } from 'vitest';
import type { CanvasTarget } from '../../runtime/render-protocol';
import type { FrameSource } from '../display-frames';
import { projectionWindows } from './projection-window';

function fakeChild() {
  const page = document.implementation.createHTMLDocument('');
  const listeners = new Map<string, (event: Event) => void>();
  const leaves = () => {
    const event = new Event('beforeunload', { cancelable: true });
    listeners.get('beforeunload')?.(event);
    return !event.defaultPrevented;
  };
  const frames: (() => void)[] = [];
  const cancelled: number[] = [];
  let observed: ((entries: { contentRect: DOMRectReadOnly }[]) => void)[] = [];
  let disconnected = 0;
  const child = {
    document: page,
    devicePixelRatio: 1.5,
    closed: false,
    requestAnimationFrame(run: () => void) {
      frames.push(run);
      return frames.length;
    },
    cancelAnimationFrame(id: number) {
      cancelled.push(id);
    },
    addEventListener(type: string, listener: (event: Event) => void) {
      listeners.set(type, listener);
    },
    close() {
      if (!leaves()) return;
      child.closed = true;
      listeners.get('pagehide')?.(new Event('pagehide'));
    },
    ResizeObserver: class {
      constructor(
        report: (entries: { contentRect: DOMRectReadOnly }[]) => void,
      ) {
        observed = [...observed, report];
      }
      observe() {
        return undefined;
      }
      disconnect() {
        disconnected++;
      }
    },
  };
  return {
    child,
    page,
    frames,
    cancelled,
    resize(width: number, height: number) {
      for (const report of observed) {
        report([{ contentRect: { width, height } as DOMRectReadOnly }]);
      }
    },
    disconnected: () => disconnected,
  };
}

function setup(
  child: ReturnType<typeof fakeChild>['child'] | null,
  refuses?: () => boolean,
) {
  const opened: [string, string][] = [];
  const relayed: string[] = [];
  const host = {
    open(url?: string | URL, name?: string) {
      opened.push([String(url), name ?? '']);
      return child as unknown as Window;
    },
    dispatchEvent(event: Event) {
      const key = event as KeyboardEvent;
      relayed.push(`${key.type} ${key.key} ${key.code}`);
      return true;
    },
  };
  const calls = {
    attached: [] as [HTMLCanvasElement, CanvasTarget | undefined][],
    sizes: [] as [number, number][],
    released: 0,
  };
  const client = {
    attach(canvas: HTMLCanvasElement, target?: CanvasTarget) {
      calls.attached.push([canvas, target]);
      return {
        resize(width: number, height: number) {
          calls.sizes.push([width, height]);
        },
        release() {
          calls.released++;
        },
      };
    },
  };
  const show = {
    followed: [] as FrameSource[],
    released: 0,
  };
  const clock = {
    follow(output: FrameSource) {
      show.followed.push(output);
      return () => {
        show.released++;
      };
    },
  };
  let closedByItself = 0;
  const open = projectionWindows(host, client, refuses, clock);
  const window = open({
    displayId: '202',
    destinationId: 'output-1',
    onClosed() {
      closedByItself++;
    },
  });
  return {
    window,
    opened,
    calls,
    relayed,
    show,
    closedByItself: () => closedByItself,
  };
}

const press = (page: Document, type: string, init: KeyboardEventInit) =>
  page.dispatchEvent(new KeyboardEvent(type, init));

describe('projectionWindows', () => {
  it('opens a blank window named for its display, holding one output canvas', () => {
    const fake = fakeChild();
    const { opened, calls } = setup(fake.child);
    expect(opened).toEqual([['about:blank', 'projoloop-output:202']]);
    expect(fake.page.title).toBe('Projoloop output');
    const canvas = fake.page.body.querySelector('canvas');
    expect(canvas?.getAttribute('aria-label')).toBe('Projection output');
    expect(canvas?.style.width).toBe('100%');
    expect(fake.page.body.style.background).toBe('#000');
    expect(calls.attached).toEqual([
      [canvas, { kind: 'output', destinationId: 'output-1' }],
    ]);
  });

  it('draws at the window size in device pixels', () => {
    const fake = fakeChild();
    const { calls } = setup(fake.child);
    fake.resize(1280, 720);
    fake.resize(0, 0);
    expect(calls.sizes).toEqual([
      [1920, 1080],
      [1, 1],
    ]);
  });

  it('keeps a frame loop of its own running while open', () => {
    const fake = fakeChild();
    const { window } = setup(fake.child);
    fake.frames.shift()?.();
    fake.frames.shift()?.();
    expect(fake.frames).toHaveLength(1);
    window?.close();
    fake.frames.shift()?.();
    expect(fake.frames).toHaveLength(0);
  });

  it('gives its frames to the show clock while open', () => {
    const fake = fakeChild();
    const { window, show } = setup(fake.child);
    expect(show.followed).toHaveLength(1);
    const [source] = show.followed;
    const run = vi.fn();
    const id = source?.request(run);
    fake.frames.at(-1)?.();
    expect(run).toHaveBeenCalledOnce();
    if (id !== undefined) source?.cancel(id);
    expect(fake.cancelled).toEqual([id]);
    expect(show.released).toBe(0);
    window?.close();
    window?.close();
    expect(show.released).toBe(1);
  });

  it('closes on Escape and says it went away, releasing its canvas once', () => {
    const fake = fakeChild();
    const { calls, closedByItself } = setup(fake.child);
    fake.page.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(fake.child.closed).toBe(false);
    fake.page.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(fake.child.closed).toBe(true);
    expect(closedByItself()).toBe(1);
    expect(calls.released).toBe(1);
    expect(fake.disconnected()).toBe(1);
  });

  it('passes the show keys to the editor, down and up', () => {
    const fake = fakeChild();
    const { relayed } = setup(fake.child);
    press(fake.page, 'keydown', { key: 't', code: 'KeyT' });
    press(fake.page, 'keyup', { key: 't', code: 'KeyT' });
    press(fake.page, 'keydown', { key: 'B', code: 'KeyB', shiftKey: true });
    expect(relayed).toEqual([
      'keydown t KeyT',
      'keyup t KeyT',
      'keydown B KeyB',
    ]);
  });

  it('keeps Escape and the editing keys to itself', () => {
    const fake = fakeChild();
    const { relayed } = setup(fake.child);
    press(fake.page, 'keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    press(fake.page, 'keydown', { key: 'z', code: 'KeyZ', metaKey: true });
    press(fake.page, 'keydown', { key: 'Delete', code: 'Delete' });
    press(fake.page, 'keydown', { key: 'Backspace', code: 'Backspace' });
    press(fake.page, 'keydown', { key: 'Escape', code: 'Escape' });
    expect(relayed).toEqual([]);
  });

  it('releases the canvas before closing when the runtime closes it', () => {
    const fake = fakeChild();
    const { window, calls } = setup(fake.child);
    window?.close();
    expect(fake.child.closed).toBe(true);
    expect(calls.released).toBe(1);
  });

  it('refuses a close from Windows and Escape while closing is refused', () => {
    const fake = fakeChild();
    let refused = true;
    const { closedByItself } = setup(fake.child, () => refused);
    fake.child.close();
    fake.page.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(fake.child.closed).toBe(false);
    expect(closedByItself()).toBe(0);
    refused = false;
    fake.child.close();
    expect(fake.child.closed).toBe(true);
    expect(closedByItself()).toBe(1);
  });

  it('still closes when the app closes it, while closing is refused', () => {
    const fake = fakeChild();
    const { window, calls } = setup(fake.child, () => true);
    window?.close();
    expect(fake.child.closed).toBe(true);
    expect(calls.released).toBe(1);
  });

  it('has no window when the editor may not open one', () => {
    expect(setup(null).window).toBeUndefined();
  });
});
