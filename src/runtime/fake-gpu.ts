import { EFFECTS } from '../effects';
import { MASKS } from '../masks/format/registry';
import {
  plainEffectShader,
  softCombineShader,
  softSpreadShader,
} from './effect-shader';
import * as emitterShaders from './emitter-shaders';
import { maskShader } from './mask-shader';
import * as shaders from './shaders';

const SHADER_NAMES = new Map<unknown, string>([
  ...Object.entries({ ...shaders, ...emitterShaders }).map(
    ([name, code]) =>
      [code, name.replace(/_SHADER$/, '').toLowerCase()] as const,
  ),
  ...EFFECTS.flatMap((effect) => {
    if (effect.kind !== 'plain') return [];
    const name = effect.id.replaceAll('.', '_');
    const { fragment, soft } = effect;
    const spread = soft?.spread;
    return [
      ...(fragment !== undefined
        ? [[plainEffectShader(effect, fragment), name] as const]
        : []),
      ...(soft && spread !== undefined
        ? [
            [
              softSpreadShader(effect, { ...soft, spread }),
              `${name}_spread`,
            ] as const,
          ]
        : []),
      ...(soft
        ? [[softCombineShader(effect, soft), `${name}_combine`] as const]
        : []),
    ];
  }),
  ...MASKS.map(
    (mask) =>
      [maskShader(mask), `mask_${mask.id.replaceAll('-', '_')}`] as const,
  ),
]);

const FLAGS = (names: readonly string[]) =>
  Object.fromEntries(names.map((name, bit) => [name, 1 << bit]));

export function installGpuGlobals(): void {
  Object.assign(globalThis, {
    GPUTextureUsage: FLAGS([
      'COPY_SRC',
      'COPY_DST',
      'TEXTURE_BINDING',
      'STORAGE_BINDING',
      'RENDER_ATTACHMENT',
    ]),
    GPUBufferUsage: FLAGS([
      'MAP_READ',
      'MAP_WRITE',
      'COPY_SRC',
      'COPY_DST',
      'INDEX',
      'VERTEX',
      'UNIFORM',
      'STORAGE',
      'INDIRECT',
      'QUERY_RESOLVE',
    ]),
    GPUMapMode: FLAGS(['READ', 'WRITE']),
    GPUShaderStage: FLAGS(['VERTEX', 'FRAGMENT', 'COMPUTE']),
    OffscreenCanvas: FakeDrawing,
  });
}

export const fakeStills = { webgpu: true, encodes: true };

export const fakeDrawn: string[] = [];

export const fakeImages: unknown[][] = [];

class FakeDrawing {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  convertToBlob({ type }: { type: string }): Promise<Blob> {
    return fakeStills.encodes
      ? Promise.resolve(
          new Blob([`${String(this.width)}x${String(this.height)}`], { type }),
        )
      : Promise.reject(new Error('The picture could not be encoded.'));
  }

  getContext(kind?: string): Record<string, unknown> | null {
    if (kind === 'webgpu') {
      if (!fakeStills.webgpu) return null;
      return {
        canvas: this,
        configure: () => undefined,
        unconfigure: () => undefined,
        getCurrentTexture: () =>
          new FakeTexture('still', [this.width, this.height], 'canvas'),
      };
    }
    const calls = ['fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo'];
    return {
      ...Object.fromEntries(
        [...calls, 'stroke', 'fillText'].map((name) => [
          name,
          () => {
            fakeDrawn.push(name);
          },
        ]),
      ),
      drawImage: (_picture: unknown, ...rest: unknown[]) => {
        fakeImages.push(rest);
      },
    };
  }
}

export class FakeTexture {
  destroyed = false;

  constructor(
    readonly label: string,
    readonly size: readonly number[],
    readonly format: string,
    readonly usage = 0,
  ) {}

  destroy(): void {
    this.destroyed = true;
  }

  createView(): { texture: FakeTexture } {
    return { texture: this };
  }
}

interface MapTrouble {
  waits: boolean;
  fails: boolean;
}

export class FakeBuffer {
  destroyed = false;
  readonly bytes: ArrayBuffer;
  mapped = false;
  private ranges: ArrayBuffer[] = [];

  constructor(
    readonly size: number,
    readonly usage = 0,
    private readonly trouble: () => MapTrouble,
  ) {
    this.bytes = new ArrayBuffer(size);
  }

  destroy(): void {
    this.destroyed = true;
  }

  mapAsync(): Promise<void> {
    const { waits, fails } = this.trouble();
    if (this.destroyed || fails) {
      return Promise.reject(new Error('The device was lost.'));
    }
    if (waits) return new Promise(() => undefined);
    this.mapped = true;
    return Promise.resolve();
  }

  getMappedRange(offset = 0, size = this.size): ArrayBuffer {
    if (!this.mapped) throw new Error('The buffer is not mapped.');
    const range = this.bytes.slice(offset, offset + size);
    this.ranges.push(range);
    return range;
  }

  unmap(): void {
    this.mapped = false;
    for (const range of this.ranges)
      structuredClone(range, { transfer: [range] });
    this.ranges = [];
  }
}

export class FakeQuerySet {
  readonly stamps: bigint[];

  constructor(readonly count: number) {
    this.stamps = Array.from({ length: count }, () => 0n);
  }
}

interface FakeLayout {
  pipeline: string;
  index: number;
}

const DECLARED = new WeakMap<FakeLayout, ReadonlyMap<string, DeclaredKind>>();

const declaredGroups = (declared: ReadonlyMap<string, DeclaredKind>) =>
  Math.max(
    0,
    ...[...declared.keys()].map((key) => Number(key.split('/')[0]) + 1),
  );

function layoutOf(
  pipeline: string,
  index: number,
  declared: ReadonlyMap<string, DeclaredKind>,
): FakeLayout {
  const layout = { pipeline, index };
  DECLARED.set(layout, declared);
  return layout;
}

export interface FakePipelineLayout {
  made: number;
}

export interface FakePipeline {
  name: string;
  keeps?: string;
  layout?: FakePipelineLayout | 'auto';
  declares: number;
  getBindGroupLayout(index: number): FakeLayout;
}

export interface FakeBindGroup {
  layout: FakeLayout;
  resources: (FakeTexture | FakeBuffer | 'sampler')[];
}

function checkGroups(
  { name: pipeline, declares }: Pick<FakePipeline, 'name' | 'declares'>,
  groups: readonly FakeBindGroup[],
) {
  for (let index = 0; index < declares; index++) {
    if (!(index in groups)) {
      throw new Error(`Group ${String(index)} of ${pipeline} is not set.`);
    }
  }
  for (const [index, group] of groups.entries()) {
    const { layout } = group;
    if (layout.index !== index || layout.pipeline !== pipeline) {
      throw new Error(
        `Group ${String(index)} of ${pipeline} made from layout ${String(layout.index)} of ${layout.pipeline}.`,
      );
    }
  }
}

export interface FakeDraw {
  pipeline: string;
  groups: FakeBindGroup[];
  vertices: number;
  instances: number;
  keeps: string | undefined;
}

export interface FakeDispatch {
  pipeline: string;
  groups: FakeBindGroup[];
  workgroups: readonly number[];
}

export type FakeCommand =
  | {
      kind: 'pass';
      target: FakeTexture;
      load: string;
      clear: readonly number[];
      draws: FakeDraw[];
    }
  | { kind: 'compute'; dispatches: FakeDispatch[] }
  | { kind: 'zeros'; buffer: FakeBuffer }
  | { kind: 'copy'; from: FakeTexture; to: FakeTexture };

const FORMAT_LABELS: Record<string, string> = {
  rgba16float: 'working',
  'rgba8unorm-srgb': 'picture',
  r16float: 'mask',
};

interface BindingEntry {
  binding: number;
  resource:
    { texture: FakeTexture } | { buffer: FakeBuffer } | Record<string, never>;
}

type BoundKind = 'sampler' | 'texture' | 'buffer';

type DeclaredKind = BoundKind | 'unread';

function declaredBindings(...codes: (string | undefined)[]) {
  const kinds = new Map<string, DeclaredKind>();
  const declared =
    /@group\((\d+)\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s+(\w+)\s*:\s*(\w+)/g;
  const all = codes.join('\n');
  for (const code of codes) {
    for (const [, group, binding, name = '', type = ''] of code?.matchAll(
      declared,
    ) ?? []) {
      const uses = all.match(new RegExp(`\\b${name}\\b`, 'g'))?.length ?? 0;
      const kind =
        uses < 2
          ? 'unread'
          : type.startsWith('sampler')
            ? 'sampler'
            : type.startsWith('texture')
              ? 'texture'
              : 'buffer';
      kinds.set(`${String(group)}/${String(binding)}`, kind);
    }
  }
  return kinds;
}

const kindOf = (resource: FakeTexture | FakeBuffer | 'sampler'): BoundKind =>
  resource === 'sampler'
    ? 'sampler'
    : resource instanceof FakeTexture
      ? 'texture'
      : 'buffer';

function boundResource(
  entry: BindingEntry,
): FakeTexture | FakeBuffer | 'sampler' {
  if ('texture' in entry.resource) return entry.resource.texture;
  if ('buffer' in entry.resource) return entry.resource.buffer;
  return 'sampler';
}

interface PassDescriptor {
  colorAttachments: {
    view: { texture: FakeTexture };
    loadOp: string;
    clearValue: readonly number[];
  }[];
  timestampWrites?: {
    querySet: FakeQuerySet;
    beginningOfPassWriteIndex: number;
    endOfPassWriteIndex: number;
  };
}

export class FakeDevice {
  readonly textures: FakeTexture[] = [];
  readonly buffers: FakeBuffer[] = [];
  readonly writes: { buffer: FakeBuffer; data: number[] }[] = [];
  readonly uploads: {
    texture: FakeTexture;
    source: unknown;
    premultiplied: boolean;
  }[] = [];
  readonly textureWrites: {
    texture: FakeTexture;
    data: ArrayBufferView;
    layout: unknown;
    size: readonly number[];
  }[] = [];
  readonly frames: FakeCommand[][] = [];
  readonly scopeErrors: { message: string }[] = [];
  requiredFeatures: readonly string[] = [];
  readonly passTimesNs: number[] = [];
  passNs = 1_000_000;
  gapNs = 0;
  private clock = 0n;
  timedPasses = 0;
  onuncapturederror: ((event: { error: { message: string } }) => void) | null =
    null;
  readonly lost: Promise<{ message: string }>;
  lose: (message: string) => void = () => undefined;

  readonly queue = {
    writeBuffer: (buffer: FakeBuffer, offset: number, data: Float32Array) => {
      if (offset !== 0) throw new Error(`A write at ${String(offset)}.`);
      this.writes.push({ buffer, data: [...data] });
    },
    writeTexture: (
      { texture }: { texture: FakeTexture },
      data: ArrayBufferView,
      layout: unknown,
      size: readonly number[],
    ) => {
      this.textureWrites.push({ texture, data, layout, size });
    },
    copyExternalImageToTexture: (
      { source }: { source: unknown },
      {
        texture,
        premultipliedAlpha,
      }: { texture: FakeTexture; premultipliedAlpha?: boolean },
    ) => {
      this.uploads.push({
        texture,
        source,
        premultiplied: premultipliedAlpha ?? false,
      });
    },
    submit: (frames: FakeCommand[][]) => {
      this.frames.push(...frames);
    },
    onSubmittedWorkDone: (): Promise<void> => {
      if (this.workFails) {
        return Promise.reject(new Error('The device was lost.'));
      }
      return this.holdWork
        ? new Promise((done) => {
            this.held.push(done);
          })
        : Promise.resolve();
    },
  };

  mapsWait = false;

  mapsFail = false;

  workFails = false;

  holdWork = false;
  private readonly held: (() => void)[] = [];

  finishWork(): void {
    this.holdWork = false;
    for (const done of this.held.splice(0)) done();
  }

  constructor() {
    this.lost = new Promise((resolve) => {
      this.lose = (message) => {
        resolve({ message });
      };
    });
  }

  alive(label?: string): FakeTexture[] {
    return this.textures.filter(
      (texture) =>
        !texture.destroyed && (label === undefined || texture.label === label),
    );
  }

  aliveBuffers(): FakeBuffer[] {
    return this.buffers.filter((buffer) => !buffer.destroyed);
  }

  createShaderModule({ code }: { code: string }): { code: string } {
    return { code };
  }

  createBindGroupLayout(): Record<string, never> {
    return {};
  }

  readonly pipelineLayouts: FakePipelineLayout[] = [];

  readonly renderPipelines: FakePipeline[] = [];

  createPipelineLayout(): FakePipelineLayout {
    const layout = { made: this.pipelineLayouts.length };
    this.pipelineLayouts.push(layout);
    return layout;
  }

  createRenderPipeline({
    layout,
    vertex,
    fragment,
  }: {
    layout: FakePipelineLayout | 'auto';
    vertex: { module: { code: string } };
    fragment?: {
      module?: { code: string };
      targets: { blend?: { color: { dstFactor?: string } } }[];
    };
  }): FakePipeline {
    const name = SHADER_NAMES.get(vertex.module.code) ?? 'unknown';
    const declared = declaredBindings(
      vertex.module.code,
      fragment?.module?.code,
    );
    const keeps = fragment?.targets[0]?.blend?.color.dstFactor;
    const pipeline = {
      name,
      ...(keeps !== undefined && { keeps }),
      layout,
      declares: declaredGroups(declared),
      getBindGroupLayout: (index: number) => layoutOf(name, index, declared),
    };
    this.renderPipelines.push(pipeline);
    return pipeline;
  }

  createComputePipeline({
    compute,
  }: {
    compute: { module: { code: string } };
  }): FakePipeline {
    const name = SHADER_NAMES.get(compute.module.code) ?? 'unknown';
    const declared = declaredBindings(compute.module.code);
    return {
      name,
      declares: declaredGroups(declared),
      getBindGroupLayout: (index) => layoutOf(name, index, declared),
    };
  }

  createRenderPipelineAsync(
    descriptor: Parameters<FakeDevice['createRenderPipeline']>[0],
  ): Promise<FakePipeline> {
    return Promise.resolve(this.createRenderPipeline(descriptor));
  }

  createComputePipelineAsync(
    descriptor: Parameters<FakeDevice['createComputePipeline']>[0],
  ): Promise<FakePipeline> {
    return Promise.resolve(this.createComputePipeline(descriptor));
  }

  createSampler(): Record<string, never> {
    return {};
  }

  createTexture({
    size,
    format,
    usage,
  }: {
    size: readonly number[];
    format: string;
    usage: number;
  }): FakeTexture {
    const texture = new FakeTexture(
      FORMAT_LABELS[format] ?? format,
      size,
      format,
      usage,
    );
    this.textures.push(texture);
    return texture;
  }

  createBuffer({ size, usage }: { size: number; usage?: number }): FakeBuffer {
    const buffer = new FakeBuffer(size, usage, () => ({
      waits: this.mapsWait,
      fails: this.mapsFail,
    }));
    this.buffers.push(buffer);
    return buffer;
  }

  createQuerySet({ count }: { count: number }): FakeQuerySet {
    return new FakeQuerySet(count);
  }

  busy(ns: number): void {
    this.clock += BigInt(ns);
  }

  private stamp(writes: NonNullable<PassDescriptor['timestampWrites']>): void {
    const took = BigInt(this.passTimesNs.shift() ?? this.passNs);
    writes.querySet.stamps[writes.beginningOfPassWriteIndex] = this.clock;
    writes.querySet.stamps[writes.endOfPassWriteIndex] = this.clock + took;
    this.clock += (took > 0n ? took : 0n) + BigInt(this.gapNs);
    this.timedPasses += 1;
  }

  createBindGroup({
    layout,
    entries,
  }: {
    layout: FakeLayout;
    entries: BindingEntry[];
  }): FakeBindGroup {
    const declared = DECLARED.get(layout);
    entries.forEach((entry, index) => {
      if (entry.binding !== index) {
        throw new Error(
          `Binding ${String(entry.binding)} at ${String(index)}.`,
        );
      }
      const wanted = declared?.get(`${String(layout.index)}/${String(index)}`);
      if (wanted === 'unread') {
        throw new Error(
          `Binding ${String(index)} of ${layout.pipeline} is never read: layout 'auto' drops it.`,
        );
      }
      const given = kindOf(boundResource(entry));
      if (wanted !== undefined && wanted !== given) {
        throw new Error(
          `Binding ${String(index)} of ${layout.pipeline} is a ${wanted}, given a ${given}.`,
        );
      }
    });
    for (const [key, kind] of declared ?? []) {
      const [group, binding] = key.split('/').map(Number);
      if (group !== layout.index || kind === 'unread') continue;
      if ((binding ?? 0) >= entries.length) {
        throw new Error(
          `Binding ${String(binding)} of ${layout.pipeline} is read and not given.`,
        );
      }
    }
    return { layout, resources: entries.map(boundResource) };
  }

  createCommandEncoder() {
    const commands: FakeCommand[] = [];
    return {
      beginRenderPass: ({
        colorAttachments,
        timestampWrites,
      }: PassDescriptor) => {
        const [attachment] = colorAttachments;
        if (!attachment) throw new Error('A pass needs a target.');
        if (timestampWrites) this.stamp(timestampWrites);
        const draws: FakeDraw[] = [];
        let pipeline: Pick<FakePipeline, 'name' | 'declares'> = {
          name: 'none',
          declares: 0,
        };
        let keeps: string | undefined;
        let groups: FakeBindGroup[] = [];
        commands.push({
          kind: 'pass',
          target: attachment.view.texture,
          load: attachment.loadOp,
          clear: attachment.clearValue,
          draws,
        });
        return {
          setPipeline: (next: FakePipeline) => {
            pipeline = next;
            keeps = next.keeps;
            groups = [];
          },
          setBindGroup: (index: number, group: FakeBindGroup) => {
            groups[index] = group;
          },
          draw: (vertices: number, instances = 1) => {
            checkGroups(pipeline, groups);
            draws.push({
              pipeline: pipeline.name,
              groups: [...groups],
              vertices,
              instances,
              keeps,
            });
          },
          end: () => undefined,
        };
      },
      beginComputePass: ({
        timestampWrites,
      }: Pick<PassDescriptor, 'timestampWrites'> = {}) => {
        if (timestampWrites) this.stamp(timestampWrites);
        const dispatches: FakeDispatch[] = [];
        let pipeline: Pick<FakePipeline, 'name' | 'declares'> = {
          name: 'none',
          declares: 0,
        };
        let groups: FakeBindGroup[] = [];
        commands.push({ kind: 'compute', dispatches });
        return {
          setPipeline: (next: FakePipeline) => {
            pipeline = next;
            groups = [];
          },
          setBindGroup: (index: number, group: FakeBindGroup) => {
            groups[index] = group;
          },
          dispatchWorkgroups: (...workgroups: number[]) => {
            checkGroups(pipeline, groups);
            dispatches.push({
              pipeline: pipeline.name,
              groups: [...groups],
              workgroups,
            });
          },
          end: () => undefined,
        };
      },
      clearBuffer: (buffer: FakeBuffer) => {
        if (!(buffer.usage & GPUBufferUsage.COPY_DST)) {
          throw new Error('A clear of a buffer made without COPY_DST.');
        }
        commands.push({ kind: 'zeros', buffer });
      },
      copyTextureToTexture: (
        from: { texture: FakeTexture },
        to: { texture: FakeTexture },
      ) => {
        if (!(from.texture.usage & GPUTextureUsage.COPY_SRC)) {
          throw new Error('A copy from a texture made without COPY_SRC.');
        }
        if (!(to.texture.usage & GPUTextureUsage.COPY_DST)) {
          throw new Error('A copy into a texture made without COPY_DST.');
        }
        commands.push({ kind: 'copy', from: from.texture, to: to.texture });
      },
      resolveQuerySet: (
        queries: FakeQuerySet,
        first: number,
        count: number,
        buffer: FakeBuffer,
        offset: number,
      ) => {
        new BigInt64Array(buffer.bytes, offset, count).set(
          queries.stamps.slice(first, first + count),
        );
      },
      copyBufferToBuffer: (
        from: FakeBuffer,
        fromOffset: number,
        to: FakeBuffer,
        toOffset: number,
        size: number,
      ) => {
        if (!(from.usage & GPUBufferUsage.COPY_SRC)) {
          throw new Error('A copy from a buffer made without COPY_SRC.');
        }
        if (!(to.usage & GPUBufferUsage.COPY_DST)) {
          throw new Error('A copy into a buffer made without COPY_DST.');
        }
        new Uint8Array(to.bytes, toOffset, size).set(
          new Uint8Array(from.bytes, fromOffset, size),
        );
      },
      finish: () => commands,
    };
  }

  pushErrorScope(): void {}

  popErrorScope(): Promise<{ message: string } | null> {
    return Promise.resolve(this.scopeErrors.shift() ?? null);
  }
}

export class FakeCanvas {
  width = 0;
  height = 0;
  configured = false;
  alphaMode: string | undefined;
  private readonly webgpu: boolean;

  constructor(
    readonly name: string,
    { webgpu = true }: { webgpu?: boolean } = {},
  ) {
    this.webgpu = webgpu;
  }

  getContext() {
    if (!this.webgpu) return null;
    return {
      canvas: this,
      configure: ({ alphaMode }: { alphaMode?: string }) => {
        this.configured = true;
        this.alphaMode = alphaMode;
      },
      unconfigure: () => {
        this.configured = false;
      },
      getCurrentTexture: () =>
        new FakeTexture(this.name, [this.width, this.height], 'canvas'),
    };
  }

  asCanvas(): OffscreenCanvas {
    return this as unknown as OffscreenCanvas;
  }
}

export function fakeGpu(
  device: FakeDevice,
  {
    adapter = true,
    features = [],
  }: { adapter?: boolean; features?: readonly string[] } = {},
): GPU {
  return {
    requestAdapter: () =>
      Promise.resolve(
        adapter
          ? {
              features: new Set(features),
              requestDevice: (asked?: { requiredFeatures?: string[] }) => {
                device.requiredFeatures = asked?.requiredFeatures ?? [];
                return Promise.resolve(device);
              },
            }
          : null,
      ),
    getPreferredCanvasFormat: () => 'bgra8unorm',
  } as unknown as GPU;
}

export function described(frame: readonly FakeCommand[]): string[] {
  return frame.map((command) => {
    if (command.kind === 'copy') {
      return `copy ${command.from.label} > ${command.to.label}`;
    }
    if (command.kind === 'zeros') return `zeros ${String(command.buffer.size)}`;
    if (command.kind === 'compute') {
      const run = command.dispatches.map((dispatch) => dispatch.pipeline);
      return `compute: ${run.join(' + ')}`;
    }
    const drawn = command.draws.map((draw) => draw.pipeline).join(' + ');
    return `${command.target.label}: ${drawn || 'clear'}`;
  });
}
