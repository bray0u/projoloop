import { describe, expect, it } from 'vitest';
import { addEffect, setEffectParameter } from './effect-edits';
import { addMask } from './mask-edits';
import { createNewProject } from './new-project';
import type { EffectId, MaskId, Project, SceneId } from './project';
import type { RenderContext } from './render-snapshot';
import { sequentialIds } from './test-ids';
import {
  createTrialMemo,
  pickTrial,
  trialContexts,
  trialKey,
  trialProject,
} from './trial';

const project = (): Project => createNewProject(sequentialIds());
const layerOf = (made: Project) => {
  const layer = made.scenes[0]?.layers[0];
  if (!layer) throw new Error('No layer.');
  return layer;
};
const TRIED = '00000000-0000-4000-8000-0000000000aa' as EffectId;

describe('trialProject', () => {
  it('is the project as the edit would leave it, the project itself unchanged', () => {
    const before = project();
    const layer = layerOf(before);
    const tried = trialProject(
      before,
      addEffect(layer.id, 'distort.glow', TRIED),
    );
    expect(layerOf(tried).effects.map((effect) => effect.id)).toEqual([TRIED]);
    expect(layerOf(before).effects).toEqual([]);
  });

  it('keeps the effect’s start: Hue shift comes with its Bar ramp', () => {
    const before = project();
    const ramps = sequentialIds(100);
    const tried = trialProject(
      before,
      addEffect(layerOf(before).id, 'color.hue-shift', TRIED, ramps),
    );
    expect(layerOf(tried).reactions).toHaveLength(1);
  });

  it('is the project itself when the edit would break it', () => {
    const before = project();
    const glow = trialProject(
      before,
      addEffect(layerOf(before).id, 'distort.glow', TRIED),
    );
    const broken = setEffectParameter(layerOf(glow).effects[0]!, 'radius', -5);
    expect(trialProject(glow, broken)).toBe(glow);
  });
});

describe('createTrialMemo', () => {
  it('makes each tried project once, again when the project or the edit changes', () => {
    const memo = createTrialMemo();
    const before = project();
    const edit = addEffect(layerOf(before).id, 'distort.glow', TRIED);
    const first = memo(before, edit);
    expect(memo(before, edit)).toBe(first);
    expect(memo(before, undefined)).toBe(before);
    const other = addEffect(layerOf(before).id, 'distort.blur', TRIED);
    expect(layerOf(memo(before, other)).effects[0]?.definitionId).toBe(
      'distort.blur',
    );
    const after = project();
    expect(memo(after, edit)).not.toBe(first);
  });
});

describe('pickTrial', () => {
  const effect = (n: number) =>
    `00000000-0000-4000-8000-0000000000b${String(n)}` as EffectId;
  const mask = (n: number) =>
    `00000000-0000-4000-8000-0000000000c${String(n)}` as MaskId;
  const FIRST = effect(1);
  const KEY = effect(2);
  const LAST = effect(3);
  const SCENE_KEY = effect(4);
  const SCENE_LAST = effect(5);
  const ON_EFFECT = mask(1);
  const ON_LAYER = mask(2);
  const OTHER = mask(3);

  function chained(): Project {
    let made = project();
    const layer = layerOf(made).id;
    const scene = made.scenes[0]!.id;
    for (const edit of [
      addEffect(layer, 'color.adjustment', FIRST),
      addEffect(layer, 'mask.chroma-key', KEY),
      addEffect(layer, 'distort.blur', LAST),
      addEffect(scene, 'mask.chroma-key', SCENE_KEY),
      addEffect(scene, 'distort.blur', SCENE_LAST),
      addMask(KEY, 'color-range', ON_EFFECT),
      addMask(layer, 'color-range', ON_LAYER),
      addMask(layer, 'brightness', OTHER),
    ]) {
      made = trialProject(made, edit);
    }
    return made;
  }
  const bypassed = (made: Project) => [
    ...layerOf(made)
      .effects.filter((effect) => effect.bypassed)
      .map((effect) => effect.id),
    ...made.scenes[0]!.effects.filter((effect) => effect.bypassed).map(
      (effect) => effect.id,
    ),
  ];
  const tried = (owner: string) => {
    const before = chained();
    const edit = pickTrial(before, owner);
    return edit && trialProject(before, edit);
  };

  it('turns off an effect, and the ones after it in its chain, for its own color', () => {
    expect(bypassed(tried(KEY)!)).toEqual([KEY, LAST]);
    expect(bypassed(tried(SCENE_KEY)!)).toEqual([SCENE_KEY, SCENE_LAST]);
  });

  it('turns off the effect a mask is on, and the ones after it, for the mask’s color', () => {
    expect(bypassed(tried(ON_EFFECT)!)).toEqual([KEY, LAST]);
  });

  it('leaves a layer’s mask out for its own color, keeping its other masks', () => {
    const picked = tried(ON_LAYER)!;
    expect(layerOf(picked).masks.map((mask) => mask.id)).toEqual([OTHER]);
    expect(bypassed(picked)).toEqual([]);
  });

  it('tries nothing for a color the picture does not run through', () => {
    const before = chained();
    expect(pickTrial(before, layerOf(before).source.id)).toBeUndefined();
    expect(pickTrial(before, 'gone')).toBeUndefined();
  });
});

describe('trialContexts', () => {
  const live = (id: string): RenderContext => ({
    key: id,
    sceneId: id as SceneId,
    at: { beatsPast: 0 },
  });

  it('puts the trial first, in place of a preview render nothing else shows', () => {
    const contexts = [live('s1'), live('s2')];
    expect(trialContexts(contexts, new Set(['s2']))).toEqual([
      { key: trialKey('s1'), sceneId: 's1', at: { beatsPast: 0 } },
      live('s2'),
    ]);
  });

  it('keeps the preview’s render when a surface shows it: the outputs never see a trial', () => {
    const contexts = [live('s1')];
    expect(trialContexts(contexts, new Set(['s1']))).toEqual([
      { key: trialKey('s1'), sceneId: 's1', at: { beatsPast: 0 } },
      live('s1'),
    ]);
  });

  it('takes the paused beat of the preview, in place of its own render', () => {
    const paused: RenderContext = {
      key: 's1#preview',
      sceneId: 's1' as SceneId,
      at: { beat: 3 },
    };
    expect(trialContexts([paused], new Set(['s1']))).toEqual([
      { key: trialKey('s1'), sceneId: 's1', at: { beat: 3 } },
    ]);
  });

  it('is nothing to try without a preview', () => {
    expect(trialContexts([], new Set())).toEqual([]);
  });
});
