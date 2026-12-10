import type { ShaderChannel } from '../domain/shader-code';

export type Noise = 'noise-2d' | 'noise-3d';

export const isNoise = (from: ShaderChannel['from']): from is Noise =>
  from === 'noise-2d' || from === 'noise-3d';

export interface SamplerReading {
  minify: 'nearest' | 'linear' | 'mipmap';
  magnify: 'nearest' | 'linear';
  wrap: ShaderChannel['wrap'];
}

export function samplerReading({
  from,
  filter,
  wrap,
}: ShaderChannel): SamplerReading {
  const magnify = filter === 'nearest' ? 'nearest' : 'linear';
  const minify = filter === 'mipmap' && isNoise(from) ? 'mipmap' : magnify;
  return { minify, magnify, wrap };
}

export const samplerName = ({ minify, magnify, wrap }: SamplerReading) =>
  `${minify} ${magnify} ${wrap}`;
