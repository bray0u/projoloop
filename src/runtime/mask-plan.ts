import { MASK_WAYS } from '../domain/mask-ways';
import type { LayerId, Mask } from '../domain/project';
import { maskNumbers } from '../masks/format';
import { maskFile } from '../masks/format/registry';

interface Extent {
  width: number;
  height: number;
}

export const BLUR_REACH = 0.08;
export const BLUR_TAPS = 8;

export interface MaskDraw {
  index: number;
  definition: string;
  uniforms: Float32Array<ArrayBuffer>;
  remembers?: { holdSeconds: number };
  second?: LayerId;
  blur:
    | { across: Float32Array<ArrayBuffer>; down: Float32Array<ArrayBuffer> }
    | undefined;
  combine: Float32Array<ArrayBuffer>;
}

export interface MaskStack {
  draws: MaskDraw[];
  levels: Float32Array<ArrayBuffer>;
}

function blurSteps(
  feather: number,
  { width, height }: Extent,
): MaskDraw['blur'] {
  if (feather <= 0) return undefined;
  const step = (feather * BLUR_REACH) / BLUR_TAPS;
  return {
    across: new Float32Array([(step * height) / width, 0, 0, 0]),
    down: new Float32Array([0, step, 0, 0]),
  };
}

function maskDraw(
  mask: Mask,
  index: number,
  first: boolean,
  extent: Extent,
): MaskDraw | undefined {
  const file = maskFile(mask.definitionId);
  if (!file) return undefined;
  return {
    index,
    definition: file.id,
    uniforms: maskNumbers(file, mask.parameters, mask.feather),
    ...(file.remembers && {
      remembers: { holdSeconds: file.remembers.holdSeconds(mask.parameters) },
    }),
    ...(mask.second && { second: mask.second }),
    blur: file.feather === 'blur' ? blurSteps(mask.feather, extent) : undefined,
    combine: new Float32Array([
      Number(mask.invert),
      mask.strength,
      MASK_WAYS.indexOf(mask.way),
      Number(first),
    ]),
  };
}

function draws(mask: Mask): boolean {
  const file = maskFile(mask.definitionId);
  return file !== undefined && (!file.second || mask.second !== undefined);
}

function changing(masks: readonly Mask[]): { mask: Mask; index: number }[] {
  const kept = masks
    .map((mask, index) => ({ mask, index }))
    .filter(({ mask }) => mask.strength > 0 && draws(mask));
  const start = kept.findIndex(({ mask }) => mask.way !== 'add');
  return start < 0 ? [] : kept.slice(start);
}

export function maskStack(
  masks: readonly Mask[],
  extent: Extent,
): MaskStack | undefined {
  const kept = changing(masks);
  const draws = kept.flatMap(
    ({ mask, index }, place) =>
      maskDraw(mask, index, place === 0, extent) ?? [],
  );
  const [only] = kept;
  if (!only || draws.length === 0) return undefined;
  if (draws.length > 1) {
    return { draws, levels: new Float32Array([0, 1, 0, 0]) };
  }
  const { mask } = only;
  const inverse = mask.way === 'subtract' || mask.way === 'exclude';
  const invert = mask.invert !== inverse;
  return {
    draws,
    levels: new Float32Array([Number(invert), mask.strength, 0, 0]),
  };
}
