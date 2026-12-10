import { describe, expect, it } from 'vitest';
import type { EffectId, LayerId } from '../domain/project';
import {
  fitting,
  groupKey,
  masked,
  ownGroupKey,
  frameSteps,
  sceneFrame,
  onceEach,
  sameNumbers,
  plannedIds,
  plannedMasks,
  softens,
  staleIds,
  statusOf,
  type FrameStep,
} from './frame-plan';
import type { MaskDraw, MaskStack } from './mask-plan';
import type { LayerPass, RenderPlan } from './render-plan';
import type { RenderStatus } from './render-protocol';

const targetOf = (step: FrameStep) =>
  'target' in step ? step.target : undefined;

const id = (name: string) => name as LayerId;

const pass = (name: string, effects: string[] = []): LayerPass => ({
  layerId: id(name),
  opacity: 1,
  blend: 'normal',
  source: { kind: 'generated.gradient', uniforms: new Float32Array(1) },
  effects: effects.map((effect) => ({
    effectId: effect as EffectId,
    kind: 'plain',
    definition: 'color.adjustment',
    uniforms: new Float32Array(1),
  })),
});

const plan = (...names: string[]): RenderPlan => ({
  extent: { width: 1920, height: 1080 },
  layers: names.map((name) => pass(name)),
});

describe('frameSteps', () => {
  it('clears the scene and presents it when no layer renders', () => {
    expect(frameSteps(plan())).toEqual([
      { target: 'sceneA', load: 'clear', draw: undefined },
      { target: 'canvas', load: 'clear', draw: 'present', input: 'sceneA' },
    ]);
  });

  it('draws each layer into the layer texture, then blends it with the scene so far into the other scene texture', () => {
    expect(frameSteps(plan('a'))).toEqual([
      { target: 'sceneA', load: 'clear', draw: undefined },
      { target: 'layerA', load: 'clear', draw: 'source', layerId: 'a' },
      {
        target: 'sceneB',
        load: 'clear',
        draw: 'composite',
        input: 'layerA',
        backdrop: 'sceneA',
        layerId: 'a',
      },
      { target: 'canvas', load: 'clear', draw: 'present', input: 'sceneB' },
    ]);
  });

  it('goes through the layers bottom to top, swapping scene textures, and presents the last result', () => {
    const steps = frameSteps(plan('bottom', 'top'));
    expect(steps.map((step) => [step.draw, targetOf(step)])).toEqual([
      [undefined, 'sceneA'],
      ['source', 'layerA'],
      ['composite', 'sceneB'],
      ['source', 'layerA'],
      ['composite', 'sceneA'],
      ['present', 'canvas'],
    ]);
    expect(steps.at(-1)).toMatchObject({ input: 'sceneA' });
    expect(
      steps.flatMap((step) => ('layerId' in step ? [step.layerId] : [])),
    ).toEqual(['bottom', 'bottom', 'top', 'top']);
  });
});

describe('a layer covered by an opaque one', () => {
  it('draws nothing of the layers under the covering one', () => {
    const steps = frameSteps(plan('bottom', 'middle', 'top'), id('middle'));
    expect(steps.map((step) => [step.draw, targetOf(step)])).toEqual([
      [undefined, 'sceneA'],
      ['source', 'layerA'],
      ['composite', 'sceneB'],
      ['source', 'layerA'],
      ['composite', 'sceneA'],
      ['present', 'canvas'],
    ]);
    expect(
      steps.flatMap((step) => ('layerId' in step ? [step.layerId] : [])),
    ).toEqual(['middle', 'middle', 'top', 'top']);
  });

  it('keeps the feed of a covered layer another reads, and drops only its blend', () => {
    const steps = frameSteps(
      { ...plan('read', 'top'), feeds: [id('read')] },
      id('top'),
    );
    expect(steps.map((step) => [step.draw, targetOf(step)])).toEqual([
      [undefined, 'sceneA'],
      ['source', 'layerA'],
      ['copy', 'feed0'],
      ['source', 'layerA'],
      ['composite', 'sceneB'],
      ['present', 'canvas'],
    ]);
  });

  it('draws every layer when the covering one is not in the plan', () => {
    expect(frameSteps(plan('a', 'b'), id('gone'))).toEqual(
      frameSteps(plan('a', 'b')),
    );
  });

  it('presents the scene the covering layer was blended into', () => {
    expect(sceneFrame(plan('a', 'b'), id('b')).result).toBe('sceneB');
  });
});

describe('the scene effect chain', () => {
  const chained = (...effects: string[]): RenderPlan => ({
    ...plan('a'),
    sceneEffects: pass('scene', effects).effects,
  });

  it('copies the layers mixed into a layer texture, runs the chain, and copies the result back before presenting', () => {
    const steps = frameSteps(chained('glow', 'tint'));
    expect(steps.slice(3)).toEqual([
      { target: 'layerA', load: 'clear', draw: 'copy', input: 'sceneB' },
      {
        target: 'layerB',
        load: 'clear',
        draw: 'effect',
        input: 'layerA',
        effectId: 'glow',
      },
      {
        target: 'layerA',
        load: 'clear',
        draw: 'effect',
        input: 'layerB',
        effectId: 'tint',
      },
      { target: 'sceneB', load: 'clear', draw: 'copy', input: 'layerA' },
      { target: 'canvas', load: 'clear', draw: 'present', input: 'sceneB' },
    ]);
  });

  it('adds no step without a chain', () => {
    expect(frameSteps({ ...plan('a'), sceneEffects: [] })).toEqual(
      frameSteps(plan('a')),
    );
  });

  it('counts the scene’s effects among the plan’s', () => {
    expect(plannedIds(chained('glow')).effects).toEqual(['glow']);
  });
});

describe('staleIds', () => {
  it('names the known IDs the plan no longer has', () => {
    expect(staleIds(['a', 'b', 'c'], ['b'])).toEqual(['a', 'c']);
  });

  it('names none when the plan still has them all', () => {
    expect(staleIds(['a'], ['a', 'b'])).toEqual([]);
    expect(staleIds([], ['a'])).toEqual([]);
  });

  it('reads the known IDs from any iterable, such as map keys', () => {
    const known = new Map([['a', 1]]);
    expect(staleIds(known.keys(), [])).toEqual(['a']);
  });
});

describe('plannedIds', () => {
  it('lists the layers and the effects that render', () => {
    const twoLayers: RenderPlan = {
      ...plan(),
      layers: [pass('a', ['e1', 'e2']), pass('b', ['e3'])],
    };
    expect(plannedIds(twoLayers)).toEqual({
      layers: ['a', 'b'],
      effects: ['e1', 'e2', 'e3'],
    });
  });
});

describe('frameSteps with effects', () => {
  it('runs each effect from one layer texture into the other, then composites the last result', () => {
    const steps = frameSteps({
      ...plan(),
      layers: [pass('a', ['e1', 'e2', 'e3'])],
    });
    expect(steps.slice(1, -1)).toEqual([
      { target: 'layerA', load: 'clear', draw: 'source', layerId: 'a' },
      {
        target: 'layerB',
        load: 'clear',
        draw: 'effect',
        input: 'layerA',
        effectId: 'e1',
      },
      {
        target: 'layerA',
        load: 'clear',
        draw: 'effect',
        input: 'layerB',
        effectId: 'e2',
      },
      {
        target: 'layerB',
        load: 'clear',
        draw: 'effect',
        input: 'layerA',
        effectId: 'e3',
      },
      {
        target: 'sceneB',
        load: 'clear',
        draw: 'composite',
        input: 'layerB',
        backdrop: 'sceneA',
        layerId: 'a',
      },
    ]);
  });

  it('starts each layer from the first layer texture again', () => {
    const steps = frameSteps({
      ...plan(),
      layers: [pass('a', ['e1']), pass('b')],
    });
    expect(
      steps
        .slice(1, -1)
        .map((step) => [
          step.draw,
          targetOf(step),
          'input' in step ? step.input : undefined,
        ]),
    ).toEqual([
      ['source', 'layerA', undefined],
      ['effect', 'layerB', 'layerA'],
      ['composite', 'sceneB', 'layerB'],
      ['source', 'layerA', undefined],
      ['composite', 'sceneA', 'layerA'],
    ]);
  });
});

const maskDraw = (blurred: boolean, index = 0): MaskDraw => ({
  index,
  definition: 'shape',
  uniforms: new Float32Array(8),
  blur: blurred
    ? { across: new Float32Array(4), down: new Float32Array(4) }
    : undefined,
  combine: new Float32Array(4),
});

const stackOf = (...blurred: boolean[]): MaskStack => ({
  draws: blurred.map((each, index) => maskDraw(each, index)),
  levels: new Float32Array(4),
});

const drawnSteps = (only: LayerPass) =>
  frameSteps({ ...plan(), layers: [only] })
    .slice(1, -1)
    .map((step) => {
      const read =
        step.draw === 'mix'
          ? `${step.input}+${step.result}+${step.mask}`
          : step.draw === 'cut'
            ? `${step.input}+${step.mask}`
            : step.draw === 'combine'
              ? `${step.mask}+${step.soFar}`
              : 'input' in step
                ? step.input
                : '';
      return `${String(step.draw)} ${read} > ${String(targetOf(step))}`.replace(
        '  ',
        ' ',
      );
    });

describe('a masked effect', () => {
  const mask = (blurred: boolean): MaskStack => stackOf(blurred);
  const layer = (...masks: (boolean | null)[]): LayerPass => {
    const base = pass(
      'a',
      masks.map((_, index) => `e${String(index + 1)}`),
    );
    return {
      ...base,
      effects: base.effects.map((effect, index) => {
        const blurred = masks[index];
        return blurred === null || blurred === undefined
          ? effect
          : { ...effect, masks: mask(blurred) };
      }),
    };
  };
  const drawn = drawnSteps;

  it('draws its mask from its input, then mixes input and result into the third texture', () => {
    expect(drawn(layer(false))).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'mask layerA > mask',
      'mix layerA+layerB+mask > layerC',
      'composite layerC > sceneB',
    ]);
  });

  it('blurs its mask in two draws when its Feather asks, and mixes by the blurred one', () => {
    expect(drawn(layer(true))).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'mask layerA > mask',
      'blur mask > blurA',
      'blur blurA > blurB',
      'mix layerA+layerB+blurB > layerC',
      'composite layerC > sceneB',
    ]);
  });

  it('never writes a texture a draw reads, along a chain of masked and plain effects', () => {
    const steps = drawn(layer(false, null, true, false, null));
    expect(steps).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'mask layerA > mask',
      'mix layerA+layerB+mask > layerC',
      'effect layerC > layerA',
      'effect layerA > layerB',
      'mask layerA > mask',
      'blur mask > blurA',
      'blur blurA > blurB',
      'mix layerA+layerB+blurB > layerC',
      'effect layerC > layerA',
      'mask layerC > mask',
      'mix layerC+layerA+mask > layerB',
      'effect layerB > layerA',
      'composite layerA > sceneB',
    ]);
    for (const step of steps) {
      const [reads = '', target = ''] = step.split(' > ');
      expect((reads.split(' ')[1] ?? '').split('+')).not.toContain(target);
    }
  });

  it('adds no step to an effect with no mask', () => {
    expect(drawn(layer(null, null))).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'effect layerB > layerA',
      'composite layerA > sceneB',
    ]);
  });

  it('tells a plan with a mask from one without', () => {
    expect(masked({ ...plan(), layers: [layer(null), layer(false)] })).toBe(
      true,
    );
    expect(masked({ ...plan(), layers: [layer(null, null)] })).toBe(false);
    expect(masked(plan('a'))).toBe(false);
    expect(
      masked({
        ...plan(),
        layers: [{ ...pass('a', []), masks: stackOf(false) }],
      }),
    ).toBe(true);
  });

  it('tells a plan with a soft effect from one without', () => {
    const plainOne = pass('a', ['blur']);
    const [blur] = plainOne.effects;
    if (blur?.kind !== 'plain') throw new Error('A plain effect.');
    const pyramid = { shrinks: 1, width: 2.5, reach: 8 };
    expect(
      softens({
        ...plan(),
        layers: [{ ...plainOne, effects: [{ ...blur, soft: pyramid }] }],
      }),
    ).toBe(true);
    expect(softens({ ...plan(), layers: [plainOne] })).toBe(false);
    expect(softens(plan('a'))).toBe(false);
  });

  it('combines several masks, each into the other result texture, then mixes by the last', () => {
    const only = pass('a', ['e1']);
    const effect = { ...only.effects[0]!, masks: stackOf(false, true, false) };
    expect(drawn({ ...only, effects: [effect] })).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'mask layerA > mask',
      'combine mask+combinedB > combinedA',
      'mask layerA > mask',
      'blur mask > blurA',
      'blur blurA > blurB',
      'combine blurB+combinedA > combinedB',
      'mask layerA > mask',
      'combine mask+combinedB > combinedA',
      'mix layerA+layerB+combinedA > layerC',
      'composite layerC > sceneB',
    ]);
  });

  it('names its masks by their effect and their place, the mix by the last', () => {
    const only = pass('a', ['e1']);
    const effect = { ...only.effects[0]!, masks: stackOf(false, false) };
    const owners = frameSteps({
      ...plan(),
      layers: [{ ...only, effects: [effect] }],
    }).flatMap((step) =>
      'owner' in step
        ? [`${step.draw}:${step.owner}#${String(step.index)}`]
        : [],
    );
    expect(owners).toEqual([
      'mask:e1#0',
      'combine:e1#0',
      'mask:e1#1',
      'combine:e1#1',
      'mix:e1#1',
    ]);
  });
});

describe('a masked layer', () => {
  it('draws its masks from its picture after its effects, then cuts it into the other texture', () => {
    const only = { ...pass('a', ['e1']), masks: stackOf(false) };
    expect(drawnSteps(only)).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'mask layerB > mask',
      'cut layerB+mask > layerA',
      'composite layerA > sceneB',
    ]);
  });

  it('cuts after a masked effect from the third texture, and combines several', () => {
    const base = pass('a', ['e1']);
    const only: LayerPass = {
      ...base,
      effects: [{ ...base.effects[0]!, masks: stackOf(false) }],
      masks: stackOf(false, false),
    };
    expect(drawnSteps(only)).toEqual([
      'source > layerA',
      'effect layerA > layerB',
      'mask layerA > mask',
      'mix layerA+layerB+mask > layerC',
      'mask layerC > mask',
      'combine mask+combinedB > combinedA',
      'mask layerC > mask',
      'combine mask+combinedA > combinedB',
      'cut layerC+combinedB > layerA',
      'composite layerA > sceneB',
    ]);
  });

  it('names its masks by the layer and their place, the cut by the last', () => {
    const only = { ...pass('a'), masks: stackOf(false, false) };
    const owners = frameSteps({ ...plan(), layers: [only] }).flatMap((step) =>
      'owner' in step
        ? [`${step.draw}:${step.owner}#${String(step.index)}`]
        : [],
    );
    expect(owners).toEqual([
      'mask:a#0',
      'combine:a#0',
      'mask:a#1',
      'combine:a#1',
      'cut:a#1',
    ]);
  });

  it('lists the masks a plan draws and whose they are', () => {
    const base = pass('a', ['e1']);
    const only: LayerPass = {
      ...base,
      effects: [{ ...base.effects[0]!, masks: stackOf(false) }],
      masks: stackOf(false, false),
    };
    expect(plannedMasks({ ...plan(), layers: [only] })).toEqual({
      masks: ['e1#0', 'a#0', 'a#1'],
      owners: ['e1', 'a'],
    });
  });
});

describe('ownGroupKey', () => {
  it('names the uniforms a step draws with: its pass and its owner', () => {
    const steps = frameSteps({ ...plan(), layers: [pass('a', ['e1'])] });
    const keys = steps.flatMap((step) =>
      step.draw === 'source' ||
      step.draw === 'effect' ||
      step.draw === 'composite'
        ? [ownGroupKey(step)]
        : [],
    );
    expect(keys).toEqual(['source/a', 'effect/e1', 'composite/a']);
  });

  it('matches the key the resources are stored under', () => {
    expect(groupKey('composite', 'a')).toBe('composite/a');
  });
});

describe('fitting', () => {
  const extent = { width: 1920, height: 1080 };
  const current = { extent, name: 'textures' };

  it('keeps what was made for the same width and height', () => {
    expect(fitting(current, { ...extent })).toBe(current);
  });

  it('keeps nothing made for another width or height', () => {
    expect(fitting(current, { ...extent, width: 1280 })).toBeUndefined();
    expect(fitting(current, { ...extent, height: 720 })).toBeUndefined();
  });

  it('keeps nothing when there is nothing yet', () => {
    expect(fitting(undefined, extent)).toBeUndefined();
  });
});

describe('sameNumbers', () => {
  it('is true only when every number matches', () => {
    const numbers = new Float32Array([1, 2, 3]);
    expect(sameNumbers(numbers, new Float32Array([1, 2, 3]))).toBe(true);
    expect(sameNumbers(numbers, new Float32Array([1, 2, 4]))).toBe(false);
    expect(sameNumbers(numbers, new Float32Array([0, 2, 3]))).toBe(false);
  });

  it('is false when nothing was written before', () => {
    expect(sameNumbers(new Float32Array([1]), undefined)).toBe(false);
    expect(sameNumbers(new Float32Array([]), undefined)).toBe(false);
  });
});

describe('statusOf', () => {
  it('is ready when the frame raised no error', () => {
    expect(statusOf(null)).toEqual({ state: 'ready' });
  });

  it('is failed, with the reason, when it did', () => {
    expect(statusOf({ message: 'bad bind group' })).toEqual({
      state: 'failed',
      detail: 'bad bind group',
    });
  });
});

describe('onceEach', () => {
  it('passes a status on once, not on every frame', () => {
    const heard: RenderStatus[] = [];
    const say = onceEach((status) => heard.push(status));
    say({ state: 'ready' });
    say({ state: 'ready' });
    say({ state: 'failed', detail: 'a' });
    say({ state: 'failed', detail: 'a' });
    say({ state: 'failed', detail: 'b' });
    say({ state: 'ready' });
    expect(heard).toEqual([
      { state: 'ready' },
      { state: 'failed', detail: 'a' },
      { state: 'failed', detail: 'b' },
      { state: 'ready' },
    ]);
  });
});

describe('sceneFrame', () => {
  const planOf = (layers: LayerPass[]): RenderPlan => ({
    extent: { width: 4, height: 4 },
    layers,
  });

  it('renders the scene without presenting, and says which texture holds it', () => {
    const one = sceneFrame(planOf([pass('a')]));
    expect(one.steps.some((step) => targetOf(step) === 'canvas')).toBe(false);
    expect(one.steps).toEqual(frameSteps(planOf([pass('a')])).slice(0, -1));
    expect(one.result).toBe('sceneB');
    expect(sceneFrame(planOf([pass('a'), pass('b')])).result).toBe('sceneA');
  });

  it('holds the cleared scene when there are no layers', () => {
    expect(sceneFrame(planOf([]))).toEqual({
      steps: [{ target: 'sceneA', load: 'clear', draw: undefined }],
      result: 'sceneA',
    });
  });
});

describe('an emitter', () => {
  const emitter = (name: string, masks?: MaskStack) => ({
    effectId: name as EffectId,
    kind: 'emitter' as const,
    definition: 'emit.particles',
    signature: 'same',
    parameters: {},
    ...(masks && { masks }),
  });
  const layer = (...effects: LayerPass['effects']): LayerPass => ({
    ...pass('a'),
    effects,
  });

  it('draws over its input into the other layer texture, like a plain effect', () => {
    expect(drawnSteps(layer(emitter('e1'), emitter('e2')))).toEqual([
      'source > layerA',
      'emit layerA > layerB',
      'emit layerB > layerA',
      'composite layerA > sceneB',
    ]);
  });

  it('draws its masks first, from its input, and mixes nothing: they only say where particles are born', () => {
    const steps = frameSteps({
      ...plan(),
      layers: [layer(emitter('e1', stackOf(true, false)))],
    }).slice(1, -1);
    expect(steps.map((step) => step.draw)).toEqual([
      'source',
      'mask',
      'blur',
      'blur',
      'combine',
      'mask',
      'combine',
      'emit',
      'composite',
    ]);
    expect(steps[7]).toEqual({
      target: 'layerB',
      load: 'clear',
      draw: 'emit',
      input: 'layerA',
      effectId: 'e1',
      masks: { owner: 'e1', index: 1, read: 'combinedB' },
    });
  });

  it('reads one mask as drawn; a masked effect after it still mixes', () => {
    const masked1 = {
      ...pass('a', ['p1']).effects[0]!,
      masks: stackOf(false),
    };
    expect(drawnSteps(layer(emitter('e1', stackOf(false)), masked1))).toEqual([
      'source > layerA',
      'mask layerA > mask',
      'emit layerA > layerB',
      'effect layerB > layerA',
      'mask layerB > mask',
      'mix layerB+layerA+mask > layerC',
      'composite layerC > sceneB',
    ]);
  });
});
