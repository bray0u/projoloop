import { addArrangement, dropClips } from './arrangement-edits';
import { shaderReads } from './second-pictures';
import { describe, expect, it } from 'vitest';
import { settingsOf } from '../effects';
import {
  addAudioInput,
  addReaction,
  deleteAudioInput,
  newReaction,
  setBeatSource,
} from './audio-edits';
import { addController, deleteController } from './binding-edits';
import { newBinding, targetSpec } from './bindings';
import type { AudioInputId, ReactionId } from './definitions/audio';
import {
  KEYBOARD,
  type Binding,
  type BindingId,
  type BindingTarget,
  type ControllerId,
  type ControllerRef,
} from './definitions/controls';
import { losses, type Doomed } from './delete-losses';
import { deleteLayer, type Edit } from './edits';
import { addEffect, deleteEffect } from './effect-edits';
import { deleteOutput, deleteSurface } from './map-edits';
import { addMask, deleteMask, setMaskKind } from './mask-edits';
import { createNewProject } from './new-project';
import type {
  EffectId,
  LayerId,
  MaskId,
  Project,
  SceneId,
  SourceId,
} from './project';
import { createProjectStore } from './project-store';
import { createPreset, deletePreset } from './preset-edits';
import { addScene, deleteScene } from './scene-edits';
import type { ShowPresetId } from './show';
import { sequentialIds } from './test-ids';
import { LINKED_ORIGINAL, LINKED_SOURCE, linkedProject } from './test-links';
import type { PointId } from './timeline';
import { addPoint } from './timeline-edits';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const EFFECT = id(501) as EffectId;
const MASK = id(502) as MaskId;
const SCENE_2 = id(510) as SceneId;
const LAYER_2 = id(511) as LayerId;
const INPUT = id(520) as AudioInputId;
const PAD = id(530) as ControllerId;
const PRESET = id(540) as ShowPresetId;

const EFFECT_KEY = settingsOf('color.adjustment').find(
  (setting) => setting.kind === 'number',
)!.key;

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const project = () => store.getState().project;
  const must = (edit: Edit) => {
    const result = store.commit(edit);
    if (!result.ok) throw new Error(JSON.stringify(result));
  };
  const scene = project().scenes[0]!;
  const layer = scene.layers[0]!;
  const surface = project().projectionArrangement.mappingSurfaces[0]!;
  const output = project().projectionArrangement.outputDestinations[0]!;

  must(addEffect(layer.id, 'color.adjustment', EFFECT));
  must(addMask(EFFECT, 'shape', MASK));
  must(
    addScene({
      scene: SCENE_2,
      layer: LAYER_2,
      source: id(512) as SourceId,
    }),
  );
  must(addAudioInput(INPUT));
  must(addController(PAD, 'midi'));
  must(
    createPreset({
      id: PRESET,
      name: 'Preset 1',
      destinations: [output.id],
      surfaces: [{ id: surface.id, scene: scene.id }],
      values: [],
    }),
  );

  const react = (
    n: number,
    owner: string,
    key: string,
    input: AudioInputId | null,
  ) => {
    must(
      addReaction(
        layer.id,
        newReaction(id(600 + n) as ReactionId, { owner, key }, input),
      ),
    );
  };
  react(1, layer.id, 'opacity', INPUT);
  react(2, MASK, 'width', null);
  react(3, MASK, 'feather', null);

  const lane = (n: number, owner: string, key: string, value: number) => {
    must(
      addPoint(
        scene.id,
        { owner, key },
        { id: id(700 + n) as PointId, beat: 0, value },
      ),
    );
  };
  lane(1, MASK, 'center-x', 0.25);
  lane(2, MASK, 'strength', 0.5);
  lane(3, layer.id, 'opacity', 0.5);

  const bind = (
    name: string,
    n: number,
    controller: ControllerRef,
    target: BindingTarget,
  ) => {
    const spec = targetSpec(project(), target);
    if (!spec) throw new Error(`no target for ${name}`);
    const binding: Binding = newBinding({
      id: id(800 + n) as BindingId,
      controller,
      control:
        controller === KEYBOARD
          ? { type: 'key', code: `Digit${String(n)}` }
          : {
              type: target.kind === 'recall' ? 'note' : 'cc',
              channel: 1,
              number: n,
            },
      spec,
    });
    must({
      label: 'binding.add',
      change(draft) {
        draft.bindings.push(binding);
      },
    });
    return binding.id;
  };
  const bound = {
    visible: bind('visible', 1, KEYBOARD, {
      kind: 'visibility',
      layer: layer.id,
    }),
    effect: bind('effect', 2, PAD, {
      kind: 'setting',
      owner: EFFECT,
      key: EFFECT_KEY,
    }),
    maskWidth: bind('maskWidth', 3, PAD, {
      kind: 'setting',
      owner: MASK,
      key: 'width',
    }),
    maskInvert: bind('maskInvert', 4, KEYBOARD, {
      kind: 'switch',
      owner: MASK,
      key: 'invert',
    }),
    recall: bind('recall', 7, PAD, { kind: 'recall', preset: PRESET }),
    otherVisible: bind('otherVisible', 8, KEYBOARD, {
      kind: 'visibility',
      layer: LAYER_2,
    }),
  };
  return { store, project, scene, layer, surface, output, bound, must };
}

const ARRANGEMENT = '00000000-0000-4000-8000-0000000000ae' as never;
const NO_CLIPS = { clips: 0, arrangements: 0 };

const counts = (project: Project) => ({
  bindings: project.bindings.map((binding) => binding.id),
  reactions: project.scenes
    .flatMap((scene) => scene.layers)
    .flatMap((layer) => layer.reactions).length,
  lanes: project.scenes.flatMap((scene) => scene.timeline.lanes).length,
  seconds: project.scenes
    .flatMap((scene) => [...scene.layers, scene])
    .flatMap((holder) => holder.effects)
    .filter((effect) => effect.second !== undefined).length,
  layerMasks: project.scenes
    .flatMap((scene) => scene.layers)
    .flatMap((layer) => [
      ...layer.masks,
      ...layer.effects.flatMap((effect) => effect.masks),
    ])
    .filter((mask) => mask.second !== undefined).length,
  shaders: new Map(
    project.scenes
      .flatMap((scene) => scene.layers)
      .map((layer) => [
        layer.id,
        { name: layer.name, reads: shaderReads(layer.source).length },
      ]),
  ),
  clips: project.arrangements.flatMap((entry) => entry.clips).length,
});

function deleted(
  { store, project }: Pick<ReturnType<typeof setup>, 'store' | 'project'>,
  doomed: Doomed,
  edit: Edit,
) {
  const before = project();
  const said = losses(before, doomed);
  expect(store.commit(edit).ok).toBe(true);
  const [was, is] = [counts(before), counts(project())];
  const went = {
    bindings: was.bindings.filter((binding) => !is.bindings.includes(binding)),
    reactions: was.reactions - is.reactions,
    lanes: was.lanes - is.lanes,
    seconds: was.seconds - is.seconds,
    layerMasks: was.layerMasks - is.layerMasks,
    shaders: [...was.shaders]
      .filter(([id, { reads }]) => reads > (is.shaders.get(id)?.reads ?? reads))
      .map(([, { name }]) => name),
    clips: was.clips - is.clips,
  };
  expect({
    ...said,
    bindings: said.bindings.map((binding) => binding.id),
    clips: said.clips.clips,
  }).toEqual(went);
  if (project() !== before) store.undo();
  expect(project()).toEqual(before);
  return { ...went, clips: said.clips };
}

describe('what a delete takes along', () => {
  it('a layer: the bindings on it, its source, its effects, and their masks', () => {
    const made = setup();
    const { layer, bound } = made;
    expect(
      deleted(made, { kind: 'layer', id: layer.id }, deleteLayer(layer.id)),
    ).toEqual({
      bindings: [
        bound.visible,
        bound.effect,
        bound.maskWidth,
        bound.maskInvert,
      ],
      reactions: 3,
      lanes: 3,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('a linked original: its own drivers, not its source’s, which its heir keeps', () => {
    const store = createProjectStore(linkedProject());
    const project = () => store.getState().project;
    const sceneId = project().scenes[0]!.id;
    const owned = [
      { owner: LINKED_SOURCE, key: 'speed' },
      { owner: LINKED_ORIGINAL, key: 'opacity' },
    ];
    owned.forEach((target, n) => {
      store.commit(
        addPoint(sceneId, target, {
          id: id(720 + n) as PointId,
          beat: 0,
          value: 0.5,
        }),
      );
      store.commit(
        addReaction(
          LINKED_ORIGINAL,
          newReaction(id(620 + n) as ReactionId, target, null),
        ),
      );
      store.commit({
        label: 'binding.add',
        change(draft) {
          draft.bindings.push(
            newBinding({
              id: id(820 + n) as BindingId,
              controller: KEYBOARD,
              control: { type: 'key', code: `Digit${String(n)}` },
              spec: targetSpec(project(), { kind: 'setting', ...target })!,
            }),
          );
        },
      });
    });
    expect(
      deleted(
        { store, project },
        { kind: 'layer', id: LINKED_ORIGINAL },
        deleteLayer(LINKED_ORIGINAL),
      ),
    ).toEqual({
      bindings: [id(821)],
      reactions: 1,
      lanes: 1,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('an effect: the bindings on it and on its mask', () => {
    const made = setup();
    const { bound } = made;
    expect(
      deleted(made, { kind: 'effect', id: EFFECT }, deleteEffect(EFFECT)),
    ).toEqual({
      bindings: [bound.effect, bound.maskWidth, bound.maskInvert],
      reactions: 2,
      lanes: 2,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('a removed mask: every binding on it', () => {
    const made = setup();
    const { bound } = made;
    expect(
      deleted(made, { kind: 'mask', id: MASK, to: null }, deleteMask(MASK)),
    ).toEqual({
      bindings: [bound.maskWidth, bound.maskInvert],
      reactions: 2,
      lanes: 2,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('a mask that changes kind: only what drove the old kind’s settings', () => {
    const made = setup();
    const { bound } = made;
    expect(
      deleted(
        made,
        { kind: 'mask', id: MASK, to: 'brightness' },
        setMaskKind(MASK, 'brightness'),
      ),
    ).toEqual({
      bindings: [bound.maskWidth],
      reactions: 1,
      lanes: 1,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('a mask set to the kind it has: nothing', () => {
    const made = setup();
    expect(
      deleted(
        made,
        { kind: 'mask', id: MASK, to: 'shape' },
        setMaskKind(MASK, 'shape'),
      ),
    ).toEqual({
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('a scene, a surface or an output: the clips that use it', () => {
    const made = setup();
    const { scene, surface, output, must } = made;
    must(addArrangement(ARRANGEMENT));
    let next = 0xf00;
    must(
      dropClips(
        ARRANGEMENT,
        {
          surfaces: [surface.id],
          scene: scene.id,
          start: 0,
        },
        () =>
          `00000000-0000-4000-8000-${(next += 1).toString(16).padStart(12, '0')}` as never,
      ),
    );
    const one = { clips: 1, arrangements: 1 };
    expect(
      deleted(made, { kind: 'scene', id: scene.id }, deleteScene(scene.id))
        .clips,
    ).toEqual(one);
    expect(
      deleted(
        made,
        { kind: 'surface', id: surface.id },
        deleteSurface(surface.id),
      ).clips,
    ).toEqual(one);
    expect(
      deleted(made, { kind: 'output', id: output.id }, deleteOutput(output.id))
        .clips,
    ).toEqual(one);
  });

  it('a scene: the bindings on its layers', () => {
    const made = setup();
    const { scene, bound } = made;
    expect(
      deleted(made, { kind: 'scene', id: scene.id }, deleteScene(scene.id)),
    ).toEqual({
      bindings: [
        bound.visible,
        bound.effect,
        bound.maskWidth,
        bound.maskInvert,
      ],
      reactions: 3,
      lanes: 3,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
    expect(
      deleted(made, { kind: 'scene', id: SCENE_2 }, deleteScene(SCENE_2)),
    ).toEqual({
      bindings: [bound.otherVisible],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
  });

  it('the last scene stays, and so do its bindings', () => {
    const made = setup();
    const { store, scene } = made;
    made.must(deleteScene(SCENE_2));
    expect(
      deleted(made, { kind: 'scene', id: scene.id }, deleteScene(scene.id)),
    ).toEqual({
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
    expect(store.getState().project.scenes).toHaveLength(1);
  });

  it('a surface, or its output: no binding', () => {
    const made = setup();
    const { surface, output } = made;
    const shows = {
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    };
    expect(
      deleted(
        made,
        { kind: 'surface', id: surface.id },
        deleteSurface(surface.id),
      ),
    ).toEqual(shows);
    expect(
      deleted(made, { kind: 'output', id: output.id }, deleteOutput(output.id)),
    ).toEqual(shows);
  });

  it('a show preset: the bindings that recall it', () => {
    const made = setup();
    expect(
      deleted(made, { kind: 'preset', id: PRESET }, deletePreset(PRESET)),
    ).toEqual({
      bindings: [made.bound.recall],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
    made.must(deletePreset(PRESET));
    expect(made.project().showPresets).toEqual([]);
  });

  it('a controller: its bindings, whatever they drive', () => {
    const made = setup();
    const { bound } = made;
    expect(
      deleted(made, { kind: 'controller', id: PAD }, deleteController(PAD)),
    ).toEqual({
      bindings: [bound.effect, bound.maskWidth, bound.recall],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
    made.must(deleteController(PAD));
    expect(made.project().controllers).toEqual([]);
  });

  it('an audio input: the reactions that listen to it', () => {
    const made = setup();
    expect(
      deleted(
        made,
        { kind: 'audio-input', id: INPUT },
        deleteAudioInput(INPUT),
      ),
    ).toEqual({
      bindings: [],
      reactions: 1,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
    made.must(deleteAudioInput(INPUT));
    expect(made.project().audioInputs.map((input) => input.id)).not.toContain(
      INPUT,
    );
  });

  it('an audio input the beat clock uses stays, with its reactions', () => {
    const made = setup();
    made.must(setBeatSource('audio', INPUT));
    expect(
      deleted(
        made,
        { kind: 'audio-input', id: INPUT },
        deleteAudioInput(INPUT),
      ),
    ).toEqual({
      bindings: [],
      reactions: 0,
      lanes: 0,
      seconds: 0,
      layerMasks: 0,
      shaders: [],
      clips: NO_CLIPS,
    });
    expect(made.project().audioInputs.map((input) => input.id)).toContain(
      INPUT,
    );
  });

  it('an audio input a Manual beat clock still names: its reactions go', () => {
    const made = setup();
    made.must({
      label: 'beat.source',
      change(project) {
        project.beatClock.input = INPUT;
      },
    });
    expect(
      losses(made.project(), { kind: 'audio-input', id: INPUT }).reactions,
    ).toBe(1);
  });

  it('something that is not there: nothing', () => {
    const made = setup();
    const gone = id(999);
    for (const doomed of [
      { kind: 'layer', id: gone as LayerId },
      { kind: 'effect', id: gone as EffectId },
      { kind: 'mask', id: gone as MaskId, to: null },
      { kind: 'scene', id: gone as SceneId },
    ] satisfies Doomed[]) {
      expect(losses(made.project(), doomed)).toEqual({
        bindings: [],
        reactions: 0,
        lanes: 0,
        seconds: 0,
        layerMasks: 0,
        shaders: [],
        clips: NO_CLIPS,
      });
    }
  });
});
