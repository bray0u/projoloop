import type { Fit } from '../domain/project';
import type { PictureMix, PictureSlot } from './render-protocol';

interface Size {
  width: number;
  height: number;
}

export function pictureScale(
  fit: Fit,
  picture: Size,
  frame: Size,
): [x: number, y: number] {
  if (fit === 'stretch') return [1, 1];
  const ratio = picture.width / picture.height / (frame.width / frame.height);
  const wider = ratio > 1;
  if (fit === 'fill') return wider ? [ratio, 1] : [1, 1 / ratio];
  return wider ? [1, 1 / ratio] : [ratio, 1];
}

export interface SlotWeights {
  color: number;
  alpha: number;
}

const WHOLE: SlotWeights = { color: 1, alpha: 1 };
const NONE: SlotWeights = { color: 0, alpha: 0 };

export function mixWeights(mix: PictureMix): [SlotWeights, SlotWeights] {
  const weights: [SlotWeights, SlotWeights] = [NONE, NONE];
  const set = (slot: PictureSlot, value: SlotWeights) => {
    weights[slot] = value;
  };
  if ('show' in mix) {
    set(mix.show, WHOLE);
    return weights;
  }
  const { from, to, progress } = mix;
  if (mix.transition === 'crossfade') {
    set(from, { color: 1 - progress, alpha: 1 - progress });
    set(to, { color: progress, alpha: progress });
  } else if (progress < 0.5) {
    set(from, { color: 1 - 2 * progress, alpha: 1 });
  } else {
    set(to, { color: 2 * progress - 1, alpha: 1 });
  }
  return weights;
}

export const PICTURE_UNIFORM_FLOATS = 12;

export function packPictureUniforms(options: {
  fit: Fit;
  mirror: boolean;
  slots: [Size | undefined, Size | undefined];
  frame: Size;
  mix: PictureMix;
}): Float32Array<ArrayBuffer> {
  const { fit, mirror, slots, frame, mix } = options;
  const scale = (picture: Size | undefined) =>
    picture ? pictureScale(fit, picture, frame) : [1, 1];
  const [first, second] = mixWeights(mix);
  return new Float32Array([
    ...scale(slots[0]),
    ...scale(slots[1]),
    mirror ? 1 : 0,
    0,
    0,
    0,
    first.color,
    first.alpha,
    second.color,
    second.alpha,
  ]);
}
