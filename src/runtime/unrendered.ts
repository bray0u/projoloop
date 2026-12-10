import type { FromRenderWorker, ToRenderWorker } from './render-protocol';
import { NO_WEBGL } from './shader-runner';

export function unrendered(
  message: ToRenderWorker,
  answer: (message: FromRenderWorker) => void,
): void {
  if (message.type === 'frame') message.frame.close();
  if (message.type === 'still' || message.type === 'shader-still') {
    answer({ type: 'still', request: message.request, picture: undefined });
  }
  if (message.type === 'record') {
    answer({ type: 'record-refused', reason: 'no-encoder' });
  }
  if (message.type === 'check-shaders') {
    answer({
      type: 'shaders-checked',
      request: message.request,
      logs: message.fragments.map(() => NO_WEBGL),
    });
  }
}
