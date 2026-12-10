import { inArrivalOrder, renderHost } from './render-host';
import type { FromRenderWorker, ToRenderWorker } from './render-protocol';
import { SceneRenderer } from './scene-renderer';
import type { SourceId } from '../domain/project';
import { pictureSource } from './shader-pictures';
import { createShaderRunner } from './shader-runner';
import { browserRecordParts } from './record-parts';
import { unrendered } from './unrendered';

interface WorkerScope {
  onmessage: ((event: MessageEvent<ToRenderWorker>) => void) | null;
  postMessage(message: FromRenderWorker): void;
}
const scope = self as unknown as WorkerScope;

const gpu = (navigator as { gpu?: GPU }).gpu;
const host = SceneRenderer.create(
  gpu,
  (status) => {
    scope.postMessage({ type: 'status', status });
  },
  createShaderRunner((key, state) => {
    const sourceId = pictureSource(key as SourceId);
    scope.postMessage({ type: 'shader', sourceId, state });
  }),
  (keys) => {
    scope.postMessage({ type: 'shaders-unproven', keys });
  },
)
  .then(
    (renderer) =>
      renderer &&
      renderHost(
        renderer,
        (message) => {
          scope.postMessage(message);
        },
        browserRecordParts,
      ),
  )
  .catch((error: unknown) => {
    scope.postMessage({
      type: 'status',
      status: { state: 'failed', detail: String(error) },
    });
    return undefined;
  });

const handle = inArrivalOrder(host, (message: ToRenderWorker) => {
  unrendered(message, (answer) => {
    scope.postMessage(answer);
  });
});

scope.onmessage = (event) => {
  handle(event.data);
};
