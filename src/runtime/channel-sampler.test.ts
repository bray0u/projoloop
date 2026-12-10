import { describe, expect, it } from 'vitest';
import type { LayerId } from '../domain/project';
import { samplerName, samplerReading } from './channel-sampler';

describe('the sampler of a shader channel', () => {
  it('reads a noise with Mipmap through its levels', () => {
    expect(
      samplerReading({ from: 'noise-2d', filter: 'mipmap', wrap: 'repeat' }),
    ).toEqual({ minify: 'mipmap', magnify: 'linear', wrap: 'repeat' });
  });

  it('reads a buffer or a layer saved with Mipmap as Linear: it has one level', () => {
    const layer = 'a0000000-0000-4000-8000-000000000001' as LayerId;
    for (const from of ['buffer-a', layer] as const) {
      expect(samplerReading({ from, filter: 'mipmap', wrap: 'clamp' })).toEqual(
        samplerReading({ from, filter: 'linear', wrap: 'clamp' }),
      );
    }
  });

  it('keeps Nearest both ways, and names each reading apart', () => {
    const nearest = samplerReading({
      from: 'noise-3d',
      filter: 'nearest',
      wrap: 'clamp',
    });
    expect(nearest).toEqual({
      minify: 'nearest',
      magnify: 'nearest',
      wrap: 'clamp',
    });
    const names = new Set(
      (['nearest', 'linear', 'mipmap'] as const).flatMap((filter) =>
        (['clamp', 'repeat'] as const).map((wrap) =>
          samplerName(samplerReading({ from: 'noise-2d', filter, wrap })),
        ),
      ),
    );
    expect(names.size).toBe(6);
  });
});
