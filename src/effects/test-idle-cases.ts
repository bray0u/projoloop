import adjustment from './color/adjustment';
import colorize from './color/colorize';
import curves from './color/curves';
import hueShift from './color/hue-shift';
import invert from './color/invert';
import levels from './color/levels';
import lut from './color/lut';
import posterize from './color/posterize';
import blur from './distort/blur';
import bulgePinch from './distort/bulge-pinch';
import displace from './distort/displace';
import glow from './distort/glow';
import pixelate from './distort/pixelate';
import ripple from './distort/ripple';
import sharpen from './distort/sharpen';
import twist from './distort/twist';
import type { EffectFile } from './format';
import blockGlitch from './glitch/block-glitch';
import rgbSplit from './glitch/rgb-split';
import scanLines from './glitch/scan-lines';
import sliceShift from './glitch/slice-shift';
import vhs from './glitch/vhs';
import chromaKey from './mask/chroma-key';
import cut from './mask/cut';
import vignette from './mask/vignette';
import blend from './mix/blend';
import channelCombine from './mix/channel-combine';
import crossfade from './mix/crossfade';
import lumaBlend from './mix/luma-blend';
import strobe from './time/strobe';
import cropPad from './transform/crop-pad';
import perspective from './transform/perspective';
import transform from './transform/transform';

export interface IdleCase {
  effect: EffectFile;
  values: Readonly<Record<string, number>>;
}

const IDLE: readonly [EffectFile, ...Record<string, number>[]][] = [
  [adjustment, {}, { brightness: 0.5, amount: 0 }],
  [colorize, { strength: 0 }],
  [curves, { amount: 0 }],
  [hueShift, {}, { hue: 90, amount: 0 }],
  [invert, { amount: 0 }],
  [levels, { 'input-black': 0 }, { midtone: 2, amount: 0 }],
  [lut, { strength: 0 }],
  [posterize, { amount: 0 }],
  [blur, { amount: 0 }, { radius: 0 }],
  [bulgePinch, { strength: 0 }],
  [displace, { horizontal: 0, vertical: 0 }],
  [glow, { intensity: 0 }],
  [pixelate, { amount: 0 }],
  [ripple, { amplitude: 0 }],
  [sharpen, { amount: 0 }],
  [twist, { angle: 0 }],
  [blockGlitch, { share: 0 }],
  [rgbSplit, { amount: 0 }, { distance: 0 }],
  [scanLines, { darkness: 0 }],
  [sliceShift, { share: 0 }, { shift: 0 }],
  [vhs, { amount: 0 }],
  [chromaKey, { amount: 0 }],
  [cut, { amount: 0 }],
  [vignette, { amount: 0 }],
  [blend, { amount: 0 }],
  [channelCombine, { amount: 0 }],
  [crossfade, { mix: 0 }],
  [lumaBlend, { amount: 0 }],
  [strobe, { amount: 0 }],
  [cropPad, { left: 0, right: 0, top: 0, bottom: 0 }],
  [perspective, { 'top-left-x': 0, 'bottom-right-x': 1 }],
  [transform, {}, { 'anchor-x': 0.2, 'anchor-y': 0.9 }],
];

export const IDLE_CASES: readonly IdleCase[] = IDLE.flatMap(
  ([effect, ...values]) => values.map((one) => ({ effect, values: one })),
);

export function shownFields({
  effect,
  values,
}: IdleCase): [label: string, shown: string][] {
  return Object.entries(values).map(([key, value]) => {
    const setting = effect.settings.find((one) => one.key === key);
    if (setting?.kind !== 'number') {
      throw new Error(`${effect.id} has no number setting ${key}.`);
    }
    const shown = setting.show === 'percent' ? value * 100 : value;
    return [setting.label, String(Number(shown.toFixed(4)))];
  });
}
