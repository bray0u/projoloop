import { describe, expect, it } from 'vitest';
import { PARTICLE_BYTES } from '../effects/emitter';
import {
  EMIT_DRAW_SHADER,
  EMIT_FLOCK_SHADER,
  EMIT_PIECES_SHADER,
  EMIT_SIMULATE_SHADER,
} from './emitter-shaders';

const WGSL_TYPES: Record<string, { bytes: number; align: number }> = {
  f32: { bytes: 4, align: 4 },
  vec2f: { bytes: 8, align: 8 },
  vec3f: { bytes: 12, align: 16 },
  vec4f: { bytes: 16, align: 16 },
};

function structBytes(shader: string, name: string): number {
  const body = new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(shader)?.[1];
  if (body === undefined) throw new Error(`No struct ${name}.`);
  let offset = 0;
  let largest = 1;
  for (const [, type = ''] of body.matchAll(/:\s*(\w+),/g)) {
    const known = WGSL_TYPES[type];
    if (!known) throw new Error(`No size for ${type}.`);
    offset = Math.ceil(offset / known.align) * known.align + known.bytes;
    largest = Math.max(largest, known.align);
  }
  return Math.ceil(offset / largest) * largest;
}

describe('a particle on the GPU', () => {
  it.each([
    ['simulation', EMIT_SIMULATE_SHADER],
    ['flock', EMIT_FLOCK_SHADER],
    ['pieces', EMIT_PIECES_SHADER],
    ['draw', EMIT_DRAW_SHADER],
  ])('takes the bytes the pool gives it, in the %s shader', (_name, shader) => {
    expect(structBytes(shader, 'Particle')).toBe(PARTICLE_BYTES);
  });

  it('lays out a struct by WGSL’s alignment', () => {
    expect(structBytes('struct A {\n  a: f32,\n  b: vec4f,\n};', 'A')).toBe(32);
    expect(() => structBytes('struct A {\n  a: mat4x4f,\n};', 'A')).toThrow(
      'No size for mat4x4f.',
    );
  });
});

describe('the emitter’s simulation shader', () => {
  it('turns Angle and Gravity angle into a screen direction: 0° right, 90° up, y grows down', () => {
    expect(EMIT_SIMULATE_SHADER).toContain(
      'fn direction(angle: f32) -> vec2f {\n  return vec2f(cos(angle), -sin(angle));\n}',
    );
    expect(EMIT_SIMULATE_SHADER).toContain(
      'aim = select(up, direction(settings.angle), motion() == 5);',
    );
    expect(EMIT_SIMULATE_SHADER).toContain(
      'v += direction(settings.gravity_angle)',
    );
  });

  it('sends Rise up and Fall down, on the same y that grows down', () => {
    expect(EMIT_SIMULATE_SHADER).toContain(
      'let up = select(vec2f(0, -1), vec2f(0, 1), motion() == 3);',
    );
  });
});
