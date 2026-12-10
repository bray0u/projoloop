import { describe, expect, it } from 'vitest';
import { NO_DISPLAY } from '../domain/scene-extents';
import { createNewProject } from '../domain/new-project';
import type { SourceId } from '../domain/project';
import type { Live } from '../runtime/apply-offsets';
import { toOutputSnapshots, toRenderSnapshot } from '../domain/render-snapshot';
import { sequentialIds } from '../domain/test-ids';
import type {
  FromRenderWorker,
  RenderStatus,
  ToRenderWorker,
} from '../runtime/render-protocol';
import type { FrameCost } from '../runtime/frame-cost';
import { createRenderClient, type PreviewStatus } from './render-client';

function fakeWorker() {
  const posted: { message: ToRenderWorker; transfer: Transferable[] }[] = [];
  let deliver: (event: { data: FromRenderWorker }) => void = () => undefined;
  return {
    posted,
    postMessage(message: ToRenderWorker, transfer: Transferable[] = []) {
      posted.push({ message, transfer });
    },
    addEventListener(
      _type: 'message',
      listener: (event: { data: FromRenderWorker }) => void,
    ) {
      deliver = listener;
    },
    answer(status: RenderStatus) {
      deliver({ data: { type: 'status', status } });
    },
    still(request: number, picture: Blob | undefined) {
      deliver({ data: { type: 'still', request, picture } });
    },
    cost(cost: FrameCost) {
      deliver({ data: { type: 'cost', cost } });
    },
    say(data: FromRenderWorker) {
      deliver({ data });
    },
  };
}

function fakeCanvas() {
  const offscreen = { fake: 'offscreen' } as unknown as OffscreenCanvas;
  let transfers = 0;
  const canvas = {
    transferControlToOffscreen() {
      transfers++;
      return offscreen;
    },
  } as unknown as HTMLCanvasElement;
  return { canvas, offscreen, transfers: () => transfers };
}

describe('createRenderClient', () => {
  it('tells the worker the Render quality step', () => {
    const worker = fakeWorker();
    createRenderClient(worker).quality('high');
    expect(worker.posted).toEqual([
      { message: { type: 'quality', quality: 'high' }, transfer: [] },
    ]);
  });

  it('tells the worker the frame rate (238)', () => {
    const worker = fakeWorker();
    createRenderClient(worker).frameRate(30);
    expect(worker.posted).toEqual([
      { message: { type: 'frame-rate', rate: 30 }, transfer: [] },
    ]);
  });

  it('hands a canvas to the worker as the preview, transferring its control', () => {
    const worker = fakeWorker();
    const { canvas, offscreen } = fakeCanvas();
    createRenderClient(worker).attach(canvas);
    expect(worker.posted).toEqual([
      {
        message: {
          type: 'canvas',
          id: 'canvas-1',
          target: { kind: 'preview' },
          canvas: offscreen,
        },
        transfer: [offscreen],
      },
    ]);
  });

  it('names each canvas, so its size and release reach only it', async () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    client.attach(fakeCanvas().canvas);
    const output = client.attach(fakeCanvas().canvas, {
      kind: 'output',
      destinationId: 'd1',
    });
    output.resize(1920, 1080);
    output.release();
    await Promise.resolve();
    expect(worker.posted.map((entry) => entry.message)).toEqual([
      expect.objectContaining({ id: 'canvas-1', target: { kind: 'preview' } }),
      expect.objectContaining({
        id: 'canvas-2',
        target: { kind: 'output', destinationId: 'd1' },
      }),
      { type: 'resize', id: 'canvas-2', width: 1920, height: 1080 },
      { type: 'release', id: 'canvas-2' },
    ]);
  });

  it('keeps a canvas released and attached again at once (a remount)', async () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const { canvas, transfers } = fakeCanvas();
    const handle = client.attach(canvas);
    handle.release();
    expect(client.attach(canvas)).toBe(handle);
    await Promise.resolve();
    expect(transfers()).toBe(1);
    expect(worker.posted.map((entry) => entry.message.type)).toEqual([
      'canvas',
    ]);
  });

  it('hands the same canvas over only once, but accepts another canvas', () => {
    const worker = fakeWorker();
    const first = fakeCanvas();
    const second = fakeCanvas();
    const client = createRenderClient(worker);
    const handle = client.attach(first.canvas);
    expect(client.attach(first.canvas)).toBe(handle);
    client.attach(second.canvas);
    expect(first.transfers()).toBe(1);
    expect(second.transfers()).toBe(1);
    expect(worker.posted).toHaveLength(2);
  });

  it('sends the snapshot, the outputs and the stage to the worker', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const project = createNewProject(sequentialIds());
    const snapshot = toRenderSnapshot(
      project,
      project.scenes[0]!.id,
      NO_DISPLAY,
    )!;
    const outputs = toOutputSnapshots(project, { patterns: new Map() });
    const surfaces = outputs[0]!.surfaces;
    client.scenes([snapshot], snapshot.sceneId);
    client.outputs(outputs);
    client.stage(surfaces);
    expect(worker.posted.map((entry) => entry.message)).toEqual([
      { type: 'scenes', snapshots: [snapshot], preview: snapshot.sceneId },
      { type: 'outputs', outputs },
      { type: 'stage', surfaces },
    ]);
  });

  it('is checking until the worker reports, then passes each report on', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const seen: PreviewStatus[] = [];
    client.onStatus((status) => seen.push(status));
    worker.answer({ state: 'ready' });
    worker.answer({ state: 'failed', detail: 'lost' });
    expect(seen).toEqual([
      { state: 'checking' },
      { state: 'ready' },
      { state: 'failed', detail: 'lost' },
    ]);
  });

  it('keeps the render the worker last drew in the preview, forgotten when a preview canvas comes', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const drawn = client.drawn!;
    expect(drawn.getState()).toBeUndefined();
    worker.say({ type: 'drawn', key: 'scene-1#preview' });
    expect(drawn.getState()).toBe('scene-1#preview');
    client.attach(fakeCanvas().canvas, {
      kind: 'output',
      destinationId: 'd1',
    });
    expect(drawn.getState()).toBe('scene-1#preview');
    const preview = fakeCanvas().canvas;
    client.attach(preview);
    expect(drawn.getState()).toBeUndefined();
    worker.say({ type: 'drawn', key: 'scene-1' });
    client.attach(preview);
    expect(drawn.getState()).toBe('scene-1');
  });

  it('keeps the drivers a held render got, as the worker does', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const project = createNewProject(sequentialIds());
    const snapshot = toRenderSnapshot(
      project,
      project.scenes[0]!.id,
      NO_DISPLAY,
    )!;
    client.offsets({ 'a/opacity': -0.25 });
    expect(client.frozen?.getState()).toBeUndefined();
    client.scenes([snapshot], snapshot.key, snapshot.key);
    client.offsets({ 'a/opacity': -0.5 });
    client.scenes([snapshot], snapshot.key, snapshot.key);
    expect(client.frozen?.getState()?.key).toBe(snapshot.key);
    expect(client.frozen?.getState()?.drivers.offsets).toEqual({
      'a/opacity': -0.25,
    });
    expect(client.drivers?.().offsets).toEqual({ 'a/opacity': -0.5 });
    expect(worker.posted.at(-1)?.message).toEqual({
      type: 'scenes',
      snapshots: [snapshot],
      preview: snapshot.key,
      held: snapshot.key,
    });
    client.scenes([snapshot], snapshot.key);
    expect(client.frozen?.getState()).toBeUndefined();
  });

  it('tells a late listener the current status right away', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    worker.answer({ state: 'unavailable' });
    const seen: PreviewStatus[] = [];
    client.onStatus((status) => seen.push(status));
    expect(seen).toEqual([{ state: 'unavailable' }]);
  });

  it('stops telling a listener that unsubscribed, and keeps telling the others', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const stopped: PreviewStatus[] = [];
    const kept: PreviewStatus[] = [];
    const stop = client.onStatus((status) => stopped.push(status));
    client.onStatus((status) => kept.push(status));
    stop();
    worker.answer({ state: 'ready' });
    expect(stopped).toEqual([{ state: 'checking' }]);
    expect(kept).toEqual([{ state: 'checking' }, { state: 'ready' }]);
  });
});

const s1 = 's1' as SourceId;

describe('the render client passes picture messages on', () => {
  it('transfers frames, and clears one slot or all', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const frame = {} as VideoFrame;
    client.frame(s1, frame);
    client.frame(s1, frame, 1);
    client.clear(s1);
    client.clear(s1, 1);
    expect(worker.posted).toEqual([
      {
        message: { type: 'frame', sourceId: 's1', slot: 0, frame },
        transfer: [frame],
      },
      {
        message: { type: 'frame', sourceId: 's1', slot: 1, frame },
        transfer: [frame],
      },
      { message: { type: 'clear', sourceId: 's1' }, transfer: [] },
      { message: { type: 'clear', sourceId: 's1', slot: 1 }, transfer: [] },
    ]);
  });

  it('sends mixes, live outputs, timeline values, and offsets', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const mix = { slot: 1, amount: 0.5 } as never;
    client.mix(s1, mix);
    const live = {} as Live;
    client.live(live);
    client.timeline({});
    client.offsets({});
    expect(worker.posted.map((entry) => entry.message)).toEqual([
      { type: 'mix', sourceId: 's1', mix },
      { type: 'live', live },
      { type: 'timeline', values: {} },
      { type: 'offsets', offsets: {} },
    ]);
  });

  it('asks for the mask of an effect, then for the picture again', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    client.showMask('fx' as never);
    client.showMask(undefined);
    expect(worker.posted.map((entry) => entry.message)).toEqual([
      { type: 'show-mask', owner: 'fx' },
      { type: 'show-mask', owner: undefined },
    ]);
  });
});

describe('a still asked of the render client', () => {
  it('asks the worker under a request of its own, and resolves with that answer', async () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const first = client.still('scene-a', 320);
    const second = client.still('scene-b', 160);
    expect(worker.posted.map(({ message }) => message)).toEqual([
      { type: 'still', request: 1, key: 'scene-a', width: 320 },
      { type: 'still', request: 2, key: 'scene-b', width: 160 },
    ]);
    const picture = new Blob(['b']);
    worker.still(2, picture);
    worker.still(1, undefined);
    expect(await second).toBe(picture);
    expect(await first).toBeUndefined();
  });

  it('asks for an exact still, without loss, when told', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    void client.still('scene-a', 320, { exact: true });
    expect(worker.posted.map(({ message }) => message)).toEqual([
      { type: 'still', request: 1, key: 'scene-a', width: 320, exact: true },
    ]);
  });

  it('leaves the status alone, and ignores an answer nobody waits for', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const seen: PreviewStatus[] = [];
    client.onStatus((status) => seen.push(status));
    worker.still(9, undefined);
    expect(seen).toEqual([{ state: 'checking' }]);
  });
});

describe('measuring through the render client', () => {
  const cost = (prepare: number): FrameCost => ({
    gpu: 'unavailable',
    prepareMs: prepare,
    behindMs: 0,
    uploads: [],
    covered: [],
  });

  it('turns measuring on once, hands each cost over, and turns it off', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const first: FrameCost[] = [];
    const second: FrameCost[] = [];
    const sent = () => worker.posted.map(({ message }) => message);
    client.measure((frame) => first.push(frame));
    expect(sent()).toEqual([{ type: 'measure', on: true }]);
    worker.cost(cost(1));
    client.measure((frame) => second.push(frame));
    expect(sent()).toHaveLength(1);
    worker.cost(cost(2));
    client.measure(undefined);
    expect(sent()).toHaveLength(2);
    worker.cost(cost(3));
    client.measure(undefined);
    expect(first).toEqual([cost(1)]);
    expect(second).toEqual([cost(2)]);
    expect(worker.posted.map(({ message }) => message)).toEqual([
      { type: 'measure', on: true },
      { type: 'measure', on: false },
    ]);
  });

  it('leaves the status alone', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const seen: PreviewStatus[] = [];
    client.onStatus((status) => seen.push(status));
    client.measure(() => undefined);
    worker.cost(cost(1));
    expect(seen).toEqual([{ state: 'checking' }]);
  });
});

describe('pasted shaders through the render client', () => {
  it('asks the worker’s compiler, and resolves with its report', async () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const asked = client.checkShaders!(['a', 'b']);
    const sent = worker.posted.at(-1)!.message;
    expect(sent).toMatchObject({
      type: 'check-shaders',
      fragments: ['a', 'b'],
    });
    const { request } = sent as { request: number };
    worker.say({ type: 'shaders-checked', request, logs: [undefined, 'bad'] });
    await expect(asked).resolves.toEqual([undefined, 'bad']);
  });

  it('keeps each source’s last state, the others’ too', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const seen: PreviewStatus[] = [];
    client.onStatus((status) => seen.push(status));
    worker.say({ type: 'shader', sourceId: 'a', state: { state: 'ready' } });
    worker.say({ type: 'shader', sourceId: 'b', state: { state: 'lost' } });
    worker.say({ type: 'shader', sourceId: 'a', state: { state: 'lost' } });
    expect(client.shaders!.getState()).toEqual({
      a: { state: 'lost' },
      b: { state: 'lost' },
    });
    expect(seen).toEqual([{ state: 'checking' }]);
  });

  it('tells the gate’s listener what is unproven, the last word first when it came early', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const gate = client.shaderGate!;
    worker.say({ type: 'shaders-unproven', keys: ['early'] });
    const heard: string[][] = [];
    gate.setUnprovenListener((keys) => heard.push(keys));
    worker.say({ type: 'shaders-unproven', keys: [] });
    expect(heard).toEqual([['early'], []]);
    gate.allow(['k']);
    gate.hold(['s']);
    expect(worker.posted.slice(-2).map(({ message }) => message)).toEqual([
      { type: 'shaders-allowed', keys: ['k'] },
      { type: 'shaders-held', held: ['s'] },
    ]);
  });
});

describe('recording through the render client', () => {
  it('asks the worker to record an output, then to stop', () => {
    const worker = fakeWorker();
    const { record } = createRenderClient(worker);
    record?.start('out', () => undefined);
    record?.stop();
    expect(worker.posted.map(({ message }) => message)).toEqual([
      { type: 'record', destinationId: 'out' },
      { type: 'record-stop' },
    ]);
  });

  it('passes the recording news to the one who started it, and leaves the status alone', () => {
    const worker = fakeWorker();
    const client = createRenderClient(worker);
    const statuses: PreviewStatus[] = [];
    client.onStatus((status) => statuses.push(status));
    const heard: unknown[] = [];
    client.record?.start('out', (news) => heard.push(news));
    const data = new Uint8Array([7]);
    worker.say({ type: 'record-started' });
    worker.say({ type: 'record-data', position: 0, data });
    worker.say({ type: 'record-ended', ms: 40, failed: false });
    expect(heard).toEqual([
      { type: 'record-started' },
      { type: 'record-data', position: 0, data },
      { type: 'record-ended', ms: 40, failed: false },
    ]);
    expect(statuses).toEqual([{ state: 'checking' }]);
  });
});
