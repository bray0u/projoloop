import type { CubeLut } from '../domain/cube-lut';

const FLOAT = new Float32Array(1);
const BITS = new Uint32Array(FLOAT.buffer);

export function toHalf(value: number): number {
  FLOAT[0] = value;
  const bits = BITS[0] ?? 0;
  const sign = (bits >>> 16) & 0x8000;
  const exponent = ((bits >>> 23) & 0xff) - 112;
  const mantissa = bits & 0x7fffff;
  if (exponent >= 31) return sign | 0x7c00;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    const shifted = (mantissa | 0x800000) >> (1 - exponent);
    return sign | ((shifted + 0x1000) >> 13);
  }
  return sign | ((exponent << 10) + ((mantissa + 0x1000) >> 13));
}

export function halves(values: Float32Array): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array((values.length / 3) * 4).fill(toHalf(1));
  for (const [i, value] of values.entries()) {
    out[Math.floor(i / 3) * 4 + (i % 3)] = toHalf(value);
  }
  return out;
}

export function domainFloats(
  table: CubeLut | undefined,
): Float32Array<ArrayBuffer> {
  if (!table) return new Float32Array([0, 0, 0, 2, 1, 1, 1, 0]);
  return new Float32Array([...table.min, table.size, ...table.max, 1]);
}

interface Loaded {
  texture: GPUTexture;
  domain: GPUBuffer;
  groups: WeakMap<GPURenderPipeline, GPUBindGroup>;
}

export class FileTables {
  private readonly loaded = new Map<string, Loaded>();
  private none: Loaded | undefined;

  constructor(
    private readonly device: GPUDevice,
    private readonly sampler: GPUSampler,
  ) {}

  set(file: string, table: CubeLut | undefined): void {
    this.drop(this.loaded.get(file));
    this.loaded.delete(file);
    if (table) this.loaded.set(file, this.upload(table));
  }

  group(pipeline: GPURenderPipeline, file: string | undefined): GPUBindGroup {
    const loaded =
      (file !== undefined && this.loaded.get(file)) ||
      (this.none ??= this.upload(undefined));
    const known = loaded.groups.get(pipeline);
    if (known) return known;
    const group = this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(2),
      entries: [
        {
          binding: 0,
          resource: loaded.texture.createView({ dimension: '3d' }),
        },
        { binding: 1, resource: this.sampler },
        { binding: 2, resource: { buffer: loaded.domain } },
      ],
    });
    loaded.groups.set(pipeline, group);
    return group;
  }

  private upload(table: CubeLut | undefined): Loaded {
    const size = table?.size ?? 2;
    const texture = this.device.createTexture({
      size: [size, size, size],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    if (table) {
      this.device.queue.writeTexture(
        { texture },
        halves(table.values),
        { bytesPerRow: size * 8, rowsPerImage: size },
        [size, size, size],
      );
    }
    const floats = domainFloats(table);
    const domain = this.device.createBuffer({
      size: floats.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(domain, 0, floats);
    return { texture, domain, groups: new WeakMap() };
  }

  private drop(loaded: Loaded | undefined): void {
    loaded?.texture.destroy();
    loaded?.domain.destroy();
  }
}
