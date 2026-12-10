import { describe, expect, it } from 'vitest';
import { HISTORY_SHADER } from './shaders';

describe('the history shader', () => {
  it('bounds every frame it feeds back, since Add grows by its input each frame', () => {
    const fragment = HISTORY_SHADER.slice(HISTORY_SHADER.indexOf('@fragment'));
    const returned = [...fragment.matchAll(/return (.*);/g)].map(
      ([, value]) => value,
    );
    expect(returned).toEqual([
      'bounded(moshed(frame.position.xy, input))',
      'mix(input, textureLoad(past, pixel, 0), history.hold)',
      'bounded(blended(input, fed * history.amount))',
      'bounded(blended(fed, input))',
    ]);
  });

  it('turns a NaN into 0 and caps light at 64 and alpha at 1', () => {
    expect(HISTORY_SHADER).toContain(
      'let finite = select(color, vec4f(0), color != color);\n  return clamp(finite, vec4f(0), vec4f(64, 64, 64, 1));',
    );
  });
});
