import type { SettingValue } from '../effects/format';
import { parseEffectPreset, type EffectPreset } from './presets';

type Values = Record<string, SettingValue>;

const TABLE: Record<string, Record<string, Values>> = {
  'transform.transform': {
    'Center Zoom': { scale: 1.2, edge: 'clamp' },
    'Quarter Turn': { rotation: 90, edge: 'transparent' },
  },
  'transform.mirror': {
    'Horizontal Reflection': { axis: 'horizontal' },
    'Four-Way Mirror': { axis: 'both' },
  },
  'transform.tile': {
    'Four Tiles': { 'count-x': 2, 'count-y': 2 },
    'Mirrored Grid': { 'count-x': 4, 'count-y': 4, mirror: true },
  },
  'transform.kaleidoscope': {
    Sixfold: { segments: 6 },
    Twelvefold: { segments: 12, rotation: 15, scale: 1.1 },
  },
  'color.adjustment': {
    Punch: { brightness: 0.1, contrast: 0.4, saturation: 0.3 },
    Washed: { brightness: 0.2, contrast: -0.4, saturation: -0.5 },
  },
  'color.colorize': {
    'Warm Sepia': { hue: 29, saturation: 0.72, strength: 0.7 },
    'Cool Monochrome': { hue: 218, saturation: 0.57, strength: 0.85 },
  },
  'distort.blur': {
    'Soft Focus': { radius: 0.03 },
    'Strong Blur': { radius: 0.1 },
  },
  'distort.glow': {
    'Soft Bloom': {
      threshold: 0.7,
      softness: 0.25,
      radius: 0.06,
      intensity: 0.35,
    },
    'Bright Glow': {
      threshold: 0.45,
      softness: 0.15,
      radius: 0.03,
      intensity: 0.8,
      original: 0.7,
    },
  },
  'distort.pixelate': {
    'Fine Mosaic': { size: 0.015 },
    'Chunky Blocks': { size: 0.08 },
  },
  'distort.ripple': {
    'Gentle Rings': { amplitude: 0.02, frequency: 6, radius: 0.7 },
    'Fast Waves': { amplitude: 0.05, frequency: 12, radius: 1 },
  },
  'mask.chroma-key': {
    'Green Screen': {
      'key-color': [0, 1, 0],
      similarity: 0.4,
      softness: 0.15,
      spill: 0.5,
    },
    'Blue Screen': {
      'key-color': [0, 0, 1],
      similarity: 0.4,
      softness: 0.15,
      spill: 0.5,
    },
  },
  'time.trails': {
    'Short Trails': { decay: 0.95, blend: 'add' },
    'Long Trails': { decay: 0.5, blend: 'screen' },
  },
  'time.feedback': {
    'Expanding Echo': {
      amount: 0.75,
      scale: 3.28,
      decay: 0.8,
      blend: 'screen',
    },
    'Rotating Tunnel': {
      amount: 0.82,
      scale: 0.25,
      rotation: 120,
      decay: 0.85,
      blend: 'normal',
    },
  },
  'glitch.block-glitch': {
    'Light Damage': { blocks: 16, share: 0.1, shift: 0.05, color: 0.3 },
    'Heavy Damage': { blocks: 24, share: 0.5, shift: 0.4, color: 1 },
  },
  'glitch.rgb-split': {
    'Thin Fringe': { distance: 0.004 },
    'Wide Split': { distance: 0.03, angle: 30 },
  },
  'glitch.scan-lines': {
    'Fine CRT': { lines: 480, darkness: 0.35, thickness: 0.5 },
    'Coarse Lines': { lines: 120, darkness: 0.7, thickness: 0.4 },
  },
  'glitch.slice-shift': {
    Tear: { direction: 'horizontal', slices: 24, shift: 0.05, share: 0.3 },
    Shredded: { direction: 'vertical', slices: 48, shift: 0.3, share: 0.7 },
  },
  'glitch.vhs': {
    'Worn Tape': {
      'color-bleed': 0.4,
      wobble: 0.2,
      tracking: 0.3,
      noise: 0.2,
      'scan-lines': 0.3,
    },
    'Chewed Tape': {
      'color-bleed': 0.8,
      wobble: 0.7,
      tracking: 1,
      noise: 0.6,
      'scan-lines': 0.5,
    },
  },
  'glitch.datamosh': {
    'Slow Melt': { push: 1, blocks: 0.03, refresh: 0 },
    'Heavy Smear': { push: 2.5, blocks: 0.08, refresh: 0.05 },
  },
  'emit.particles': {
    Fireworks: {
      amount: 4,
      motion: 'rise',
      'speed-heights-per-second': 0.6,
      spread: 15,
      drag: 0.8,
      turbulence: 0,
      'gravity-heights-per-second-squared': 0.3,
      shape: 'spark',
      'core-radius-heights': 0.004,
      streak: 0.3,
      life: 1.2,
      end: 'bursts',
      pieces: 40,
      'pieces-speed-heights-per-second': 0.5,
      'pieces-life': 1.2,
      'pieces-size': 0.6,
    },
    Flock: {
      amount: 150,
      born: 'everywhere',
      motion: 'flock',
      'speed-heights-per-second': 0.25,
      turbulence: 0.1,
      edge: 'wrap',
      'core-radius-heights': 0.004,
      'glow-core-sizes': 2,
      streak: 0.4,
      life: 8,
    },
    Starfield: {
      amount: 300,
      born: 'everywhere',
      motion: 'toward',
      'speed-heights-per-second': 0.4,
      spread: 0,
      drag: 0,
      turbulence: 0,
      'core-radius-heights': 0.0025,
      'glow-core-sizes': 2,
      streak: 0.15,
      color: 'hue',
      saturation: 0,
      life: 3,
    },
    Embers: {
      amount: 200,
      motion: 'rise',
      'speed-heights-per-second': 0.12,
      spread: 30,
      turbulence: 0.6,
      'core-radius-heights': 0.0035,
      color: 'hue',
      hue: 35,
      saturation: 0.9,
      life: 3,
      'end-size': 0.3,
      'color-change': 0.8,
      'end-hue': 10,
      'glow-core-sizes': 4,
    },
    Snow: {
      amount: 200,
      born: 'everywhere',
      motion: 'fall',
      'speed-heights-per-second': 0.15,
      spread: 15,
      drag: 0,
      turbulence: 0.25,
      'glow-core-sizes': 1,
      brightness: 1,
      color: 'hue',
      saturation: 0,
      life: 6,
      'core-radius-heights': 0.004,
      variation: 0.6,
    },
    'Edge Sparks': {
      amount: 600,
      born: 'edges',
      motion: 'slide',
      'speed-heights-per-second': 0.3,
      turbulence: 0.1,
      shape: 'spark',
      streak: 0.25,
      life: 1.2,
      brightness: 2,
    },
    Vortex: {
      amount: 250,
      born: 'everywhere',
      motion: 'follow',
      pull: 3,
      spin: 6,
      'speed-heights-per-second': 0.2,
      drag: 0.5,
      turbulence: 0.1,
      streak: 0.2,
      life: 3,
      brightness: 1,
    },
    Fountain: {
      amount: 250,
      motion: 'angle',
      spread: 12,
      'speed-heights-per-second': 1,
      drag: 0.2,
      turbulence: 0.05,
      'gravity-heights-per-second-squared': 1.2,
      'core-radius-heights': 0.0025,
      streak: 0.35,
      life: 2.5,
    },
    'Beat Burst': {
      amount: 30,
      burst: 400,
      motion: 'burst',
      'speed-heights-per-second': 0.5,
      drag: 2,
      turbulence: 0.2,
      life: 1.2,
      'end-size': 0.3,
    },
  },
};

export const BUILT_IN_ENTRIES = Object.entries(TABLE).flatMap(
  ([effect, presets]) =>
    Object.entries(presets).map(([name, values]) => ({
      effect,
      version: 0,
      name,
      values,
    })),
);

export const BUILT_IN_PRESETS: readonly EffectPreset[] =
  BUILT_IN_ENTRIES.flatMap((entry) => {
    const preset = parseEffectPreset(entry, false);
    return preset ? [preset] : [];
  });
