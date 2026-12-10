import { OUTPUT_FRAME_PREFIX } from '../../domain/bridge';
import { showClock, type ShowClock } from '../display-frames';
import type { RenderClient } from '../render-client';
import type { OpenWindow } from './projection-runtime';
import { pressed, sameKeyAs, withCtrl } from '../ui/binds';

const relaysKey = (event: KeyboardEvent) =>
  !withCtrl(event) && !sameKeyAs(event, ['output.close', 'layers.delete']);

function guardClose(child: Window, refusesClose: () => boolean): () => void {
  let closing = false;
  child.document.addEventListener('keydown', (event) => {
    if (pressed(event, 'output.close') && !refusesClose()) child.close();
  });
  child.addEventListener('beforeunload', (event) => {
    if (!closing && refusesClose()) event.preventDefault();
  });
  return () => {
    closing = true;
    child.close();
  };
}

export function projectionWindows(
  host: Pick<Window, 'open' | 'dispatchEvent'>,
  client: Pick<RenderClient, 'attach'>,
  refusesClose: () => boolean = () => false,
  clock: Pick<ShowClock, 'follow'> = showClock,
): OpenWindow {
  return ({ displayId, destinationId, onClosed }) => {
    const child = host.open(
      'about:blank',
      `${OUTPUT_FRAME_PREFIX}${displayId}`,
    );
    if (!child) return undefined;
    const page = child.document;
    page.title = 'Projoloop output';
    for (const element of [page.documentElement, page.body]) {
      Object.assign(element.style, {
        margin: '0',
        height: '100%',
        background: '#000',
        overflow: 'hidden',
        cursor: 'none',
        userSelect: 'none',
      });
    }
    const canvas = page.createElement('canvas');
    Object.assign(canvas.style, {
      display: 'block',
      width: '100%',
      height: '100%',
    });
    canvas.setAttribute('aria-label', 'Projection output');
    page.body.append(canvas);
    const handle = client.attach(canvas, { kind: 'output', destinationId });

    const { ResizeObserver: ChildObserver } =
      child as unknown as typeof globalThis;
    const observer = new ChildObserver(([entry]) => {
      if (!entry) return;
      const scale = child.devicePixelRatio;
      handle.resize(
        Math.max(1, Math.round(entry.contentRect.width * scale)),
        Math.max(1, Math.round(entry.contentRect.height * scale)),
      );
    });
    observer.observe(canvas);

    let open = true;
    const keepAlive = () => {
      if (open) child.requestAnimationFrame(keepAlive);
    };
    child.requestAnimationFrame(keepAlive);
    const unfollow = clock.follow({
      request: (run) => child.requestAnimationFrame(run),
      cancel: (id) => {
        child.cancelAnimationFrame(id);
      },
    });

    const finish = () => {
      if (!open) return;
      open = false;
      unfollow();
      observer.disconnect();
      handle.release();
    };
    const closeNow = guardClose(child, refusesClose);
    const relay = (event: KeyboardEvent) => {
      if (!relaysKey(event)) return;
      host.dispatchEvent(new KeyboardEvent(event.type, event));
    };
    page.addEventListener('keydown', relay);
    page.addEventListener('keyup', relay);
    child.addEventListener('pagehide', () => {
      finish();
      onClosed();
    });
    return {
      close() {
        finish();
        closeNow();
      },
    };
  };
}
