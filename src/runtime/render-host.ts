import {
  RENDER_QUALITY_DEFAULT,
  type RenderQuality,
} from '../domain/render-quality';
import type { RenderSnapshot } from '../domain/render-snapshot';
import type { SourceId } from '../domain/project';
import {
  applyOffsets,
  NO_LIVE,
  rescopedId,
  scopedSnapshot,
  type Live,
  type Offsets,
} from './apply-offsets';
import { nextFreeze, type Frozen } from './freeze';
import { compileRenderPlan } from './render-plan';
import type {
  FromRenderWorker,
  TimelineFrame,
  ToRenderWorker,
} from './render-protocol';
import type { SceneRenderer } from './scene-renderer';
import { createRecordSession, type RecordParts } from './record-session';

interface Driven {
  snapshots: RenderSnapshot[];
  preview: string | undefined;
  held: string | undefined;
  offsets: Offsets;
  live: Live;
  timeline: TimelineFrame;
  quality: RenderQuality;
  frozen: Frozen<{ offsets: Offsets; live: Live }> | undefined;
}

type Message<Type extends ToRenderWorker['type']> = Extract<
  ToRenderWorker,
  { type: Type }
>;

type DriverType = 'scenes' | 'offsets' | 'live' | 'timeline' | 'quality';

type RecordType = 'record' | 'record-stop';

const DRIVERS: {
  [Type in DriverType]: (message: Message<Type>) => Partial<Driven>;
} = {
  scenes: ({ snapshots, preview, held }) => ({ snapshots, preview, held }),
  offsets: ({ offsets }) => ({ offsets }),
  live: ({ live }) => ({ live }),
  timeline: ({ values }) => ({ timeline: values }),
  quality: ({ quality }) => ({ quality }),
};

const FORWARDS: {
  [Type in Exclude<ToRenderWorker['type'], DriverType | RecordType>]: (
    renderer: SceneRenderer,
    message: Message<Type>,
    answer: (message: FromRenderWorker) => void,
  ) => void;
} = {
  canvas(renderer, { id, target, canvas }) {
    renderer.setCanvas(id, target, canvas);
  },
  resize(renderer, { id, width, height }) {
    renderer.resize(id, width, height);
  },
  release(renderer, { id }) {
    renderer.release(id);
  },
  outputs(renderer, { outputs }) {
    renderer.setOutputs(outputs);
  },
  stage(renderer, { surfaces }) {
    renderer.setStage(surfaces);
  },
  frame(renderer, { sourceId, slot, frame }) {
    renderer.setFrame(sourceId, slot, frame);
  },
  clear(renderer, { sourceId, slot }) {
    renderer.clearFrame(sourceId, slot);
  },
  mix(renderer, { sourceId, mix }) {
    renderer.setMix(sourceId, mix);
  },
  'reset-history'(renderer, { reset }) {
    renderer.resetHistory(reset.effects, reset.keys);
  },
  beat(renderer, { beat }) {
    renderer.setBeat(beat);
  },
  'frame-rate'(renderer, { rate }) {
    renderer.setFrameRate(rate);
  },
  table(renderer, { file, table }) {
    renderer.setTable(file, table);
  },
  fades(renderer, { progress }) {
    renderer.setFades(progress);
  },
  'show-mask'(renderer, { owner }) {
    renderer.showMask(owner);
  },
  still(renderer, { request, key, width, exact }, answer) {
    renderer.takeStill(
      key,
      width,
      (picture) => {
        answer({ type: 'still', request, picture });
      },
      exact === true,
    );
  },
  'shader-still'(renderer, { request, sourceId, width }, answer) {
    renderer.takeShaderStill(sourceId as SourceId, width, (picture) => {
      answer({ type: 'still', request, picture });
    });
  },
  'check-shaders'(renderer, { request, fragments }, answer) {
    renderer.checkShaders(fragments, (logs) => {
      answer({ type: 'shaders-checked', request, logs });
    });
  },
  'shaders-allowed'(renderer, { keys }) {
    renderer.allowShaders(keys);
  },
  'shaders-held'(renderer, { held }) {
    renderer.holdShaders(held);
  },
  measure(renderer, { on }, answer) {
    renderer.measure(
      on
        ? (cost) => {
            answer({ type: 'cost', cost });
          }
        : undefined,
    );
  },
};

const drives = (message: ToRenderWorker): message is Message<DriverType> =>
  message.type in DRIVERS;

type RenderOf = Pick<RenderSnapshot, 'key' | 'sceneId'>;

function renamed(
  before: RenderOf | undefined,
  shown: RenderOf | undefined,
): ((id: string) => string) | undefined {
  if (!before || !shown || before.sceneId !== shown.sceneId) return undefined;
  return (id) => rescopedId(id, shown, before);
}

function compile(
  renderer: SceneRenderer,
  driven: Driven,
  before: RenderOf | undefined,
): RenderOf | undefined {
  const { frozen } = driven;
  const shown = driven.snapshots.find(({ key }) => key === driven.preview);
  renderer.setScenes(
    driven.snapshots.map((snapshot) => {
      const { offsets, live } =
        frozen?.key === snapshot.key ? frozen.drivers : driven;
      return {
        key: snapshot.key,
        plan: compileRenderPlan(
          scopedSnapshot(
            applyOffsets(
              snapshot,
              offsets,
              live,
              driven.timeline[snapshot.key],
            ),
          ),
          driven.quality,
        ),
      };
    }),
    driven.preview,
    frozen?.key,
    renamed(before, shown),
  );
  return shown;
}

export function inArrivalOrder<Message>(
  host: Promise<((message: Message) => void) | undefined>,
  unrendered: (message: Message) => void,
): (message: Message) => void {
  return (message) => {
    void host.then((handle) => {
      if (handle) handle(message);
      else unrendered(message);
    });
  };
}

export function renderHost(
  renderer: SceneRenderer,
  answer: (message: FromRenderWorker) => void = () => undefined,
  recordParts?: RecordParts,
): (message: ToRenderWorker) => void {
  const recording =
    recordParts &&
    createRecordSession({
      renderer,
      parts: recordParts,
      tell: answer,
      now: () => performance.now(),
    });
  const driven: Driven = {
    snapshots: [],
    preview: undefined,
    held: undefined,
    offsets: {},
    live: NO_LIVE,
    timeline: {},
    quality: RENDER_QUALITY_DEFAULT,
    frozen: undefined,
  };
  renderer.onPreviewDrawn((key) => {
    answer({ type: 'drawn', key });
  });
  let changed = false;
  let shown: RenderOf | undefined;
  const catchUp = () => {
    if (!changed) return;
    changed = false;
    shown = compile(renderer, driven, shown);
  };
  return (message) => {
    if (drives(message)) {
      const part = DRIVERS[message.type] as (
        message: ToRenderWorker,
      ) => Partial<Driven>;
      Object.assign(driven, part(message));
      driven.frozen = nextFreeze(driven.frozen, driven.held, () => ({
        offsets: driven.offsets,
        live: driven.live,
      }));
      changed = true;
      renderer.beforeNextDraw(catchUp);
      return;
    }
    catchUp();
    if (message.type === 'record') {
      if (recording) void recording.start(message.destinationId);
      else answer({ type: 'record-refused', reason: 'no-encoder' });
      return;
    }
    if (message.type === 'record-stop') {
      void recording?.stop();
      return;
    }
    const forward = FORWARDS[message.type] as (
      renderer: SceneRenderer,
      message: ToRenderWorker,
      answer: (message: FromRenderWorker) => void,
    ) => void;
    forward(renderer, message, answer);
  };
}
