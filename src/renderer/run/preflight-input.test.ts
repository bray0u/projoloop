import { describe, expect, it } from 'vitest';
import { setBeatSource } from '../../domain/audio-edits';
import { addBinding, addController } from '../../domain/binding-edits';
import { newBinding, allTargets } from '../../domain/bindings';
import { addLayer, addMediaLayer } from '../../domain/edits';
import { duplicateLayerLinked } from '../../domain/link-edits';
import { addOutput } from '../../domain/map-edits';
import { createNewProject } from '../../domain/new-project';
import { isLink } from '../../domain/project';
import { createProjectStore } from '../../domain/project-store';
import { addScene } from '../../domain/scene-edits';
import {
  newCameraSource,
  newMediaSource,
  newScreenSource,
} from '../../domain/sources';
import { sequentialIds } from '../../domain/test-ids';
import { preflightInput } from './preflight-input';

const id = (n: number) =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}` as never;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(addOutput(id(0x90), id(0x91)));
  const project = () => store.getState().project;
  const { outputDestinations, mappingSurfaces } =
    project().projectionArrangement;
  return {
    store,
    project,
    output1: outputDestinations[0]!.id as string,
    surface1: mappingSurfaces[0]!.id as string,
    surface2: id(0x91) as string,
  };
}

const base = {
  run: {
    pending: [],
    diagnostics: 'basic' as const,
  },
  clock: 'manual' as const,
  media: {},
  saveFailed: false,
  controllers: () => ({ state: 'connected' as const, standard: true }),
};

const NO_OUTPUTS = {
  activity: {},
  patterns: new Map(),
  displays: [],
  assignments: {},
};

const ASSIGNED = { label: 'Projector', width: 1920, height: 1080 };

describe('preflightInput', () => {
  it('marks the outputs whose surfaces show a scene, and checks those scenes', () => {
    const { project, output1, surface1, surface2 } = setup();
    const scene = project().scenes[0]!;
    const input = preflightInput({
      ...base,
      project: project(),
      run: {
        ...base.run,
        picks: new Map([
          [surface1, scene.id],
          [surface2, null],
        ]),
      },
      projection: {
        ...NO_OUTPUTS,
        activity: { [output1]: 'active' },
        patterns: new Map([[id(0x90), 'grid' as const]]),
        displays: [{ ...ASSIGNED, id: 'd1', editor: true }],
        assignments: { [output1]: { ...ASSIGNED, displayId: 'd1' } },
      },
    });
    expect(input.destinations).toEqual([
      {
        id: output1,
        name: 'Output 1',
        required: true,
        projection: 'active',
        display: 'app',
        pattern: undefined,
        recording: false,
      },
      {
        id: id(0x90),
        name: 'Output 2',
        required: false,
        projection: 'inactive',
        display: 'none',
        pattern: 'grid',
        recording: false,
      },
    ]);
    expect(input.beatTimed).toBe(true);
    expect(input.content.map((item) => item.scene)).toEqual(
      scene.layers
        .filter((layer) => layer.source.definitionId.startsWith('media.'))
        .map(() => scene.name),
    );
  });

  it('marks the output that records to a file', () => {
    const { project, output1 } = setup();
    const input = preflightInput({
      ...base,
      project: project(),
      run: { ...base.run, picks: new Map() },
      projection: NO_OUTPUTS,
      recording: output1,
    });
    expect(
      input.destinations.map(({ name, recording }) => [name, recording]),
    ).toEqual([
      ['Output 1', true],
      ['Output 2', false],
    ]);
  });

  it('names the controllers the bindings use that are not connected', () => {
    const { store, project } = setup();
    store.commit(addController(id(0x60), 'midi'));
    store.commit(
      addBinding(
        newBinding({
          id: id(0x61),
          controller: id(0x60),
          control: { type: 'cc', channel: 1, number: 1 },
          spec: allTargets(project())[1]!,
        }),
      ),
    );
    const input = preflightInput({
      ...base,
      project: project(),
      run: { ...base.run, picks: new Map() },
      projection: NO_OUTPUTS,
      controllers: () => ({ state: 'disconnected' }),
    });
    expect(input.missingControllers).toEqual(['MIDI controller']);
  });
});

describe('cameras kept on', () => {
  function cameras() {
    const { store, project, surface1 } = setup();
    const first = project().scenes[0]!.id;
    store.commit(
      addScene({ scene: id(0x80), layer: id(0x81), source: id(0x82) }),
    );
    const camera = (scene: never, layer: number, source: number) => {
      store.commit(addLayer(scene, id(layer), newCameraSource(id(source))));
    };
    camera(first as never, 0x83, 0x84);
    camera(id(0x80), 0x85, 0x86);
    camera(id(0x80), 0x87, 0x88);
    const content = (
      keptCameras: boolean,
      media: Parameters<typeof preflightInput>[0]['media'],
    ) =>
      preflightInput({
        ...base,
        media,
        keptCameras,
        project: project(),
        run: { ...base.run, picks: new Map([[surface1, first]]) },
        projection: NO_OUTPUTS,
      }).content;
    return { content, cam: { a: id(0x84), b: id(0x86), c: id(0x88) } };
  }

  it('checks a shown scene’s camera as before, and the others only while kept', () => {
    const { content, cam } = cameras();
    const starting = {
      [cam.a]: { readiness: 'loading' as const },
      [cam.b]: { readiness: 'failed' as const },
    };
    expect(content(false, starting).map((item) => item.offStage)).toEqual([
      false,
    ]);
    expect(
      content(true, starting).map((item) => [
        item.scene,
        item.readiness,
        item.offStage,
      ]),
    ).toEqual([
      ['Scene 1', 'loading', false],
      ['Scene 2', 'failed', true],
      ['Scene 2', 'loading', true],
    ]);
  });

  it('checks a kept screen capture as a camera', () => {
    const { store, project, surface1 } = setup();
    store.commit(
      addScene({ scene: id(0x80), layer: id(0x81), source: id(0x82) }),
    );
    store.commit(addLayer(id(0x80), id(0x85), newScreenSource(id(0x86))));
    const items = preflightInput({
      ...base,
      media: { [id(0x86)]: { readiness: 'failed' as const } },
      keptCameras: true,
      project: project(),
      run: {
        ...base.run,
        picks: new Map([[surface1, project().scenes[0]!.id]]),
      },
      projection: NO_OUTPUTS,
    }).content;
    expect(items.map((item) => [item.scene, item.offStage])).toEqual([
      ['Scene 2', true],
    ]);
  });

  it('names the camera of each line, and whether it has one picked', () => {
    const { content, cam } = cameras();
    const items = content(true, {
      [cam.a]: { readiness: 'inactive', detail: 'not-paired' },
      [cam.b]: { readiness: 'failed', detail: 'disconnected' },
    });
    expect(items.map((item) => item.capture)).toEqual([
      { kind: 'camera', sourceId: cam.a, picked: false },
      { kind: 'camera', sourceId: cam.b, picked: true },
      { kind: 'camera', sourceId: cam.c, picked: true },
    ]);
  });

  it('names a screen capture as a screen', () => {
    const { store, project, surface1 } = setup();
    const first = project().scenes[0]!.id;
    store.commit(addLayer(first, id(0x85), newScreenSource(id(0x86))));
    const items = preflightInput({
      ...base,
      media: { [id(0x86)]: { readiness: 'inactive', detail: 'not-paired' } },
      project: project(),
      run: { ...base.run, picks: new Map([[surface1, first]]) },
      projection: NO_OUTPUTS,
    }).content;
    expect(items.map((item) => item.capture)).toEqual([
      { kind: 'screen', sourceId: id(0x86), picked: false },
    ]);
  });

  it('leaves out a kept camera that runs, and one not paired', () => {
    const { content, cam } = cameras();
    const items = content(true, {
      [cam.b]: { readiness: 'ready', transport: 'capturing' },
      [cam.c]: { readiness: 'inactive', detail: 'not-paired' },
    });
    expect(items.map((item) => item.offStage)).toEqual([false]);
  });
});

describe('preflightInput, closely', () => {
  const input = (
    project: Parameters<typeof preflightInput>[0]['project'],
    fields: Partial<Parameters<typeof preflightInput>[0]> = {},
    pending: readonly unknown[] = [],
  ) =>
    preflightInput({
      ...base,
      project,
      run: { ...base.run, pending: pending as never, picks: new Map() },
      projection: NO_OUTPUTS,
      ...fields,
    });

  it('times launches by the beat only with Beat timing or a launch waiting', () => {
    const { project } = setup();
    const immediate = { ...project(), launchTiming: 'immediate' as const };
    expect(input(immediate).beatTimed).toBe(false);
    expect(input(immediate, {}, [{}]).beatTimed).toBe(true);
  });

  it('reads a picture with no player state yet as loading', () => {
    const { store, project, surface1 } = setup();
    const scene = project().scenes[0]!;
    const media = [
      {
        id: id(0x71),
        name: 'a.png',
        kind: 'image' as const,
        byteSize: 1,
        location: { type: 'linked' as const, relativePath: 'a.png' },
      },
    ];
    store.commit(
      addMediaLayer(
        scene.id,
        id(0x72),
        newMediaSource('image', id(0x73), media)!,
        media,
      ),
    );
    const result = preflightInput({
      ...base,
      project: project(),
      run: { ...base.run, picks: new Map([[surface1, scene.id]]) },
      projection: NO_OUTPUTS,
    });
    expect(result.content.map((item) => item.readiness)).toContain('loading');
  });

  it('reads a linked layer as ready as the original it shows', () => {
    const { store, project, surface1 } = setup();
    const scene = project().scenes[0]!;
    const media = [
      {
        id: id(0x71),
        name: 'a.mp4',
        kind: 'video' as const,
        byteSize: 1,
        location: { type: 'linked' as const, relativePath: 'a.mp4' },
      },
    ];
    store.commit(
      addMediaLayer(
        scene.id,
        id(0x72),
        newMediaSource('video', id(0x73), media)!,
        media,
      ),
    );
    store.commit(duplicateLayerLinked(id(0x72), sequentialIds(0x500)));
    const copy = project().scenes[0]!.layers.find((layer) =>
      isLink(layer.source),
    )!;
    const result = preflightInput({
      ...base,
      media: { [id(0x73)]: { readiness: 'ready' as const } },
      project: project(),
      run: { ...base.run, picks: new Map([[surface1, scene.id]]) },
      projection: NO_OUTPUTS,
    });
    expect(result.content.filter((item) => item.name === copy.name)).toEqual([
      {
        name: copy.name,
        scene: scene.name,
        readiness: 'ready',
        offStage: false,
      },
    ]);
  });

  it('reads an output on another display, or on one not seen now, as other', () => {
    const { project, output1 } = setup();
    const display = (displayId: string) =>
      input(project(), {
        projection: {
          ...NO_OUTPUTS,
          displays: [{ ...ASSIGNED, id: 'd2', editor: false }],
          assignments: { [output1]: { ...ASSIGNED, displayId } },
        },
      }).destinations[0]?.display;
    expect(display('d2')).toBe('other');
    expect(display('gone')).toBe('other');
  });

  it('leaves out a controller no binding uses, connected or not', () => {
    const { store, project } = setup();
    store.commit(addController(id(0x60), 'midi'));
    expect(
      input(project(), { controllers: () => ({ state: 'disconnected' }) })
        .missingControllers,
    ).toEqual([]);
  });

  it('names the MIDI clock device only while it is the source and not connected', () => {
    const { store, project } = setup();
    const gone = { name: 'Clock box', connected: false };
    expect(input(project(), { clockDevice: gone }).missingClockDevice).toBe(
      undefined,
    );
    store.commit(setBeatSource('midi', null));
    expect(input(project(), { clockDevice: gone }).missingClockDevice).toBe(
      'Clock box',
    );
    expect(
      input(project(), { clockDevice: { ...gone, connected: true } })
        .missingClockDevice,
    ).toBeUndefined();
    expect(input(project(), {}).missingClockDevice).toBeUndefined();
  });
});
