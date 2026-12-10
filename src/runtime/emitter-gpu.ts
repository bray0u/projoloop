import type { Ask } from './built-together';
import {
  DEATH_BYTES,
  DEATHS_HEADER_BYTES,
  EMITTER_SETTING_FLOATS,
  FIELD_CELLS,
  FIELD_LEVELS,
  FIELD_SIDE,
  FLOCK_MOST,
  PARTICLE_BYTES,
  POOL,
  STEER_BYTES,
  STEP_FLOATS,
  freshEmitter,
  type EmitterState,
} from '../effects/emitter';
import {
  EMIT_COPY_SHADER,
  EMIT_DRAW_SHADER,
  EMIT_FIELD_SHADER,
  EMIT_FLOCK_SHADER,
  EMIT_GATHER_SHADER,
  EMIT_PIECES_SHADER,
  EMIT_REDUCE_SHADER,
  EMIT_SETTLE_SHADER,
  EMIT_SIMULATE_SHADER,
  REDUCE_UNIFORM_WORDS,
} from './emitter-shaders';

const FIELD_FORMAT: GPUTextureFormat = 'rgba16float';

const SIMULATE_GROUP = 64;
const CELL_GROUP = 8;

export interface EmitterPipelines {
  field: GPURenderPipeline;
  gather: GPUComputePipeline;
  reduce: GPUComputePipeline;
  flock: GPUComputePipeline;
  simulate: GPUComputePipeline;
  scatter: GPUComputePipeline;
  settle: GPUComputePipeline;
  copy: GPURenderPipeline;
  draw: { add: GPURenderPipeline; over: GPURenderPipeline };
}

export const DRAW_BLENDS = ['add', 'over'] as const;

const BLEND_STATES: Record<(typeof DRAW_BLENDS)[number], GPUBlendState> = {
  add: {
    color: { srcFactor: 'one', dstFactor: 'one' },
    alpha: { srcFactor: 'one', dstFactor: 'one' },
  },
  over: {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  },
};

export function emitterPipelines(
  device: GPUDevice,
  working: GPUTextureFormat,
  ask: Ask,
): EmitterPipelines {
  const compute = (code: string, entryPoint: string) =>
    ask(() =>
      device.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: device.createShaderModule({ code }), entryPoint },
      }),
    );
  const render = (code: string, target: GPUColorTargetState) =>
    ask(() => {
      const module = device.createShaderModule({ code });
      return device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: 'vertex' },
        fragment: { module, entryPoint: 'fragment', targets: [target] },
      });
    });
  return {
    field: render(EMIT_FIELD_SHADER, { format: FIELD_FORMAT }),
    gather: compute(EMIT_GATHER_SHADER, 'gather'),
    reduce: compute(EMIT_REDUCE_SHADER, 'reduce'),
    flock: compute(EMIT_FLOCK_SHADER, 'flock'),
    simulate: compute(EMIT_SIMULATE_SHADER, 'simulate'),
    scatter: compute(EMIT_PIECES_SHADER, 'scatter'),
    settle: compute(EMIT_SETTLE_SHADER, 'settle'),
    copy: render(EMIT_COPY_SHADER, { format: working }),
    draw: {
      add: render(EMIT_DRAW_SHADER, {
        format: working,
        blend: BLEND_STATES.add,
      }),
      over: render(EMIT_DRAW_SHADER, {
        format: working,
        blend: BLEND_STATES.over,
      }),
    },
  };
}

export interface EmitterResources {
  signature: string;
  settings: GPUBuffer;
  tick: GPUBuffer;
  particles: GPUBuffer;
  pieces: GPUBuffer;
  deaths: GPUBuffer;
  steer: GPUBuffer;
  cells: GPUBuffer;
  field: GPUTexture;
  past: GPUTexture;
  groups: {
    settings: GPUBindGroup;
    gather: GPUBindGroup;
    reduce: GPUBindGroup[];
    flock: GPUBindGroup;
    settle: GPUBindGroup;
    draw: Record<(typeof DRAW_BLENDS)[number], GPUBindGroup>;
    drawPieces: Record<(typeof DRAW_BLENDS)[number], GPUBindGroup>;
    scatter?: GPUBindGroup;
  };
  reads: WeakMap<GPUTexture, Map<GPUTexture | undefined, GPUBindGroup>>;
  pictures: WeakMap<GPUTexture, { simulate: GPUBindGroup; copy: GPUBindGroup }>;
  sprites: Record<
    (typeof DRAW_BLENDS)[number],
    WeakMap<GPUTexture, GPUBindGroup>
  >;
  state: EmitterState;
  emptied: boolean;
  told: Float32Array<ArrayBuffer> | undefined;
}

const UNIFORM = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;

export function reduceLevels(device: GPUDevice): GPUBuffer[] {
  return Array.from({ length: FIELD_LEVELS - 1 }, (_, level) => {
    const buffer = device.createBuffer({
      size: REDUCE_UNIFORM_WORDS * 4,
      usage: UNIFORM,
    });
    device.queue.writeBuffer(buffer, 0, new Uint32Array([level, 0, 0, 0]));
    return buffer;
  });
}

export function createEmitter(
  device: GPUDevice,
  pipelines: EmitterPipelines,
  levels: readonly GPUBuffer[],
  signature: string,
): EmitterResources {
  const settings = device.createBuffer({
    size: EMITTER_SETTING_FLOATS * 4,
    usage: UNIFORM,
  });
  const tick = device.createBuffer({ size: STEP_FLOATS * 4, usage: UNIFORM });
  const particles = device.createBuffer({
    size: POOL * PARTICLE_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });
  const pool = () =>
    device.createBuffer({
      size: POOL * PARTICLE_BYTES,
      usage:
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.COPY_SRC |
        GPUBufferUsage.COPY_DST,
    });
  const pieces = pool();
  const deaths = device.createBuffer({
    size: DEATHS_HEADER_BYTES + POOL * DEATH_BYTES,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });
  const cells = device.createBuffer({
    size: FIELD_CELLS * 32,
    usage: GPUBufferUsage.STORAGE,
  });
  const steer = device.createBuffer({
    size: FLOCK_MOST * STEER_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const picture = (usage: number) =>
    device.createTexture({
      size: [FIELD_SIDE, FIELD_SIDE],
      format: FIELD_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | usage,
    });
  const field = picture(
    GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  );
  const past = picture(GPUTextureUsage.COPY_DST);
  const group = (
    pipeline: GPURenderPipeline | GPUComputePipeline,
    index: number,
    resources: GPUBindingResource[],
  ) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(index),
      entries: resources.map((resource, binding) => ({ binding, resource })),
    });
  const buffer = (b: GPUBuffer) => ({ buffer: b });
  const drawGroups = (drawn: GPUBuffer) =>
    Object.fromEntries(
      DRAW_BLENDS.map((blend) => [
        blend,
        group(pipelines.draw[blend], 0, [
          buffer(settings),
          buffer(tick),
          buffer(drawn),
        ]),
      ]),
    ) as Record<(typeof DRAW_BLENDS)[number], GPUBindGroup>;
  return {
    signature,
    settings,
    tick,
    particles,
    pieces,
    deaths,
    steer,
    cells,
    field,
    past,
    groups: {
      settings: group(pipelines.field, 1, [buffer(settings), buffer(tick)]),
      gather: group(pipelines.gather, 0, [field.createView(), buffer(cells)]),
      reduce: levels.map((level) =>
        group(pipelines.reduce, 0, [buffer(cells), buffer(level)]),
      ),
      flock: group(pipelines.flock, 0, [
        buffer(settings),
        buffer(particles),
        buffer(steer),
      ]),
      settle: group(pipelines.settle, 0, [buffer(settings), buffer(deaths)]),
      draw: drawGroups(particles),
      drawPieces: drawGroups(pieces),
    },
    reads: new WeakMap(),
    pictures: new WeakMap(),
    sprites: { add: new WeakMap(), over: new WeakMap() },
    state: freshEmitter(),
    emptied: false,
    told: undefined,
  };
}

export function destroyEmitter(emitter: EmitterResources): void {
  for (const buffer of [
    emitter.settings,
    emitter.tick,
    emitter.particles,
    emitter.pieces,
    emitter.deaths,
    emitter.steer,
    emitter.cells,
  ]) {
    buffer.destroy();
  }
  emitter.field.destroy();
  emitter.past.destroy();
}

function fieldReads(
  device: GPUDevice,
  pipelines: EmitterPipelines,
  sampler: GPUSampler,
  emitter: EmitterResources,
  input: GPUTexture,
  mask: GPUTexture | undefined,
): GPUBindGroup {
  const byMask =
    emitter.reads.get(input) ?? new Map<GPUTexture | undefined, GPUBindGroup>();
  emitter.reads.set(input, byMask);
  const known = byMask.get(mask);
  if (known) return known;
  const made = device.createBindGroup({
    layout: pipelines.field.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: sampler },
      { binding: 1, resource: input.createView() },
      { binding: 2, resource: (mask ?? input).createView() },
      { binding: 3, resource: emitter.past.createView() },
    ],
  });
  byMask.set(mask, made);
  return made;
}

function pictureGroups(
  device: GPUDevice,
  pipelines: EmitterPipelines,
  sampler: GPUSampler,
  emitter: EmitterResources,
  input: GPUTexture,
): { simulate: GPUBindGroup; copy: GPUBindGroup } {
  const known = emitter.pictures.get(input);
  if (known) return known;
  const made = {
    simulate: device.createBindGroup({
      layout: pipelines.simulate.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: emitter.settings } },
        { binding: 1, resource: { buffer: emitter.tick } },
        { binding: 2, resource: { buffer: emitter.particles } },
        { binding: 3, resource: { buffer: emitter.cells } },
        { binding: 4, resource: emitter.field.createView() },
        { binding: 5, resource: input.createView() },
        { binding: 6, resource: sampler },
        { binding: 7, resource: { buffer: emitter.deaths } },
        { binding: 8, resource: { buffer: emitter.steer } },
      ],
    }),
    copy: device.createBindGroup({
      layout: pipelines.copy.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: input.createView() }],
    }),
  };
  emitter.pictures.set(input, made);
  return made;
}

function spriteGroup({
  device,
  pipelines,
  sampler,
  emitter,
  input,
  sprite,
  blend,
}: EmitterDraw): GPUBindGroup {
  const picture = sprite ?? input;
  const known = emitter.sprites[blend].get(picture);
  if (known) return known;
  const made = device.createBindGroup({
    layout: pipelines.draw[blend].getBindGroupLayout(1),
    entries: [
      { binding: 0, resource: picture.createView() },
      { binding: 1, resource: sampler },
    ],
  });
  emitter.sprites[blend].set(picture, made);
  return made;
}

function scatterGroup(
  device: GPUDevice,
  pipelines: EmitterPipelines,
  sampler: GPUSampler,
  emitter: EmitterResources,
): GPUBindGroup {
  emitter.groups.scatter ??= device.createBindGroup({
    layout: pipelines.scatter.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: emitter.settings } },
      { binding: 1, resource: { buffer: emitter.tick } },
      { binding: 2, resource: { buffer: emitter.pieces } },
      { binding: 3, resource: { buffer: emitter.cells } },
      { binding: 4, resource: emitter.field.createView() },
      { binding: 5, resource: sampler },
      { binding: 6, resource: { buffer: emitter.deaths } },
    ],
  });
  return emitter.groups.scatter;
}

export interface EmitterDraw {
  device: GPUDevice;
  pipelines: EmitterPipelines;
  sampler: GPUSampler;
  emitter: EmitterResources;
  input: GPUTexture;
  mask: GPUTexture | undefined;
  sprite: GPUTexture | undefined;
  target: GPUTextureView;
  blend: (typeof DRAW_BLENDS)[number];
  stamps: () => { timestampWrites?: GPURenderPassTimestampWrites };
}

const groups = (cells: number) => Math.ceil(cells / CELL_GROUP);

export function encodeEmitter(encoder: GPUCommandEncoder, draw: EmitterDraw) {
  runEmitter(encoder, draw);
  drawParticles(encoder, draw);
}

function runEmitter(encoder: GPUCommandEncoder, draw: EmitterDraw) {
  const { device, pipelines, sampler, emitter, input } = draw;
  if (emitter.emptied) {
    for (const kept of [emitter.particles, emitter.pieces, emitter.deaths]) {
      encoder.clearBuffer(kept);
    }
  }
  emitter.emptied = false;
  const field = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: emitter.field.createView(),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      },
    ],
    ...draw.stamps(),
  });
  field.setPipeline(pipelines.field);
  field.setBindGroup(
    0,
    fieldReads(device, pipelines, sampler, emitter, input, draw.mask),
  );
  field.setBindGroup(1, emitter.groups.settings);
  field.draw(3);
  field.end();

  const reads = pictureGroups(device, pipelines, sampler, emitter, input);
  const work = encoder.beginComputePass(draw.stamps());
  work.setPipeline(pipelines.gather);
  work.setBindGroup(0, emitter.groups.gather);
  work.dispatchWorkgroups(groups(FIELD_SIDE), groups(FIELD_SIDE));
  work.setPipeline(pipelines.reduce);
  emitter.groups.reduce.forEach((group, level) => {
    work.setBindGroup(0, group);
    const side = groups(FIELD_SIDE >> (level + 1));
    work.dispatchWorkgroups(side, side);
  });
  work.setPipeline(pipelines.flock);
  work.setBindGroup(0, emitter.groups.flock);
  work.dispatchWorkgroups(FLOCK_MOST / SIMULATE_GROUP);
  work.setPipeline(pipelines.simulate);
  work.setBindGroup(0, reads.simulate);
  work.dispatchWorkgroups(POOL / SIMULATE_GROUP);
  work.setPipeline(pipelines.scatter);
  work.setBindGroup(0, scatterGroup(device, pipelines, sampler, emitter));
  work.dispatchWorkgroups(POOL / SIMULATE_GROUP);
  work.setPipeline(pipelines.settle);
  work.setBindGroup(0, emitter.groups.settle);
  work.dispatchWorkgroups(1);
  work.end();

  encoder.copyTextureToTexture(
    { texture: emitter.field },
    { texture: emitter.past },
    [FIELD_SIDE, FIELD_SIDE],
  );
}

export function drawParticles(encoder: GPUCommandEncoder, draw: EmitterDraw) {
  const { device, pipelines, sampler, emitter, input } = draw;
  const reads = pictureGroups(device, pipelines, sampler, emitter, input);

  const shown = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: draw.target,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      },
    ],
    ...draw.stamps(),
  });
  shown.setPipeline(pipelines.copy);
  shown.setBindGroup(0, reads.copy);
  shown.draw(3);
  shown.setPipeline(pipelines.draw[draw.blend]);
  shown.setBindGroup(1, spriteGroup(draw));
  shown.setBindGroup(0, emitter.groups.draw[draw.blend]);
  shown.draw(6, POOL);
  shown.setBindGroup(0, emitter.groups.drawPieces[draw.blend]);
  shown.draw(6, POOL);
  shown.end();
}
