import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import type { RenderContext } from '../../domain/render-snapshot';
import { sequentialIds } from '../../domain/test-ids';
import type { PointId } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import type { TimelineFrame } from '../../runtime/render-protocol';
import type { HistoryReset } from '../../runtime/render-protocol';
import {
  createTimelineRuntime,
  jumped,
  timelineFrame,
} from './timeline-runtime';
import { setCycle } from '../../domain/timeline-edits';

const pid = (n: number) =>
  `00000000-0000-4000-8000-${String(700 + n).padStart(12, '0')}` as PointId;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(setCycle(store.getState().project.scenes[0]!.id, 16));
  const scene = store.getState().project.scenes[0]!;
  const layer = scene.layers[0]!;
  const opacity = `${layer.id}/opacity`;
  const automate = () => {
    store.commit(
      addPoint(
        scene.id,
        { owner: layer.id, key: 'opacity' },
        {
          id: pid(1),
          beat: 0,
          value: 0,
        },
      ),
    );
    store.commit(
      addPoint(
        scene.id,
        { owner: layer.id, key: 'opacity' },
        {
          id: pid(2),
          beat: 8,
          value: 1,
        },
      ),
    );
  };
  let beat = 0;
  const sent: TimelineFrame[] = [];
  const resets: HistoryReset[] = [];
  const ticks: (() => void)[] = [];
  const runtime = createTimelineRuntime({
    store,
    clock: { position: () => beat },
    client: {
      timeline: (values) => sent.push(values),
      resetHistory: (reset) => resets.push(reset),
    },
    now: () => 0,
    schedule(tick) {
      ticks.push(tick);
      return () => {
        ticks.splice(ticks.indexOf(tick), 1);
      };
    },
  });
  const at = (beatsPast: number): RenderContext => ({
    key: beatsPast === 0 ? scene.id : `${scene.id}@${String(beatsPast)}`,
    sceneId: scene.id,
    at: { beatsPast },
  });
  return {
    store,
    scene,
    opacity,
    automate,
    runtime,
    sent,
    resets,
    ticks,
    at,
    setBeat: (next: number) => {
      beat = next;
    },
    frame: () => {
      const tick = ticks.shift();
      tick?.();
    },
  };
}

describe('timelineFrame', () => {
  it('evaluates each render at the global playhead plus its offset, or its own beat', () => {
    const { store, scene, opacity, automate, at } = setup();
    automate();
    const project = store.getState().project;
    const inspect: RenderContext = {
      key: `${scene.id}#preview`,
      sceneId: scene.id,
      at: { beat: 2 },
    };
    expect(timelineFrame(project, [at(0), at(4), inspect], 18)).toEqual({
      [scene.id]: { [opacity]: 0.25 },
      [`${scene.id}@4`]: { [opacity]: 0.75 },
      [`${scene.id}#preview`]: { [opacity]: 0.25 },
    });
  });

  it('leaves out renders of scenes without lanes', () => {
    const { store, at } = setup();
    expect(timelineFrame(store.getState().project, [at(0)], 3)).toEqual({});
  });
});

describe('the timeline runtime', () => {
  it('sends the values of every render each display frame, when they change', () => {
    const { runtime, automate, at, sent, setBeat, frame, opacity, scene } =
      setup();
    automate();
    runtime.setContexts([at(0)]);
    setBeat(4);
    frame();
    expect(sent.at(-1)).toEqual({ [scene.id]: { [opacity]: 0.5 } });
    const count = sent.length;
    frame();
    expect(sent).toHaveLength(count);
    setBeat(6);
    frame();
    expect(sent.at(-1)).toEqual({ [scene.id]: { [opacity]: 0.75 } });
  });

  it('stops asking for frames when nothing is automated, and sends nothing more', () => {
    const { runtime, at, ticks, sent, frame } = setup();
    runtime.setContexts([at(0)]);
    frame();
    expect(ticks).toHaveLength(0);
    expect(sent.at(-1) ?? {}).toEqual({});
  });

  it('starts again when a lane appears', () => {
    const { runtime, at, ticks, automate, frame } = setup();
    runtime.setContexts([at(0)]);
    frame();
    automate();
    expect(ticks.length).toBeGreaterThan(0);
  });

  it('closes without error when it never asked for a frame', () => {
    const { runtime } = setup();
    expect(() => {
      runtime.dispose();
    }).not.toThrow();
  });

  it('clears the values when it is disposed', () => {
    const { runtime, at, automate, sent, frame } = setup();
    automate();
    runtime.setContexts([at(0)]);
    frame();
    runtime.dispose();
    expect(sent.at(-1)).toEqual({});
  });
});

describe('Timeline jumps', () => {
  it('are a render moving back, or more than a beat ahead in a frame', () => {
    expect(jumped({ a: 4, b: 4, c: 4 }, { a: 4.1, b: 3, c: 5.5 })).toEqual([
      'b',
      'c',
    ]);
  });

  it('are not a render standing still or moving exactly a beat', () => {
    expect(jumped({ a: 1, b: 1 }, { a: 1, b: 2 })).toEqual([]);
  });

  it('are not a render seen for the first time', () => {
    expect(jumped({}, { a: 40 })).toEqual([]);
  });

  it('start the jumped renders over in the render worker', () => {
    const { automate, runtime, at, setBeat, frame, resets, scene } = setup();
    automate();
    runtime.setContexts([at(0)]);
    setBeat(1);
    frame();
    setBeat(1.05);
    frame();
    expect(resets).toEqual([]);
    setBeat(6);
    frame();
    expect(resets).toEqual([{ keys: [scene.id] }]);
  });

  it('never start the paused preview over: a beat picked moves its lanes only', () => {
    const { automate, runtime, frame, resets, scene, sent } = setup();
    automate();
    const paused = (beat: number): RenderContext => ({
      key: `${scene.id}#preview`,
      sceneId: scene.id,
      at: { beat },
    });
    runtime.setContexts([paused(8)]);
    frame();
    runtime.setContexts([paused(2)]);
    frame();
    expect(resets).toEqual([]);
    expect(Object.keys(sent.at(-1) ?? {})).toEqual([`${scene.id}#preview`]);
  });
});
