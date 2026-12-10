import {
  frameSlot,
  RECORD_FPS,
  recordFormat,
  type RecordFormat,
} from '../domain/recording';
import type { RecordNews, RecordRefusal } from './render-protocol';
import type { RecordFrames, SceneRenderer } from './scene-renderer';

export const MOST_FRAMES_QUEUED = 2;

export interface RecordEncoder {
  encode(frame: VideoFrame, keyFrame: boolean): void;
  readonly queued: number;
  finish(): Promise<void>;
  close(): void;
}

export interface RecordParts {
  supported(format: RecordFormat): Promise<boolean>;
  open(
    format: RecordFormat,
    write: (position: number, data: Uint8Array) => void,
    failed: () => void,
  ): Promise<RecordEncoder>;
  canvas(width: number, height: number): OffscreenCanvas;
  frame(canvas: OffscreenCanvas, timestampUs: number): VideoFrame;
}

interface Running {
  encoder: RecordEncoder;
  startedAt: number | undefined;
  lastSlot: number;
  taken: number;
}

type Renderer = Pick<SceneRenderer, 'outputSize' | 'record'>;

function framesOf(
  run: Running,
  destinationId: string,
  canvas: OffscreenCanvas,
  frameOf: RecordParts['frame'],
  fail: () => void,
): RecordFrames {
  return {
    destinationId,
    canvas,
    due(at) {
      run.startedAt ??= at;
      const slot = frameSlot(at - run.startedAt);
      if (slot <= run.lastSlot) return false;
      run.lastSlot = slot;
      return run.encoder.queued <= MOST_FRAMES_QUEUED;
    },
    taken(at) {
      const frame = frameOf(
        canvas,
        Math.round((at - (run.startedAt ?? at)) * 1000),
      );
      try {
        run.encoder.encode(frame, run.taken % RECORD_FPS === 0);
        run.taken += 1;
      } catch {
        fail();
      } finally {
        frame.close();
      }
    },
  };
}

async function formatFor(
  renderer: Renderer,
  parts: RecordParts,
  destinationId: string,
): Promise<RecordFormat | RecordRefusal> {
  const size = renderer.outputSize(destinationId);
  if (!size) return 'no-output';
  const format = recordFormat(size.width, size.height);
  if (!format) return 'size';
  return (await parts.supported(format)) ? format : 'no-encoder';
}

export function createRecordSession({
  renderer,
  parts,
  tell,
  now,
}: {
  renderer: Renderer;
  parts: RecordParts;
  tell: (news: RecordNews) => void;
  now: () => number;
}) {
  let running: Running | undefined;
  let turn = Promise.resolve();
  const inTurn = (task: () => Promise<void>) => {
    turn = turn.then(task);
    return turn;
  };

  const lengthOf = (run: Running) =>
    run.startedAt === undefined ? 0 : now() - run.startedAt;

  function end(run: Running, failed: boolean) {
    tell({ type: 'record-ended', ms: lengthOf(run), failed });
  }

  function fail(run: Running) {
    if (running !== run) return;
    running = undefined;
    renderer.record(undefined);
    run.encoder.close();
    end(run, true);
  }

  async function begin(destinationId: string): Promise<void> {
    if (running) {
      tell({ type: 'record-refused', reason: 'busy' });
      return;
    }
    const format = await formatFor(renderer, parts, destinationId);
    if (typeof format === 'string') {
      tell({ type: 'record-refused', reason: format });
      return;
    }
    const opened: { run?: Running } = {};
    const encoder = await parts.open(
      format,
      (position, data) => {
        tell({ type: 'record-data', position, data });
      },
      () => {
        if (opened.run) fail(opened.run);
      },
    );
    const run: Running = {
      encoder,
      startedAt: undefined,
      lastSlot: -1,
      taken: 0,
    };
    opened.run = run;
    running = run;
    renderer.record(
      framesOf(
        run,
        destinationId,
        parts.canvas(format.width, format.height),
        (canvas, timestampUs) => parts.frame(canvas, timestampUs),
        () => {
          fail(run);
        },
      ),
    );
    tell({ type: 'record-started' });
  }

  async function finish(): Promise<void> {
    const run = running;
    if (!run) return;
    running = undefined;
    renderer.record(undefined);
    const failed = await run.encoder.finish().then(
      () => false,
      () => true,
    );
    end(run, failed);
  }

  return {
    start: (destinationId: string) => inTurn(() => begin(destinationId)),
    stop: () => inTurn(finish),
  };
}
