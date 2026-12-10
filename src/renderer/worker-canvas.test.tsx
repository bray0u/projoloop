import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasTarget } from '../runtime/render-protocol';
import type { RenderClient } from './render-client';
import { useWorkerCanvas } from './worker-canvas';

function observing(width: number, height: number) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(
        private readonly report: (entries: ResizeObserverEntry[]) => void,
      ) {}
      observe() {
        this.report([
          { contentRect: { width, height } as DOMRectReadOnly },
        ] as ResizeObserverEntry[]);
      }
      disconnect() {
        return undefined;
      }
    },
  );
}

function Shown({
  client,
  target,
}: {
  client: Pick<RenderClient, 'attach'>;
  target?: CanvasTarget;
}) {
  return <canvas ref={useWorkerCanvas(client, target)} />;
}

function sizesSent(width: number, height: number, ratio: number) {
  observing(width, height);
  vi.stubGlobal('devicePixelRatio', ratio);
  const resize = vi.fn();
  const client = {
    attach: () => ({ resize, release: () => undefined }),
  } as unknown as Pick<RenderClient, 'attach'>;
  render(<Shown client={client} />);
  return resize.mock.calls;
}

describe('the canvas handed to the render worker', () => {
  it('is sized in device pixels', () => {
    expect(sizesSent(200, 100, 1.5)).toEqual([[300, 150]]);
  });

  it('is never sized 0: a hidden canvas gets 1 by 1', () => {
    expect(sizesSent(0, 0, 2)).toEqual([[1, 1]]);
  });

  it('is handed over once for one target, and again for a new target object', () => {
    observing(200, 100);
    const release = vi.fn();
    const attach = vi.fn(() => ({ resize: () => undefined, release }));
    const client = { attach } as unknown as Pick<RenderClient, 'attach'>;
    const target: CanvasTarget = { kind: 'preview' };
    const view = render(<Shown client={client} target={target} />);
    view.rerender(<Shown client={client} target={target} />);
    expect(attach).toHaveBeenCalledOnce();
    expect(release).not.toHaveBeenCalled();
    view.rerender(<Shown client={client} target={{ kind: 'preview' }} />);
    expect(attach).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledOnce();
  });
});
