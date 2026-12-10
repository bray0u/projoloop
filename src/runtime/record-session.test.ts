import { describe, expect, it, vi } from 'vitest';
import type { RecordFormat } from '../domain/recording';
import type { RecordNews } from './render-protocol';
import {
  createRecordSession,
  type RecordEncoder,
  type RecordParts,
} from './record-session';
import type { RecordFrames } from './scene-renderer';

function kit({
  size = { width: 1281, height: 720 },
  supported = true,
}: {
  size?: { width: number; height: number } | null;
  supported?: boolean;
} = {}) {
  const news: RecordNews[] = [];
  let installed: RecordFrames | undefined;
  const encoded: { timestamp: number; keyFrame: boolean }[] = [];
  const closed: number[] = [];
  const opened: RecordFormat[] = [];
  let write: (position: number, data: Uint8Array) => void = () => undefined;
  let failed: () => void = () => undefined;
  let finishing: (() => void) | undefined;
  const close = vi.fn();
  const encoder: RecordEncoder & { queued: number } = {
    queued: 0,
    encode: (frame, keyFrame) => {
      encoded.push({ timestamp: frame.timestamp, keyFrame });
    },
    finish: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishing = resolve;
        }),
    ),
    close,
  };
  const parts: RecordParts = {
    supported: () => Promise.resolve(supported),
    open: (format, writeTo, failedTo) => {
      opened.push(format);
      write = writeTo;
      failed = failedTo;
      return Promise.resolve(encoder);
    },
    canvas: (width, height) => ({ width, height }) as OffscreenCanvas,
    frame: (_canvas, timestamp) =>
      ({
        timestamp,
        close: () => closed.push(timestamp),
      }) as unknown as VideoFrame,
  };
  let now = 1000;
  const session = createRecordSession({
    renderer: {
      outputSize: (id) => (id === 'out' && size ? size : undefined),
      record: (frames) => {
        installed = frames;
      },
    },
    parts,
    tell: (message) => news.push(message),
    now: () => now,
  });
  const frames = () => {
    if (!installed) throw new Error('No frames installed.');
    return installed;
  };
  const shoot = (at: number) => {
    const due = frames().due(at);
    if (due) frames().taken(at);
    return due;
  };
  return {
    session,
    news,
    encoder,
    close,
    encoded,
    closed,
    opened,
    frames,
    installed: () => installed,
    shoot,
    write: (position: number, data: Uint8Array) => {
      write(position, data);
    },
    fail: () => {
      failed();
    },
    finished: () => finishing?.(),
    setNow: (at: number) => {
      now = at;
    },
  };
}

describe('starting a recording', () => {
  it('refuses an output that is not projecting', async () => {
    const run = kit({ size: null });
    await run.session.start('out');
    expect(run.news).toEqual([{ type: 'record-refused', reason: 'no-output' }]);
    expect(run.opened).toEqual([]);
  });

  it('refuses a size H.264 cannot hold', async () => {
    const run = kit({ size: { width: 8000, height: 4000 } });
    await run.session.start('out');
    expect(run.news).toEqual([{ type: 'record-refused', reason: 'size' }]);
  });

  it('refuses when no encoder takes the size', async () => {
    const run = kit({ supported: false });
    await run.session.start('out');
    expect(run.news).toEqual([
      { type: 'record-refused', reason: 'no-encoder' },
    ]);
    expect(run.installed()).toBeUndefined();
  });

  it('opens the encoder at the output’s even size and draws into a canvas of it', async () => {
    const run = kit();
    await run.session.start('out');
    expect(run.opened).toEqual([
      expect.objectContaining({ width: 1280, height: 720 }),
    ]);
    expect(run.frames().destinationId).toBe('out');
    expect(run.frames().canvas).toEqual({ width: 1280, height: 720 });
    expect(run.news).toEqual([{ type: 'record-started' }]);
  });

  it('refuses a second recording while one runs', async () => {
    const run = kit();
    await run.session.start('out');
    await run.session.start('out');
    expect(run.news.at(-1)).toEqual({ type: 'record-refused', reason: 'busy' });
    expect(run.opened).toHaveLength(1);
  });
});

describe('taking frames', () => {
  it('starts the file at 0 and takes 30 frames a second from each frame’s time', async () => {
    const run = kit();
    await run.session.start('out');
    expect(run.shoot(5000)).toBe(true);
    expect(run.shoot(5020)).toBe(false);
    expect(run.shoot(5034)).toBe(true);
    expect(run.shoot(5101.5)).toBe(true);
    expect(run.encoded.map((frame) => frame.timestamp)).toEqual([
      0, 34_000, 101_500,
    ]);
    expect(run.closed).toEqual([0, 34_000, 101_500]);
  });

  it('counts frame slots from the first frame, whatever the clock says then', async () => {
    const run = kit();
    await run.session.start('out');
    expect(run.shoot(5010)).toBe(true);
    expect(run.shoot(5025)).toBe(false);
    expect(run.shoot(5044)).toBe(true);
  });

  it('leaves a frame out while the encoder is behind, and never repeats it', async () => {
    const run = kit();
    await run.session.start('out');
    run.shoot(0);
    run.encoder.queued = 3;
    expect(run.shoot(40)).toBe(false);
    run.encoder.queued = 2;
    expect(run.shoot(50)).toBe(false);
    expect(run.shoot(70)).toBe(true);
    expect(run.encoded.map((frame) => frame.timestamp)).toEqual([0, 70_000]);
  });

  it('makes every 30th frame a key frame', async () => {
    const run = kit();
    await run.session.start('out');
    for (let frame = 0; frame < 61; frame++) run.shoot(frame * 34);
    const keys = run.encoded.flatMap((frame, index) =>
      frame.keyFrame ? [index] : [],
    );
    expect(keys).toEqual([0, 30, 60]);
  });

  it('passes the file’s bytes on as they come', async () => {
    const run = kit();
    await run.session.start('out');
    const data = new Uint8Array([1, 2, 3]);
    run.write(40, data);
    expect(run.news.at(-1)).toEqual({
      type: 'record-data',
      position: 40,
      data,
    });
  });
});

describe('stopping', () => {
  it('stops drawing, finishes the file, then says how long it is', async () => {
    const run = kit();
    await run.session.start('out');
    run.shoot(1000);
    run.setNow(13_500);
    const stopped = run.session.stop();
    await Promise.resolve();
    expect(run.installed()).toBeUndefined();
    expect(run.news.at(-1)).toEqual({ type: 'record-started' });
    run.finished();
    await stopped;
    expect(run.news.at(-1)).toEqual({
      type: 'record-ended',
      ms: 12_500,
      failed: false,
    });
  });

  it('ends at 0 ms when no frame was taken', async () => {
    const run = kit();
    await run.session.start('out');
    const stopped = run.session.stop();
    await Promise.resolve();
    run.finished();
    await stopped;
    expect(run.news.at(-1)).toMatchObject({ type: 'record-ended', ms: 0 });
  });

  it('waits for a start under way before stopping', async () => {
    const run = kit();
    const started = run.session.start('out');
    const stopped = run.session.stop();
    await started;
    await Promise.resolve();
    await Promise.resolve();
    run.finished();
    await stopped;
    expect(run.news.map((message) => message.type)).toEqual([
      'record-started',
      'record-ended',
    ]);
  });

  it('does nothing when nothing records', async () => {
    const run = kit();
    await run.session.stop();
    expect(run.news).toEqual([]);
  });

  it('ends a failed recording at once, keeping what was written', async () => {
    const run = kit();
    await run.session.start('out');
    run.shoot(1000);
    run.setNow(3000);
    run.fail();
    expect(run.installed()).toBeUndefined();
    expect(run.close).toHaveBeenCalled();
    expect(run.news.at(-1)).toEqual({
      type: 'record-ended',
      ms: 2000,
      failed: true,
    });
    await run.session.stop();
    expect(run.news.filter((m) => m.type === 'record-ended')).toHaveLength(1);
    await run.session.start('out');
    expect(run.news.at(-1)).toEqual({ type: 'record-started' });
  });

  it('ends failed when the encoder refuses a frame', async () => {
    const run = kit();
    await run.session.start('out');
    run.encoder.encode = () => {
      throw new Error('closed');
    };
    run.shoot(0);
    expect(run.closed).toEqual([0]);
    expect(run.news.at(-1)).toMatchObject({
      type: 'record-ended',
      failed: true,
    });
  });

  it('ends failed when finishing the file fails', async () => {
    const run = kit();
    await run.session.start('out');
    run.encoder.finish = () => Promise.reject(new Error('disk'));
    await run.session.stop();
    expect(run.news.at(-1)).toMatchObject({
      type: 'record-ended',
      failed: true,
    });
  });
});
