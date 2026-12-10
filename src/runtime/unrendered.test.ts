import { describe, expect, it, vi } from 'vitest';
import type { SourceId } from '../domain/project';
import type { FromRenderWorker, PictureFrame } from './render-protocol';
import { NO_WEBGL } from './shader-runner';
import { unrendered } from './unrendered';

function answers(message: Parameters<typeof unrendered>[0]) {
  const said: FromRenderWorker[] = [];
  unrendered(message, (answer) => said.push(answer));
  return said;
}

describe('messages to a worker with no renderer', () => {
  it('closes a sent picture, so it holds no memory', () => {
    const close = vi.fn();
    const frame = { close } as unknown as PictureFrame;
    expect(
      answers({ type: 'frame', sourceId: 's' as SourceId, slot: 0, frame }),
    ).toEqual([]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('answers a still with no picture', () => {
    expect(answers({ type: 'still', request: 3, key: 'k', width: 64 })).toEqual(
      [{ type: 'still', request: 3, picture: undefined }],
    );
    expect(
      answers({ type: 'shader-still', request: 4, sourceId: 's', width: 64 }),
    ).toEqual([{ type: 'still', request: 4, picture: undefined }]);
  });

  it('refuses a recording: no encoder', () => {
    expect(answers({ type: 'record', destinationId: 'o' })).toEqual([
      { type: 'record-refused', reason: 'no-encoder' },
    ]);
  });

  it('answers each shader check with the missing WebGL note', () => {
    expect(
      answers({ type: 'check-shaders', request: 5, fragments: ['a', 'b'] }),
    ).toEqual([
      { type: 'shaders-checked', request: 5, logs: [NO_WEBGL, NO_WEBGL] },
    ]);
  });

  it('says nothing to other messages', () => {
    expect(answers({ type: 'record-stop' })).toEqual([]);
  });
});
