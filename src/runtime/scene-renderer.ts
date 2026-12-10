import { BLEND_MODES } from '../domain/blend';
import type { CubeLut } from '../domain/cube-lut';
import type { FrameRate } from '../domain/frame-rate';
import { EFFECTS, historyFile } from '../effects';
import { TEXT_PREVIEW_SOURCE_ID } from '../domain/definitions/text';
import {
  pictureSource,
  ShaderPictures,
  viewPicture,
  type ShaderHold,
} from './shader-pictures';
import {
  NO_WEBGL,
  type LayerPicture,
  type ShaderPicture,
  type ShaderRunner,
} from './shader-runner';
import {
  beatLength,
  WINDOW_FORMAT,
  windowExtent,
  type BeatSeen,
} from '../effects/window';
import { MASKS } from '../masks/format/registry';
import { keptPerFrame, maskKeepSlot, maskUniformFloats } from '../masks/format';
import type { EffectId, LayerId, SourceId } from '../domain/project';
import type {
  OutputSnapshot,
  OutputSurface,
  TestPattern,
} from '../domain/render-snapshot';
import { FileTables } from './file-tables';
import {
  EDGE_BLEND_UNIFORM_FLOATS,
  MAP_UNIFORM_FLOATS,
  MESH_UNIFORM_FLOATS,
  OUTPUT_MASK_UNIFORM_FLOATS,
} from './map-uniforms';
import {
  emitterStep,
  freshEmitter,
  packEmitterSettings,
} from '../effects/emitter';
import {
  plainEffectShader,
  softCombineShader,
  softSpreadShader,
} from './effect-shader';
import { builtTogether } from './built-together';
import { coveredUnder, coveringLayer } from './cover';
import {
  createEmitter,
  destroyEmitter,
  emitterPipelines,
  drawParticles,
  encodeEmitter,
  reduceLevels,
  type EmitterDraw,
  type EmitterPipelines,
  type EmitterResources,
} from './emitter-gpu';
import { maskShader } from './mask-shader';
import type { MaskDraw, MaskStack } from './mask-plan';
import { nextFrame } from './next-frame';
import { paced, type Pace } from './frame-pace';
import {
  outputBlendDraw,
  outputDraws,
  outputMaskDraws,
  surfaceDraws,
  type OutputDraw,
  type SceneDraw,
  type Warp,
} from './output-plan';
import { drawTestPattern, PATTERN_SIZE } from './test-pattern';
import { shaderLayerReads } from './shader-plan';
import {
  fitting,
  groupKey,
  maskKey,
  masked,
  ownGroupKey,
  onceEach,
  plannedIds,
  memoryPairs,
  plannedEffects,
  plannedMasks,
  sameNumbers,
  sceneFrame,
  softens,
  staleIds,
  statusOf,
  type Carried,
  type FrameStep,
  type FeedTexture,
  type HandedLayer,
  type LayerTexture,
  type MaskRead,
  type MaskTexture,
  type SceneTexture,
} from './frame-plan';
import {
  stepOwner,
  type CostCanvas,
  type DrawOwner,
  type FrameCost,
} from './frame-cost';
import { GpuTimer, TIMING_FEATURE, type FrameTimer } from './gpu-timer';
import { GRADIENT_UNIFORM_FLOATS } from './gradient-uniforms';
import {
  FIRST_FRAME_SECONDS,
  frameSeconds,
  freshHistory,
  HISTORY_UNIFORM_FLOATS,
  historyFrames,
  DEFAULT_PER_BEAT,
  heldStep,
  historyStep,
  resets,
  steadyFrames,
  type HistoryPass,
  type HistoryState,
  type HistoryStep,
  WORKING_FORMAT,
} from './history-plan';
import {
  packPictureUniforms,
  PICTURE_UNIFORM_FLOATS,
} from './picture-uniforms';
import {
  plainUniformFloats,
  type EffectPass,
  type EmitterPass,
  type LayerPass,
  type RenderPlan,
  type SoftPass,
  type SourcePass,
} from './render-plan';
import type { PlainEffect, Soft } from '../effects/format';
import type {
  CanvasTarget,
  FadeFractionById,
  PictureFrame,
  PictureMix,
  PictureSlot,
  RenderStatus,
} from './render-protocol';
import {
  COMPOSITE_SHADER,
  GRADIENT_SHADER,
  HAND_SHADER,
  HISTORY_SHADER,
  MAP_SHADER,
  MESH_SHADER,
  OUTPUT_MASK_SHADER,
  EDGE_BLEND_SHADER,
  MASK_BLUR_SHADER,
  MASK_COMBINE_SHADER,
  MASK_CUT_SHADER,
  MASK_MIX_SHADER,
  MASK_REMEMBER_SHADER,
  MASK_VIEW_SHADER,
  PICTURE_SHADER,
  PRESENT_SHADER,
  SHRINK_SHADER,
  SOFT_BELL_SHADER,
  SOFT_SHRINK_SHADER,
  SOLID_COLOR_SHADER,
  WINDOW_SHADER,
  WINDOW_STORE_SHADER,
} from './shaders';
import { SOLID_COLOR_UNIFORM_FLOATS } from './solid-color-uniforms';

const HAND_FORMAT: GPUTextureFormat = 'rgba8unorm';

function warpLayout(device: GPUDevice): GPUPipelineLayout {
  const { VERTEX, FRAGMENT } = GPUShaderStage;
  const picture = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FRAGMENT, sampler: {} },
      { binding: 1, visibility: FRAGMENT, texture: {} },
      { binding: 2, visibility: FRAGMENT, texture: {} },
    ],
  });
  const uniforms = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} }],
  });
  return device.createPipelineLayout({ bindGroupLayouts: [picture, uniforms] });
}

const MASK_FORMAT: GPUTextureFormat = 'r16float';

const UNIFORM_USAGE = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;

const MAX_FRAMES_ON_GPU = 2;

type BaseTexture = Exclude<LayerTexture, 'layerC'> | SceneTexture;

type SoftLevel = 0 | 1 | 2 | 3 | 4 | 5;
const SOFT_LEVELS: readonly SoftLevel[] = [0, 1, 2, 3, 4, 5];

type SoftTexture = `soft${SoftLevel}${'A' | 'B'}`;

const softTexture = (level: number, side: 'A' | 'B') =>
  `soft${String(level)}${side}` as SoftTexture;

type ExtraTexture =
  'layerC' | MaskTexture | 'shown' | SoftTexture | FeedTexture;

const EXTRA_TEXTURES: Record<
  Exclude<ExtraTexture, FeedTexture>,
  { format: GPUTextureFormat; scale: number }
> = {
  layerC: { format: WORKING_FORMAT, scale: 1 },
  mask: { format: MASK_FORMAT, scale: 1 },
  blurA: { format: MASK_FORMAT, scale: 0.5 },
  blurB: { format: MASK_FORMAT, scale: 0.5 },
  combinedA: { format: MASK_FORMAT, scale: 1 },
  combinedB: { format: MASK_FORMAT, scale: 1 },
  shown: { format: WORKING_FORMAT, scale: 1 },
  ...(Object.fromEntries(
    SOFT_LEVELS.flatMap((level) =>
      (['A', 'B'] as const).map((side) => [
        softTexture(level, side),
        { format: WORKING_FORMAT, scale: 0.5 ** level },
      ]),
    ),
  ) as Record<SoftTexture, { format: GPUTextureFormat; scale: number }>),
};

const isFeed = (name: string): name is FeedTexture => name.startsWith('feed');

const isBase = (name: BaseTexture | ExtraTexture): name is BaseTexture =>
  !(name in EXTRA_TEXTURES) && !isFeed(name);

const extraSpec = (name: ExtraTexture) =>
  isFeed(name) ? { format: WORKING_FORMAT, scale: 1 } : EXTRA_TEXTURES[name];

type SourceKind = SourcePass['kind'];

const SOURCE_KINDS: Record<SourceKind, { shader: string; floats: number }> = {
  'generated.gradient': {
    shader: GRADIENT_SHADER,
    floats: GRADIENT_UNIFORM_FLOATS,
  },
  'generated.solid-color': {
    shader: SOLID_COLOR_SHADER,
    floats: SOLID_COLOR_UNIFORM_FLOATS,
  },
  picture: { shader: PICTURE_SHADER, floats: PICTURE_UNIFORM_FLOATS },
};

const PICTURE_FORMAT: GPUTextureFormat = 'rgba8unorm-srgb';

interface Picture {
  texture: GPUTexture;
  width: number;
  height: number;
}

interface PictureSource {
  slots: [Picture | undefined, Picture | undefined];
  waiting: [PictureFrame | undefined, PictureFrame | undefined];
  mix: PictureMix;
  group: GPUBindGroup | undefined;
}

const FIRST_SLOT: PictureMix = { show: 0 };

const PICTURE_SLOTS: readonly PictureSlot[] = [0, 1];

function dropWaiting(
  source: PictureSource,
  slots: readonly PictureSlot[],
): void {
  for (const slot of slots) {
    source.waiting[slot]?.close();
    source.waiting[slot] = undefined;
  }
}

function frameSize(frame: PictureFrame): [width: number, height: number] {
  return 'displayWidth' in frame
    ? [frame.displayWidth, frame.displayHeight]
    : [frame.width, frame.height];
}

interface Uniforms {
  buffer: GPUBuffer;
  written: Float32Array | undefined;
}

interface HistoryResources {
  uniforms: Uniforms;
  group: GPUBindGroup;
  store: { uniforms: Uniforms; group: GPUBindGroup };
  signature: string;
  extent: RenderPlan['extent'];
  frames: GPUTexture[];
  reads: WeakMap<GPUTexture, Map<number, GPUBindGroup>>;
  state: HistoryState;
  window: WeakMap<GPUTexture, GPUBindGroup> | undefined;
}

interface Past {
  texture: GPUTexture;
  view: GPUTextureView;
  extent: RenderPlan['extent'];
  reads: WeakMap<GPUTexture, GPUBindGroup>;
  keeps: WeakMap<GPUTexture, { mask: GPUTexture; group: GPUBindGroup }>;
}

interface MaskResources {
  definition: string;
  past: Past | undefined;
  planned: Float32Array<ArrayBuffer>;
  holdSeconds: number;
  lastDrawnMs: number | undefined;
  settings: Uniforms;
  across: Uniforms;
  down: Uniforms;
  combine: Uniforms;
  groups: Record<'settings' | 'across' | 'down' | 'combine', GPUBindGroup>;
}

interface LevelResources {
  levels: Uniforms;
  groups: Record<'mix' | 'cut' | 'view', GPUBindGroup>;
}

interface LayerResources {
  kind: SourceKind;
  source: Uniforms;
  settings: Uniforms;
}

interface Reads {
  effect: ReadonlyMap<
    string,
    Record<Exclude<LayerTexture, 'layerC'>, GPUBindGroup>
  >;
  composite: Record<
    Exclude<LayerTexture, 'layerC'>,
    Record<SceneTexture, GPUBindGroup>
  >;
  present: Record<SceneTexture, GPUBindGroup>;
  map: Record<SceneTexture, GPUBindGroup>;
  mesh: Record<SceneTexture, GPUBindGroup>;
}

interface Canvas {
  context: GPUCanvasContext;
  target: CanvasTarget;
}

export interface RecordFrames {
  destinationId: string;
  canvas: OffscreenCanvas;
  due(now: number): boolean;
  taken(now: number): void;
}

interface Recording {
  frames: RecordFrames;
  context: GPUCanvasContext;
}

type SlotKind = Warp['by'] | 'mask' | 'blend';

const SLOT_FLOATS: Record<SlotKind, number> = {
  pin: MAP_UNIFORM_FLOATS,
  mesh: MESH_UNIFORM_FLOATS,
  mask: OUTPUT_MASK_UNIFORM_FLOATS,
  blend: EDGE_BLEND_UNIFORM_FLOATS,
};

interface Pattern {
  key: string;
  texture: GPUTexture;
  groups: Record<Warp['by'], GPUBindGroup>;
}

interface MapSlot {
  buffer: GPUBuffer;
  group: GPUBindGroup;
}

interface SceneTextures {
  extent: RenderPlan['extent'];
  owned: GPUTexture[];
  layerA: GPUTexture;
  layerB: GPUTexture;
  sceneA: GPUTexture;
  sceneB: GPUTexture;
  views: Record<BaseTexture, GPUTextureView>;
  reads: Reads;
  extra: Map<ExtraTexture, { texture: GPUTexture; view: GPUTextureView }>;
  extraReads: Map<string, GPUBindGroup>;
}

interface SoftPipelines {
  spread?: GPURenderPipeline;
  combine: GPURenderPipeline;
}

type SoftRead = (
  key: string,
  pipeline: GPURenderPipeline,
  names: readonly (BaseTexture | ExtraTexture)[],
  sampled?: boolean,
) => GPUBindGroup;

type SoftInto = (name: BaseTexture | ExtraTexture, binding: Binding) => void;

interface EffectResources {
  definition: string;
  uniforms: Uniforms;
  file?: string | undefined;
  soft?: {
    pipelines: SoftPipelines;
    spread?: GPUBindGroup;
    combine: GPUBindGroup;
    across: Uniforms;
    down: Uniforms;
    acrossGroup: GPUBindGroup;
    downGroup: GPUBindGroup;
    pass?: SoftPass;
  };
}

function plainPipelines(
  effect: PlainEffect,
  make: (code: string) => GPURenderPipeline,
): { pipeline?: GPURenderPipeline; soft?: SoftPipelines } {
  const { fragment, soft } = effect;
  return {
    ...(fragment !== undefined && {
      pipeline: make(plainEffectShader(effect, fragment)),
    }),
    ...(soft && { soft: softPipelines(effect, soft, make) }),
  };
}

function softPipelines(
  effect: PlainEffect,
  soft: Soft,
  make: (code: string) => GPURenderPipeline,
): SoftPipelines {
  const { spread } = soft;
  return {
    ...(spread !== undefined && {
      spread: make(softSpreadShader(effect, { ...soft, spread })),
    }),
    combine: make(softCombineShader(effect, soft)),
  };
}

interface Pipelines {
  sources: Record<SourceKind, GPURenderPipeline>;
  effects: ReadonlyMap<
    string,
    {
      pipeline?: GPURenderPipeline;
      floats: number;
      soft?: SoftPipelines;
      file?: true;
      second?: true;
    }
  >;
  shrink: GPURenderPipeline;
  softShrink: GPURenderPipeline;
  softBell: GPURenderPipeline;
  history: GPURenderPipeline;
  window: GPURenderPipeline;
  windowStore: GPURenderPipeline;
  emitter: EmitterPipelines;
  masks: ReadonlyMap<
    string,
    {
      pipeline: GPURenderPipeline;
      floats: number;
      keepSlot: number | undefined;
    }
  >;
  maskRemember: GPURenderPipeline;
  maskBlur: GPURenderPipeline;
  maskCombine: GPURenderPipeline;
  maskMix: GPURenderPipeline;
  maskCut: GPURenderPipeline;
  maskView: GPURenderPipeline;
  composite: GPURenderPipeline;
  present: GPURenderPipeline;
  map: GPURenderPipeline;
  mesh: GPURenderPipeline;
  stageMap: GPURenderPipeline;
  stageMesh: GPURenderPipeline;
  outputMask: GPURenderPipeline;
  outputBlend: GPURenderPipeline;
  hand: GPURenderPipeline;
}

interface RenderedScene {
  plan: RenderPlan;
  textures: SceneTextures;
  frame: ReturnType<typeof sceneFrame>;
  histories: ReadonlyMap<EffectId, HistoryPass>;
  emitters: ReadonlyMap<EffectId, EmitterPass>;
  pictures: ReadonlyMap<LayerId, SourceId>;
}

interface Still {
  key: string;
  width: number;
  exact: boolean;
  done: (picture: Blob | undefined) => void;
}

interface ShaderStill {
  sourceId: SourceId;
  width: number;
  done: (picture: Blob | undefined) => void;
}

const SHADER_STILL_WAIT_MS = 2000;

const STILL_ENCODING = { type: 'image/webp', quality: 0.8 };

const EXACT_ENCODING = { type: 'image/png' };

interface Binding {
  pipeline: GPURenderPipeline;
  groups: GPUBindGroup[];
}

type MaskStep = Extract<
  FrameStep,
  { draw: 'mask' | 'blur' | 'combine' | 'mix' | 'cut' }
>;

const isMaskStep = (step: FrameStep): step is MaskStep =>
  step.draw === 'mask' ||
  step.draw === 'blur' ||
  step.draw === 'combine' ||
  step.draw === 'mix' ||
  step.draw === 'cut';

export class SceneRenderer {
  private readonly layers = new Map<LayerId, LayerResources>();
  private readonly effects = new Map<EffectId, EffectResources>();
  private readonly tables: FileTables;
  private readonly histories = new Map<EffectId, HistoryResources>();
  private readonly emitters = new Map<EffectId, EmitterResources>();
  private beat: number | undefined;
  private beatSeen: BeatSeen | undefined;
  private perBeat = DEFAULT_PER_BEAT;
  private fades: FadeFractionById = {};
  private reduceLevels: GPUBuffer[] | undefined;
  private readonly masks = new Map<string, MaskResources>();
  private remembered: { first: GPUBindGroup; kept: GPUBindGroup } | undefined;
  private readonly maskLevels = new Map<string, LevelResources>();
  private shownMask: string | undefined;
  private shownIn: string | undefined;
  private readonly pictures = new Map<SourceId, PictureSource>();
  private blank: GPUTexture | undefined;
  private planned = new Set<SourceId>();
  private renderPending = false;
  private onGpu = 0;
  private drawWhenDone = false;
  private prepare: (() => void) | undefined;
  private pace: Pace | undefined;
  private readonly ownGroups = new Map<string, GPUBindGroup>();
  private readonly say: (status: RenderStatus) => void;
  private readonly canvases = new Map<string, Canvas>();
  private recording: Recording | undefined;
  private outputs: OutputSnapshot[] = [];
  private stage: OutputSurface[] = [];
  private readonly patterns = new Map<string, Pattern>();
  private readonly mixGroups: Record<
    Warp['by'],
    WeakMap<GPUTexture, WeakMap<GPUTexture, GPUBindGroup>>
  > = { pin: new WeakMap(), mesh: new WeakMap() };
  private readonly slots: Record<SlotKind, MapSlot[]> = {
    pin: [],
    mesh: [],
    mask: [],
    blend: [],
  };
  private scenes = new Map<string, RenderedScene>();
  private preview: string | undefined;
  private held: string | undefined;
  private readonly carries: ReturnType<typeof memoryPairs>[] = [];
  private readonly stills: Still[] = [];
  private readonly shaderStills: ShaderStill[] = [];
  private costs: ((cost: FrameCost) => void) | undefined;
  private drawnListener: (key: string) => void = () => undefined;
  private presented: string | undefined;
  private toldDrawn: string | undefined;
  private timer: GpuTimer | undefined;
  private timed: FrameTimer | undefined;
  private uploads: FrameCost['uploads'] = [];
  private readonly shaders: ShaderPictures | undefined;
  private readonly handed = new Map<
    string,
    { canvas: OffscreenCanvas; context: GPUCanvasContext }
  >();

  private constructor(
    private readonly device: GPUDevice,
    private readonly canvasFormat: GPUTextureFormat,
    private readonly sampler: GPUSampler,
    private readonly pipelines: Pipelines,
    private readonly timing: boolean,
    report: (status: RenderStatus) => void,
    private readonly runner: ShaderRunner | undefined,
    gate: ((unproven: string[]) => void) | undefined,
  ) {
    this.say = onceEach(report);
    this.shaders =
      runner &&
      new ShaderPictures(
        runner,
        {
          copy: (sourceId, picture, size) => {
            this.copyShader(sourceId, picture, size);
          },
          clear: (sourceId) => {
            this.clearFrame(sourceId);
          },
        },
        gate,
      );
    this.tables = new FileTables(device, sampler);
    device.onuncapturederror = (event) => {
      this.say(statusOf(event.error));
    };
    void device.lost.then((info) => {
      this.say({ state: 'failed', detail: `GPU device lost: ${info.message}` });
    });
  }

  static async create(
    gpu: GPU | undefined,
    report: (status: RenderStatus) => void,
    runner?: ShaderRunner,
    gate?: (unproven: string[]) => void,
  ): Promise<SceneRenderer | undefined> {
    const adapter = await gpu?.requestAdapter();
    if (!gpu || !adapter) {
      report({ state: 'unavailable' });
      return undefined;
    }
    const timing = adapter.features.has(TIMING_FEATURE);
    const device = await adapter.requestDevice({
      requiredFeatures: timing ? [TIMING_FEATURE] : [],
    });
    const canvasFormat = gpu.getPreferredCanvasFormat();

    device.pushErrorScope('validation');
    const working = { format: WORKING_FORMAT };
    const over: GPUColorTargetState = {
      format: `${canvasFormat}-srgb` as GPUTextureFormat,
      blend: {
        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      },
    };
    const add: GPUColorTargetState = {
      format: `${canvasFormat}-srgb` as GPUTextureFormat,
      blend: {
        color: { srcFactor: 'one', dstFactor: 'one' },
        alpha: { srcFactor: 'one', dstFactor: 'one' },
      },
    };
    const warps = warpLayout(device);
    const pipelines = await builtTogether<Pipelines>((ask) => {
      const pipeline = (
        code: string,
        target: GPUColorTargetState,
        layout: GPUPipelineLayout | 'auto' = 'auto',
      ) =>
        ask(() => {
          const module = device.createShaderModule({ code });
          return device.createRenderPipelineAsync({
            layout,
            vertex: { module, entryPoint: 'vertex' },
            fragment: { module, entryPoint: 'fragment', targets: [target] },
          });
        });
      const sources = Object.fromEntries(
        Object.entries(SOURCE_KINDS).map(([kind, { shader }]) => [
          kind,
          pipeline(shader, working),
        ]),
      ) as Record<SourceKind, GPURenderPipeline>;
      return {
        sources,
        effects: new Map(
          EFFECTS.flatMap((effect) =>
            effect.kind === 'plain'
              ? [
                  [
                    effect.id,
                    {
                      floats: plainUniformFloats(effect),
                      ...(effect.file && { file: true as const }),
                      ...(effect.second && { second: true as const }),
                      ...plainPipelines(effect, (code) =>
                        pipeline(code, working),
                      ),
                    },
                  ] as const,
                ]
              : [],
          ),
        ),
        shrink: pipeline(SHRINK_SHADER, working),
        softShrink: pipeline(SOFT_SHRINK_SHADER, working),
        softBell: pipeline(SOFT_BELL_SHADER, working),
        history: pipeline(HISTORY_SHADER, working),
        window: pipeline(WINDOW_SHADER, working),
        windowStore: pipeline(WINDOW_STORE_SHADER, { format: WINDOW_FORMAT }),
        emitter: emitterPipelines(device, WORKING_FORMAT, ask),
        masks: new Map(
          MASKS.map((mask) => [
            mask.id,
            {
              pipeline: pipeline(maskShader(mask), { format: MASK_FORMAT }),
              floats: maskUniformFloats(mask),
              keepSlot: maskKeepSlot(mask),
            },
          ]),
        ),
        maskRemember: pipeline(MASK_REMEMBER_SHADER, working),
        maskBlur: pipeline(MASK_BLUR_SHADER, { format: MASK_FORMAT }),
        maskCombine: pipeline(MASK_COMBINE_SHADER, { format: MASK_FORMAT }),
        maskMix: pipeline(MASK_MIX_SHADER, working),
        maskCut: pipeline(MASK_CUT_SHADER, working),
        maskView: pipeline(MASK_VIEW_SHADER, working),
        composite: pipeline(COMPOSITE_SHADER, working),
        present: pipeline(PRESENT_SHADER, {
          format: `${canvasFormat}-srgb` as GPUTextureFormat,
        }),
        map: pipeline(MAP_SHADER, over, warps),
        mesh: pipeline(MESH_SHADER, over, warps),
        stageMap: pipeline(MAP_SHADER, add, warps),
        stageMesh: pipeline(MESH_SHADER, add, warps),
        outputMask: pipeline(OUTPUT_MASK_SHADER, over),
        outputBlend: pipeline(EDGE_BLEND_SHADER, over),
        hand: pipeline(HAND_SHADER, { format: HAND_FORMAT }),
      };
    });
    const renderer = new SceneRenderer(
      device,
      canvasFormat,
      device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
      pipelines,
      timing,
      report,
      runner,
      gate,
    );
    const error = await device.popErrorScope();
    if (error) {
      report(statusOf(error));
      return undefined;
    }
    return renderer;
  }

  setCanvas(id: string, target: CanvasTarget, canvas: OffscreenCanvas): void {
    const alpha = target.kind === 'stage' ? 'premultiplied' : 'opaque';
    const context = this.contextOf(canvas, alpha);
    if (!context) {
      this.say({
        state: 'failed',
        detail: 'The canvas has no WebGPU context.',
      });
      return;
    }
    this.canvases.set(id, { context, target });
    if (target.kind === 'preview') this.toldDrawn = undefined;
    this.scheduleRender();
  }

  outputSize(
    destinationId: string,
  ): { width: number; height: number } | undefined {
    const found = this.projected(destinationId);
    return found && { width: found.canvas.width, height: found.canvas.height };
  }

  private projected(destinationId: string): GPUCanvasContext | undefined {
    for (const { context, target } of this.canvases.values()) {
      if (
        target.kind === 'output' &&
        target.destinationId === destinationId &&
        target.monitor !== true
      ) {
        return context;
      }
    }
    return undefined;
  }

  record(frames: RecordFrames | undefined): void {
    this.recording?.context.unconfigure();
    this.recording = undefined;
    if (!frames) return;
    const context = this.contextOf(frames.canvas);
    if (!context) return;
    this.recording = { frames, context };
    this.scheduleRender();
  }

  private recordingDue(now: number): Recording | undefined {
    const recording = this.recording;
    if (!recording) return undefined;
    if (!this.projected(recording.frames.destinationId)) return undefined;
    return recording.frames.due(now) ? recording : undefined;
  }

  measure(listener: ((cost: FrameCost) => void) | undefined): void {
    this.costs = listener;
    this.uploads = [];
  }

  onPreviewDrawn(listener: (key: string) => void): void {
    this.drawnListener = listener;
  }

  private tellDrawn(key: string | undefined): void {
    if (key === undefined || key === this.toldDrawn) return;
    this.toldDrawn = key;
    this.drawnListener(key);
  }

  private contextOf(
    canvas: OffscreenCanvas,
    alphaMode: GPUCanvasAlphaMode = 'opaque',
  ): GPUCanvasContext | undefined {
    const context = canvas.getContext('webgpu');
    if (!context) return undefined;
    context.configure({
      device: this.device,
      format: this.canvasFormat,
      viewFormats: [`${this.canvasFormat}-srgb` as GPUTextureFormat],
      alphaMode,
    });
    return context;
  }

  private viewOf(context: GPUCanvasContext): GPUTextureView {
    return context.getCurrentTexture().createView({
      format: `${this.canvasFormat}-srgb` as GPUTextureFormat,
    });
  }

  takeStill(
    key: string,
    width: number,
    done: (picture: Blob | undefined) => void,
    exact: boolean,
  ): void {
    this.stills.push({ key, width, exact, done });
    this.scheduleRender();
  }

  private drawStill(
    encoder: GPUCommandEncoder,
    still: Still,
    results: ReadonlyMap<string, SceneTexture>,
  ): OffscreenCanvas | undefined {
    const scene = this.scenes.get(still.key);
    if (!scene) return undefined;
    const { width, height } = scene.plan.extent;
    const canvas = new OffscreenCanvas(
      still.width,
      Math.max(1, Math.round((still.width * height) / width)),
    );
    const context = this.contextOf(canvas);
    if (!context) return undefined;
    this.drawResult(encoder, this.viewOf(context), still.key, results, {
      kind: 'still',
    });
    return canvas;
  }

  resize(id: string, width: number, height: number): void {
    const canvas = this.canvases.get(id)?.context.canvas;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    this.scheduleRender();
  }

  release(id: string): void {
    this.canvases.get(id)?.context.unconfigure();
    this.canvases.delete(id);
  }

  setOutputs(outputs: OutputSnapshot[]): void {
    this.outputs = outputs;
    const wanted = new Map<string, OutputSnapshot>();
    for (const output of outputs) {
      if (output.pattern !== undefined)
        wanted.set(output.destinationId, output);
    }
    for (const [id, pattern] of this.patterns) {
      const output = wanted.get(id);
      if (output && patternKey(output) === pattern.key) continue;
      pattern.texture.destroy();
      this.patterns.delete(id);
    }
    for (const [id, output] of wanted) {
      if (!this.patterns.has(id))
        this.patterns.set(id, this.createPattern(output));
    }
    this.scheduleRender();
  }

  setScenes(
    plans: readonly { key: string; plan: RenderPlan }[],
    preview: string | undefined,
    held?: string,
    rename?: (id: string) => string,
  ): void {
    const before = { key: this.preview, renders: this.scenes };
    this.scenes = this.sceneTextures(plans);
    this.preview = preview;
    this.held = held;
    if (rename) this.carryFrom(before, plans, rename);
    this.dropStale(plans.map(({ plan }) => plan));
    this.dropHanded();
    this.shaders?.setScenes(plans, held);
    for (const { plan } of plans) {
      for (const pass of plan.layers) {
        this.writeLayer(pass);
        this.writeMasks(pass.layerId, pass.masks);
      }
      for (const effect of plannedEffects(plan)) this.writeEffect(effect, plan);
    }
    this.scheduleRender();
  }

  private sceneTextures(
    plans: readonly { key: string; plan: RenderPlan }[],
  ): Map<string, RenderedScene> {
    const next = new Map<string, RenderedScene>();
    for (const { key, plan } of plans) {
      const known = this.scenes.get(key)?.textures;
      const textures =
        fitting(known, plan.extent) ?? this.createTextures(plan.extent);
      if (!masked(plan) && !softens(plan)) this.dropExtras(textures);
      next.set(key, {
        plan,
        textures,
        frame: sceneFrame(plan),
        histories: passesOf(plan, 'history'),
        emitters: passesOf(plan, 'emitter'),
        pictures: pictureLayers(plan, key),
      });
    }
    const kept = new Set([...next.values()].map(({ textures }) => textures));
    for (const { textures } of this.scenes.values()) {
      if (!kept.has(textures)) destroyAll(textures);
    }
    return next;
  }

  private carryFrom(
    before: { key: string | undefined; renders: ReadonlyMap<string, unknown> },
    plans: readonly { key: string; plan: RenderPlan }[],
    rename: (id: string) => string,
  ): void {
    const shown = plans.find(({ key }) => key === this.preview);
    if (!shown || before.renders.has(shown.key)) return;
    const pairs = memoryPairs(shown.plan, rename);
    if (plans.some(({ key }) => key === before.key)) {
      this.carries.push(pairs);
      return;
    }
    if (before.key !== undefined) {
      this.movePictures(shown.plan, before.key, shown.key);
    }
    for (const pair of pairs.histories) {
      resign(moveKept(this.histories, pair), pair.signature);
    }
    for (const pair of pairs.emitters) {
      resign(moveKept(this.emitters, pair), pair.signature);
    }
    for (const pair of pairs.masks) moveKept(this.masks, pair);
  }

  private copyCarried(encoder: GPUCommandEncoder): void {
    for (const pairs of this.carries.splice(0)) {
      for (const pair of pairs.histories) this.copyHistory(encoder, pair);
      for (const pair of pairs.emitters) this.copyEmitter(encoder, pair);
      for (const pair of pairs.masks) this.copyPast(encoder, pair);
    }
  }

  private copyEmitter(encoder: GPUCommandEncoder, { to, from }: Carried): void {
    const old = this.emitters.get(from as EffectId);
    const made = this.emitters.get(to as EffectId);
    if (!old || !made) return;
    const { particles, pieces, deaths, field } = old;
    encoder.copyBufferToBuffer(particles, 0, made.particles, 0, particles.size);
    encoder.copyBufferToBuffer(pieces, 0, made.pieces, 0, pieces.size);
    encoder.copyBufferToBuffer(deaths, 0, made.deaths, 0, deaths.size);
    encoder.copyTextureToTexture({ texture: field }, { texture: made.past }, [
      field.width,
      field.height,
    ]);
    made.state = { ...old.state };
    made.emptied = false;
    if (old.told) this.device.queue.writeBuffer(made.tick, 0, old.told);
    made.told = old.told;
  }

  private copyPast(encoder: GPUCommandEncoder, { to, from }: Carried): void {
    const before = this.masks.get(from);
    const old = before?.past;
    const made = this.masks.get(to);
    if (!old || !made) return;
    made.lastDrawnMs = before.lastDrawnMs;
    const { past } = this.pastFor(made, old.extent);
    encoder.copyTextureToTexture(
      { texture: old.texture },
      { texture: past.texture },
      [old.extent.width, old.extent.height],
    );
  }

  private copyHistory(encoder: GPUCommandEncoder, { to, from }: Carried): void {
    const old = this.histories.get(from as EffectId);
    const made = this.histories.get(to as EffectId);
    if (!old || !made || old.frames.length !== made.frames.length) return;
    if (!fitting(made, old.extent)) return;
    old.frames.forEach((frame, slot) => {
      const into = made.frames[slot];
      if (!into) return;
      encoder.copyTextureToTexture({ texture: frame }, { texture: into }, [
        frame.width,
        frame.height,
      ]);
    });
    made.state = { ...old.state };
    const { written } = old.uniforms;
    if (written) this.write(made.uniforms, new Float32Array(written));
  }

  private dropStale(plans: readonly RenderPlan[]): void {
    const all = plans.map(plannedIds);
    const layers = all.flatMap((ids) => ids.layers);
    for (const id of staleIds(this.layers.keys(), layers)) this.dropLayer(id);
    const effects = all.flatMap((ids) => ids.effects);
    for (const id of staleIds(this.effects.keys(), effects)) {
      this.dropEffect(id);
    }
    for (const id of staleIds(this.histories.keys(), effects)) {
      this.dropHistory(id);
    }
    for (const id of staleIds(this.emitters.keys(), effects)) {
      this.dropEmitter(id);
    }
    const masks = plans.map(plannedMasks);
    const keys = masks.flatMap((planned) => planned.masks);
    for (const key of staleIds(this.masks.keys(), keys)) this.dropMask(key);
    const owners = masks.flatMap((planned) => planned.owners);
    for (const owner of staleIds(this.maskLevels.keys(), owners)) {
      this.dropLevels(owner);
    }
    this.planned = new Set(plans.flatMap(pictureSources));
    for (const [id, source] of this.pictures) {
      if (!this.takesFrames(id)) dropWaiting(source, PICTURE_SLOTS);
    }
  }

  private takesFrames(sourceId: SourceId): boolean {
    return this.planned.has(sourceId) || sourceId === TEXT_PREVIEW_SOURCE_ID;
  }

  setFrame(sourceId: SourceId, slot: PictureSlot, frame: PictureFrame): void {
    const [width, height] = frameSize(frame);
    if (!this.takesFrames(sourceId) || width === 0 || height === 0) {
      frame.close();
      return;
    }
    const source = this.pictureSource(sourceId);
    source.waiting[slot]?.close();
    source.waiting[slot] = frame;
    this.scheduleRender();
  }

  private copyWaiting(): void {
    for (const [sourceId, source] of this.pictures) {
      for (const slot of PICTURE_SLOTS) {
        const frame = source.waiting[slot];
        if (!frame) continue;
        source.waiting[slot] = undefined;
        try {
          this.copyFrame(sourceId, slot, frame);
        } finally {
          frame.close();
        }
      }
    }
  }

  private copyFrame(
    sourceId: SourceId,
    slot: PictureSlot,
    frame: PictureFrame,
  ): void {
    const [width, height] = frameSize(frame);
    const picture = this.pictureFor(sourceId, slot, width, height);
    const before = performance.now();
    this.device.queue.copyExternalImageToTexture(
      { source: frame },
      {
        texture: picture.texture,
        colorSpace: 'srgb',
        premultipliedAlpha: false,
      },
      [width, height],
    );
    if (this.costs) {
      this.uploads.push({ sourceId, ms: performance.now() - before });
    }
  }

  takeShaderStill(
    sourceId: SourceId,
    width: number,
    done: (picture: Blob | undefined) => void,
  ): void {
    const still: ShaderStill = { sourceId, width, done };
    this.shaderStills.push(still);
    setTimeout(() => {
      const at = this.shaderStills.indexOf(still);
      if (at < 0) return;
      this.shaderStills.splice(at, 1);
      done(undefined);
    }, SHADER_STILL_WAIT_MS);
    this.scheduleRender();
  }

  private answerShaderStills(
    sourceId: SourceId,
    { source, origin }: ShaderPicture,
    size: { width: number; height: number },
  ): void {
    for (const still of this.shaderStills.filter(
      (entry) => entry.sourceId === sourceId,
    )) {
      this.shaderStills.splice(this.shaderStills.indexOf(still), 1);
      const canvas = new OffscreenCanvas(
        still.width,
        Math.max(1, Math.round((still.width * size.height) / size.width)),
      );
      canvas
        .getContext('2d')
        ?.drawImage(
          source,
          origin[0],
          origin[1],
          size.width,
          size.height,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      encodeStill(canvas, false, still.done);
    }
  }

  private copyShader(
    sourceId: SourceId,
    { source, origin }: ShaderPicture,
    { width, height }: { width: number; height: number },
  ): void {
    const drawnFor = pictureSource(sourceId);
    this.answerShaderStills(drawnFor, { source, origin }, { width, height });
    const picture = this.pictureFor(sourceId, 0, width, height);
    const before = performance.now();
    this.device.queue.copyExternalImageToTexture(
      { source, origin },
      {
        texture: picture.texture,
        colorSpace: 'srgb',
        premultipliedAlpha: false,
      },
      [width, height],
    );
    if (this.costs) {
      this.uploads.push({
        sourceId: drawnFor,
        ms: performance.now() - before,
      });
    }
  }

  allowShaders(keys: readonly string[]): void {
    this.shaders?.allow(keys);
  }

  holdShaders(held: ShaderHold): void {
    this.shaders?.hold(held);
  }

  checkShaders(
    fragments: readonly string[],
    done: (logs: (string | undefined)[]) => void,
  ): void {
    const { runner } = this;
    void Promise.all(
      fragments.map(
        (fragment) => runner?.check(fragment) ?? Promise.resolve(NO_WEBGL),
      ),
    ).then(done);
  }

  clearFrame(sourceId: SourceId, slot?: PictureSlot): void {
    const source = this.pictures.get(sourceId);
    if (!source) return;
    dropWaiting(source, slot === undefined ? PICTURE_SLOTS : [slot]);
    if (slot === undefined) {
      for (const picture of source.slots) picture?.texture.destroy();
      this.pictures.delete(sourceId);
    } else {
      source.slots[slot]?.texture.destroy();
      source.slots[slot] = undefined;
      source.group = undefined;
    }
    this.scheduleRender();
  }

  setMix(sourceId: SourceId, mix: PictureMix): void {
    if (!this.planned.has(sourceId)) return;
    this.pictureSource(sourceId).mix = mix;
    this.scheduleRender();
  }

  private pictureSource(sourceId: SourceId): PictureSource {
    const known = this.pictures.get(sourceId);
    if (known) return known;
    const made: PictureSource = {
      slots: [undefined, undefined],
      waiting: [undefined, undefined],
      mix: FIRST_SLOT,
      group: undefined,
    };
    this.pictures.set(sourceId, made);
    return made;
  }

  private pictureFor(
    sourceId: SourceId,
    slot: PictureSlot,
    width: number,
    height: number,
  ): Picture {
    const source = this.pictureSource(sourceId);
    const known = source.slots[slot];
    if (known?.width === width && known.height === height) return known;
    known?.texture.destroy();
    const texture = this.device.createTexture({
      size: [width, height],
      format: PICTURE_FORMAT,
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const picture = { texture, width, height };
    source.slots[slot] = picture;
    source.group = undefined;
    return picture;
  }

  private pictureGroup(source: PictureSource): GPUBindGroup {
    if (source.group) return source.group;
    this.blank ??= this.device.createTexture({
      size: [1, 1],
      format: PICTURE_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    const blank = this.blank;
    const view = (picture: Picture | undefined) =>
      (picture?.texture ?? blank).createView();
    source.group = this.device.createBindGroup({
      layout: this.pipelines.sources.picture.getBindGroupLayout(1),
      entries: [
        { binding: 0, resource: this.sampler },
        { binding: 1, resource: view(source.slots[0]) },
        { binding: 2, resource: view(source.slots[1]) },
      ],
    });
    return source.group;
  }

  private createPattern(output: OutputSnapshot): Pattern {
    const { width, height } = PATTERN_SIZE;
    const drawing = new OffscreenCanvas(width, height);
    const context = drawing.getContext('2d');
    if (context && output.pattern !== undefined) {
      drawTestPattern(context, output.pattern, output.name);
    }
    const texture = this.device.createTexture({
      size: [width, height],
      format: PICTURE_FORMAT,
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture(
      { source: drawing },
      { texture, colorSpace: 'srgb', premultipliedAlpha: true },
      [width, height],
    );
    const groupFor = (pipeline: GPURenderPipeline) =>
      this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: this.pictureEntries(texture, texture),
      });
    return {
      key: patternKey(output),
      texture,
      groups: {
        pin: groupFor(this.pipelines.map),
        mesh: groupFor(this.pipelines.mesh),
      },
    };
  }

  private pictureEntries(
    picture: GPUTexture,
    other: GPUTexture,
  ): GPUBindGroupEntry[] {
    return [
      { binding: 0, resource: this.sampler },
      { binding: 1, resource: picture.createView() },
      { binding: 2, resource: other.createView() },
    ];
  }

  private mapSlot(kind: SlotKind, index: number): MapSlot {
    const slots = this.slots[kind];
    const known = slots[index];
    if (known) return known;
    const buffer = this.uniforms(SLOT_FLOATS[kind]).buffer;
    const slot = {
      buffer,
      group: this.slotGroup(kind, buffer),
    };
    slots[index] = slot;
    return slot;
  }

  private slotGroup(kind: SlotKind, buffer: GPUBuffer): GPUBindGroup {
    if (kind === 'mask') {
      return this.uniformGroup(this.pipelines.outputMask, 0, buffer);
    }
    if (kind === 'blend') {
      return this.uniformGroup(this.pipelines.outputBlend, 0, buffer);
    }
    return this.uniformGroup(this.warpPipeline(kind), 1, buffer);
  }

  private warpPipeline(by: Warp['by']): GPURenderPipeline {
    return by === 'pin' ? this.pipelines.map : this.pipelines.mesh;
  }

  resetHistory(effects?: readonly string[], keys?: readonly string[]): void {
    for (const [id, history] of this.histories) {
      if (resets(id, { effects, keys })) history.state = freshHistory();
    }
    for (const [id, emitter] of this.emitters) {
      if (!resets(id, { effects, keys })) continue;
      emitter.state = freshEmitter();
      emitter.emptied = true;
    }
    this.scheduleRender();
  }

  setBeat(beat: number, now = performance.now()): void {
    const seen = { beat, now };
    const perBeat = beatLength(this.beatSeen, seen);
    this.beat = beat;
    this.beatSeen = seen;
    if (perBeat !== undefined) this.perBeat = perBeat;
  }

  setTable(file: string, table: CubeLut | undefined): void {
    this.tables.set(file, table);
    this.scheduleRender();
  }

  setStage(surfaces: OutputSurface[]): void {
    this.stage = surfaces;
    this.scheduleRender();
  }

  setFades(progress: FadeFractionById): void {
    this.fades = progress;
    this.scheduleRender();
  }

  private steady(): boolean {
    const running = [...this.scenes].filter(([key]) => key !== this.held);
    return steadyFrames(running.map(([, { plan }]) => plan));
  }

  private scheduleRender(): void {
    if (this.renderPending) return;
    this.renderPending = true;
    nextFrame(() => {
      const next = this.pace && paced(this.pace, performance.now());
      if (next === undefined && this.pace) {
        this.renderPending = false;
        this.scheduleRender();
        return;
      }
      if (this.onGpu >= MAX_FRAMES_ON_GPU) {
        this.drawWhenDone = true;
        return;
      }
      this.pace = next;
      const prepare = this.prepare;
      this.prepare = undefined;
      try {
        prepare?.();
      } finally {
        this.renderPending = false;
      }
      this.render();
    });
  }

  private frameDone(): void {
    this.onGpu -= 1;
    if (!this.drawWhenDone) return;
    this.drawWhenDone = false;
    this.renderPending = false;
    this.scheduleRender();
  }

  setFrameRate(rate: FrameRate): void {
    this.pace = { rate, due: undefined };
  }

  beforeNextDraw(prepare: () => void): void {
    this.prepare = prepare;
    this.scheduleRender();
  }

  private writePictures({ plan, pictures }: RenderedScene): void {
    for (const { layerId, source } of plan.layers) {
      if (source.kind !== 'picture') continue;
      const sourceId = pictures.get(layerId);
      const picture = sourceId && this.pictureOf(sourceId);
      const resources = this.layers.get(layerId);
      if (!picture || !resources) continue;
      this.write(
        resources.source,
        packPictureUniforms({
          fit: source.fit,
          mirror: source.mirror,
          slots: picture.slots,
          frame: plan.extent,
          mix: picture.mix,
        }),
      );
    }
  }

  private createTextures(extent: RenderPlan['extent']): SceneTextures {
    const owned: GPUTexture[] = [];
    const texture = () => {
      const created = this.device.createTexture({
        size: [extent.width, extent.height],
        format: WORKING_FORMAT,
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT |
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_SRC |
          GPUTextureUsage.COPY_DST,
      });
      owned.push(created);
      return created;
    };
    const layerA = texture();
    const layerB = texture();
    const sceneA = texture();
    const sceneB = texture();
    const group = (pipeline: GPURenderPipeline, entries: GPUBindGroupEntry[]) =>
      this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries,
      });
    const sampled = (read: GPUTexture): GPUBindGroupEntry[] => [
      { binding: 0, resource: this.sampler },
      { binding: 1, resource: read.createView() },
    ];
    const pictured = (read: GPUTexture) => this.pictureEntries(read, read);
    const loaded = (...reads: GPUTexture[]): GPUBindGroupEntry[] =>
      reads.map((read, binding) => ({ binding, resource: read.createView() }));
    const { effects, composite, present, map, mesh } = this.pipelines;
    const blendOver = (layer: GPUTexture) => ({
      sceneA: group(composite, loaded(layer, sceneA)),
      sceneB: group(composite, loaded(layer, sceneB)),
    });
    return {
      extent,
      owned,
      layerA,
      layerB,
      sceneA,
      sceneB,
      views: {
        layerA: layerA.createView(),
        layerB: layerB.createView(),
        sceneA: sceneA.createView(),
        sceneB: sceneB.createView(),
      },
      extra: new Map(),
      extraReads: new Map(),
      reads: {
        effect: new Map(
          [...effects].flatMap(([definition, { pipeline, second }]) =>
            pipeline && !second
              ? [
                  [
                    definition,
                    {
                      layerA: group(pipeline, loaded(layerA)),
                      layerB: group(pipeline, loaded(layerB)),
                    },
                  ] as const,
                ]
              : [],
          ),
        ),
        composite: { layerA: blendOver(layerA), layerB: blendOver(layerB) },
        present: {
          sceneA: group(present, sampled(sceneA)),
          sceneB: group(present, sampled(sceneB)),
        },
        map: {
          sceneA: group(map, pictured(sceneA)),
          sceneB: group(map, pictured(sceneB)),
        },
        mesh: {
          sceneA: group(mesh, pictured(sceneA)),
          sceneB: group(mesh, pictured(sceneB)),
        },
      },
    };
  }

  private named(
    textures: SceneTextures,
    name: BaseTexture | ExtraTexture,
  ): { texture: GPUTexture; view: GPUTextureView } {
    if (isBase(name)) {
      return { texture: textures[name], view: textures.views[name] };
    }
    const known = textures.extra.get(name);
    if (known) return known;
    const { format, scale } = extraSpec(name);
    const texture = this.device.createTexture({
      size: [
        Math.max(1, Math.ceil(textures.extent.width * scale)),
        Math.max(1, Math.ceil(textures.extent.height * scale)),
      ],
      format,
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_SRC |
        GPUTextureUsage.COPY_DST,
    });
    textures.owned.push(texture);
    const made = { texture, view: texture.createView() };
    textures.extra.set(name, made);
    return made;
  }

  private dropExtras(textures: SceneTextures): void {
    for (const { texture } of textures.extra.values()) {
      texture.destroy();
      textures.owned.splice(textures.owned.indexOf(texture), 1);
    }
    textures.extra.clear();
    textures.extraReads.clear();
  }

  private extraRead(
    textures: SceneTextures,
    key: string,
    pipeline: GPURenderPipeline,
    names: readonly (BaseTexture | ExtraTexture)[],
    sampled = false,
  ): GPUBindGroup {
    const known = textures.extraReads.get(key);
    if (known) return known;
    const first = sampled ? 1 : 0;
    const group = this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        ...(sampled ? [{ binding: 0, resource: this.sampler }] : []),
        ...names.map((name, index) => ({
          binding: first + index,
          resource: this.named(textures, name).view,
        })),
      ],
    });
    textures.extraReads.set(key, group);
    return group;
  }

  showMask(effectId: string | undefined): void {
    this.shownMask = effectId;
    this.scheduleRender();
  }

  private uniforms(floats: number): Uniforms {
    return {
      buffer: this.device.createBuffer({
        size: floats * 4,
        usage: UNIFORM_USAGE,
      }),
      written: undefined,
    };
  }

  private write(uniforms: Uniforms, numbers: Float32Array<ArrayBuffer>): void {
    if (sameNumbers(numbers, uniforms.written)) return;
    this.device.queue.writeBuffer(uniforms.buffer, 0, numbers);
    uniforms.written = numbers;
  }

  private uniformGroup(
    pipeline: GPURenderPipeline,
    index: number,
    buffer: GPUBuffer,
  ): GPUBindGroup {
    return this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(index),
      entries: [{ binding: 0, resource: { buffer } }],
    });
  }

  private dropLayer(id: LayerId): void {
    const resources = this.layers.get(id);
    if (!resources) return;
    resources.source.buffer.destroy();
    resources.settings.buffer.destroy();
    this.layers.delete(id);
    this.ownGroups.delete(groupKey('source', id));
    this.ownGroups.delete(groupKey('composite', id));
  }

  private dropEffect(id: EffectId): void {
    this.effects.get(id)?.uniforms.buffer.destroy();
    this.effects.delete(id);
    this.ownGroups.delete(groupKey('effect', id));
  }

  private dropMask(key: string): void {
    const mask = this.masks.get(key);
    if (!mask) return;
    mask.past?.texture.destroy();
    for (const part of ['settings', 'across', 'down', 'combine'] as const) {
      mask[part].buffer.destroy();
    }
    this.masks.delete(key);
  }

  private dropLevels(owner: string): void {
    this.maskLevels.get(owner)?.levels.buffer.destroy();
    this.maskLevels.delete(owner);
  }

  private maskFor(key: string, draw: MaskDraw): MaskResources | undefined {
    const known = this.masks.get(key);
    if (known?.definition === draw.definition) return known;
    this.dropMask(key);
    const drawn = this.pipelines.masks.get(draw.definition);
    if (!drawn) return undefined;
    const { maskBlur, maskCombine } = this.pipelines;
    const settings = this.uniforms(drawn.floats);
    const across = this.uniforms(4);
    const down = this.uniforms(4);
    const combine = this.uniforms(4);
    const made: MaskResources = {
      definition: draw.definition,
      past: undefined,
      planned: draw.uniforms,
      holdSeconds: 0,
      lastDrawnMs: undefined,
      settings,
      across,
      down,
      combine,
      groups: {
        settings: this.uniformGroup(drawn.pipeline, 1, settings.buffer),
        across: this.uniformGroup(maskBlur, 1, across.buffer),
        down: this.uniformGroup(maskBlur, 1, down.buffer),
        combine: this.uniformGroup(maskCombine, 1, combine.buffer),
      },
    };
    this.masks.set(key, made);
    return made;
  }

  private pastFor(
    resources: MaskResources,
    extent: RenderPlan['extent'],
  ): { past: Past; fresh: boolean } {
    const known = fitting(resources.past, extent);
    if (known) return { past: known, fresh: false };
    resources.past?.texture.destroy();
    const texture = this.device.createTexture({
      size: [extent.width, extent.height],
      format: WORKING_FORMAT,
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.COPY_SRC |
        GPUTextureUsage.COPY_DST,
    });
    const past: Past = {
      texture,
      view: texture.createView(),
      extent,
      reads: new WeakMap(),
      keeps: new WeakMap(),
    };
    resources.past = past;
    return { past, fresh: true };
  }

  private rememberLevels(): { first: GPUBindGroup; kept: GPUBindGroup } {
    if (this.remembered) return this.remembered;
    const level = (keep: number) => {
      const uniforms = this.uniforms(4);
      this.write(uniforms, new Float32Array([keep, 0, 0, 0]));
      return this.uniformGroup(this.pipelines.maskRemember, 1, uniforms.buffer);
    };
    this.remembered = { first: level(0), kept: level(1) };
    return this.remembered;
  }

  private drawRemembering(
    encoder: GPUCommandEncoder,
    step: Extract<FrameStep, { draw: 'mask' }>,
    textures: SceneTextures,
    owner: DrawOwner,
    { held, now }: { held: boolean; now: number },
  ): boolean {
    const resources = this.masks.get(maskKey(step));
    const kind = resources && this.pipelines.masks.get(resources.definition);
    if (!resources || kind?.keepSlot === undefined) return false;
    this.writeKept(resources, kind.keepSlot, { held, now });
    const input = this.named(textures, step.input).texture;
    const drawn = this.named(textures, step.target);
    const { past, fresh } = this.pastFor(resources, textures.extent);
    const { maskRemember } = this.pipelines;
    const { keeps, reads } = this.pastGroups(past, input, drawn.texture, kind);
    const levels = this.rememberLevels();
    const keep = (level: GPUBindGroup) => {
      this.draw(
        encoder,
        past.view,
        step,
        { pipeline: maskRemember, groups: [keeps.group, level] },
        owner,
      );
    };
    if (fresh) keep(levels.first);
    this.draw(
      encoder,
      drawn.view,
      step,
      { pipeline: kind.pipeline, groups: [reads, resources.groups.settings] },
      owner,
    );
    if (fresh || !held) keep(levels.kept);
    return true;
  }

  private writeKept(
    resources: MaskResources,
    slot: number,
    { held, now }: { held: boolean; now: number },
  ): void {
    const seconds = held
      ? FIRST_FRAME_SECONDS
      : frameSeconds(resources.lastDrawnMs, now);
    if (!held) resources.lastDrawnMs = now;
    const numbers = new Float32Array(resources.planned);
    numbers[slot] = keptPerFrame(resources.holdSeconds, seconds);
    this.write(resources.settings, numbers);
  }

  private pastGroups(
    past: Past,
    input: GPUTexture,
    mask: GPUTexture,
    kind: { pipeline: GPURenderPipeline },
  ): { keeps: { mask: GPUTexture; group: GPUBindGroup }; reads: GPUBindGroup } {
    const group = (pipeline: GPURenderPipeline, second: GPUTexture) =>
      this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: input.createView() },
          { binding: 1, resource: second.createView() },
        ],
      });
    const known = past.keeps.get(input);
    const keeps =
      known?.mask === mask
        ? known
        : { mask, group: group(this.pipelines.maskRemember, mask) };
    past.keeps.set(input, keeps);
    const reads = past.reads.get(input) ?? group(kind.pipeline, past.texture);
    past.reads.set(input, reads);
    return { keeps, reads };
  }

  private levelsFor(owner: string): LevelResources {
    const known = this.maskLevels.get(owner);
    if (known) return known;
    const { maskMix, maskCut, maskView } = this.pipelines;
    const levels = this.uniforms(4);
    const made: LevelResources = {
      levels,
      groups: {
        mix: this.uniformGroup(maskMix, 1, levels.buffer),
        cut: this.uniformGroup(maskCut, 1, levels.buffer),
        view: this.uniformGroup(maskView, 1, levels.buffer),
      },
    };
    this.maskLevels.set(owner, made);
    return made;
  }

  private writeMasks(owner: string, stack: MaskStack | undefined): void {
    if (!stack) {
      this.dropLevels(owner);
      return;
    }
    this.write(this.levelsFor(owner).levels, stack.levels);
    for (const draw of stack.draws) {
      const resources = this.maskFor(
        maskKey({ owner, index: draw.index }),
        draw,
      );
      if (!resources) {
        this.dropLevels(owner);
        continue;
      }
      resources.planned = draw.uniforms;
      if (draw.remembers) resources.holdSeconds = draw.remembers.holdSeconds;
      else this.write(resources.settings, draw.uniforms);
      this.write(resources.combine, draw.combine);
      if (!draw.blur) continue;
      this.write(resources.across, draw.blur.across);
      this.write(resources.down, draw.blur.down);
    }
  }

  private dropEmitter(id: EffectId): void {
    const emitter = this.emitters.get(id);
    if (!emitter) return;
    destroyEmitter(emitter);
    this.emitters.delete(id);
  }

  private emitterFor(pass: EmitterPass): EmitterResources {
    const known = this.emitters.get(pass.effectId);
    if (known?.signature === pass.signature) return known;
    this.dropEmitter(pass.effectId);
    const made = createEmitter(
      this.device,
      this.pipelines.emitter,
      (this.reduceLevels ??= reduceLevels(this.device)),
      pass.signature,
    );
    this.device.queue.writeBuffer(
      made.settings,
      0,
      packEmitterSettings(pass.parameters),
    );
    this.emitters.set(pass.effectId, made);
    return made;
  }

  private dropHistory(id: EffectId): void {
    const history = this.histories.get(id);
    if (!history) return;
    history.uniforms.buffer.destroy();
    history.store.uniforms.buffer.destroy();
    for (const frame of history.frames) frame.destroy();
    this.histories.delete(id);
  }

  private historyFor(pass: HistoryPass, extent: RenderPlan['extent']): void {
    const known = this.histories.get(pass.effectId);
    if (known?.signature === pass.signature && fitting(known, extent)) return;
    this.dropHistory(pass.effectId);
    const uniforms = this.uniforms(HISTORY_UNIFORM_FLOATS);
    const stored = this.uniforms(HISTORY_UNIFORM_FLOATS);
    const window = historyFile(pass.definition)?.store === 'window';
    const kept = window ? windowExtent(extent) : extent;
    const reader = window ? this.pipelines.window : this.pipelines.history;
    const frames = Array.from({ length: historyFrames(pass.definition) }, () =>
      this.device.createTexture({
        size: [kept.width, kept.height],
        format: window ? WINDOW_FORMAT : WORKING_FORMAT,
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_SRC |
          GPUTextureUsage.COPY_DST |
          GPUTextureUsage.RENDER_ATTACHMENT,
      }),
    );
    this.histories.set(pass.effectId, {
      uniforms,
      group: this.uniformGroup(reader, 1, uniforms.buffer),
      store: {
        uniforms: stored,
        group: this.uniformGroup(this.pipelines.history, 1, stored.buffer),
      },
      signature: pass.signature,
      extent,
      frames,
      reads: new WeakMap(),
      state: freshHistory(),
      window: window ? new WeakMap() : undefined,
    });
  }

  private createLayer(id: LayerId, kind: SourceKind): LayerResources {
    const source = this.uniforms(SOURCE_KINDS[kind].floats);
    const settings = this.uniforms(4);
    const resources: LayerResources = { kind, source, settings };
    this.ownGroups.set(
      groupKey('source', id),
      this.uniformGroup(this.pipelines.sources[kind], 0, source.buffer),
    );
    this.ownGroups.set(
      groupKey('composite', id),
      this.uniformGroup(this.pipelines.composite, 1, settings.buffer),
    );
    this.layers.set(id, resources);
    return resources;
  }

  private createEffect(id: EffectId, definition: string): Uniforms | undefined {
    const drawn = this.pipelines.effects.get(definition);
    if (!drawn) return undefined;
    const uniforms = this.uniforms(drawn.floats);
    const group = (pipeline: GPURenderPipeline) =>
      this.uniformGroup(pipeline, 1, uniforms.buffer);
    if (drawn.pipeline) {
      this.ownGroups.set(groupKey('effect', id), group(drawn.pipeline));
    }
    const { soft } = drawn;
    this.effects.set(id, {
      definition,
      uniforms,
      ...(soft && { soft: this.softResources(soft, group) }),
    });
    return uniforms;
  }

  private softResources(
    pipelines: SoftPipelines,
    group: (pipeline: GPURenderPipeline) => GPUBindGroup,
  ): NonNullable<EffectResources['soft']> {
    const { softBell } = this.pipelines;
    const across = this.uniforms(4);
    const down = this.uniforms(4);
    return {
      pipelines,
      ...(pipelines.spread && { spread: group(pipelines.spread) }),
      combine: group(pipelines.combine),
      across,
      down,
      acrossGroup: this.uniformGroup(softBell, 1, across.buffer),
      downGroup: this.uniformGroup(softBell, 1, down.buffer),
    };
  }

  private layerResources(pass: LayerPass): LayerResources {
    const known = this.layers.get(pass.layerId);
    if (known?.kind === pass.source.kind) return known;
    this.dropLayer(pass.layerId);
    return this.createLayer(pass.layerId, pass.source.kind);
  }

  private writeLayer(pass: LayerPass): void {
    const resources = this.layerResources(pass);
    if (pass.source.kind !== 'picture') {
      this.write(resources.source, pass.source.uniforms);
    }
    this.write(
      resources.settings,
      new Float32Array([pass.opacity, BLEND_MODES.indexOf(pass.blend), 0, 0]),
    );
  }

  private writeEffect(pass: EffectPass, plan: RenderPlan): void {
    this.writeMasks(pass.effectId, pass.masks);
    if (pass.kind === 'history') {
      this.historyFor(pass, plan.extent);
      return;
    }
    if (pass.kind === 'emitter') {
      this.device.queue.writeBuffer(
        this.emitterFor(pass).settings,
        0,
        packEmitterSettings(pass.parameters),
      );
      return;
    }
    const uniforms =
      this.effects.get(pass.effectId)?.uniforms ??
      this.createEffect(pass.effectId, pass.definition);
    if (uniforms) this.write(uniforms, pass.uniforms);
    const resources = this.effects.get(pass.effectId);
    if (resources) resources.file = pass.file;
    const soft = resources?.soft;
    if (!soft || !pass.soft) return;
    soft.pass = pass.soft;
    const { width, reach } = pass.soft;
    this.write(soft.across, new Float32Array([1, 0, width, reach]));
    this.write(soft.down, new Float32Array([0, 1, width, reach]));
  }

  private bindingFor(
    step: Exclude<FrameStep, { draw: 'present' | 'copy' | 'hand' }>,
    { pictures, textures }: RenderedScene,
  ): Binding | undefined {
    if (step.draw === undefined || step.draw === 'emit') return undefined;
    if (isMaskStep(step)) return this.maskBinding(step, textures);
    const own = this.ownGroups.get(ownGroupKey(step));
    if (!own) return undefined;
    switch (step.draw) {
      case 'source':
        return this.sourceBinding(pictures, step.layerId, own);
      case 'effect':
        return this.effectBinding(step, textures, own);
      case 'composite':
        return {
          pipeline: this.pipelines.composite,
          groups: [this.compositeRead(textures, step), own],
        };
    }
  }

  private compositeRead(
    textures: SceneTextures,
    { input, backdrop }: Extract<FrameStep, { draw: 'composite' }>,
  ): GPUBindGroup {
    return input === 'layerC' || isFeed(input)
      ? this.extraRead(
          textures,
          `composite/${input}/${backdrop}`,
          this.pipelines.composite,
          [input, backdrop],
        )
      : textures.reads.composite[input][backdrop];
  }

  private maskBinding(
    step: MaskStep,
    textures: SceneTextures,
  ): Binding | undefined {
    if (step.draw === 'mix' || step.draw === 'cut') {
      return this.levelBinding(step, textures);
    }
    const resources = this.masks.get(maskKey(step));
    if (!resources) return undefined;
    const { groups, definition } = resources;
    switch (step.draw) {
      case 'mask': {
        const pipeline = this.pipelines.masks.get(definition)?.pipeline;
        return (
          pipeline && {
            pipeline,
            groups: [
              this.extraRead(
                textures,
                `mask/${definition}/${step.input}`,
                pipeline,
                [step.input],
              ),
              groups.settings,
            ],
          }
        );
      }
      case 'blur': {
        const pipeline = this.pipelines.maskBlur;
        return {
          pipeline,
          groups: [
            this.extraRead(
              textures,
              `blur/${step.input}`,
              pipeline,
              [step.input],
              true,
            ),
            step.target === 'blurA' ? groups.across : groups.down,
          ],
        };
      }
      case 'combine': {
        const pipeline = this.pipelines.maskCombine;
        return {
          pipeline,
          groups: [
            this.extraRead(
              textures,
              `combine/${step.mask}/${step.soFar}`,
              pipeline,
              [step.mask, step.soFar],
              true,
            ),
            groups.combine,
          ],
        };
      }
    }
  }

  private levelBinding(
    step: Extract<FrameStep, { draw: 'mix' | 'cut' }>,
    textures: SceneTextures,
  ): Binding | undefined {
    const levels = this.maskLevels.get(step.owner);
    if (!levels) return undefined;
    if (step.draw === 'cut') {
      const pipeline = this.pipelines.maskCut;
      return {
        pipeline,
        groups: [
          this.extraRead(
            textures,
            `cut/${step.mask}/${step.input}`,
            pipeline,
            [step.mask, step.input],
            true,
          ),
          levels.groups.cut,
        ],
      };
    }
    const pipeline = this.pipelines.maskMix;
    return {
      pipeline,
      groups: [
        this.extraRead(
          textures,
          `mix/${step.mask}/${step.input}/${step.result}`,
          pipeline,
          [step.mask, step.input, step.result],
          true,
        ),
        levels.groups.mix,
      ],
    };
  }

  private drawShownMask(
    encoder: GPUCommandEncoder,
    step: Extract<FrameStep, { draw: 'mix' | 'cut' | 'emit' }>,
    { owner: masksOf, mask }: { owner: string; mask: MaskRead },
    textures: SceneTextures,
    owner: DrawOwner,
    key: string,
  ): void {
    const resources = this.maskLevels.get(masksOf);
    const [shown] = masksOf.split('~');
    if (key !== this.preview || shown !== this.shownMask || !resources) {
      return;
    }
    const pipeline = this.pipelines.maskView;
    this.draw(
      encoder,
      this.named(textures, 'shown').view,
      step,
      {
        pipeline,
        groups: [
          this.extraRead(textures, `view/${mask}`, pipeline, [mask], true),
          resources.groups.view,
        ],
      },
      owner,
    );
    this.shownIn = key;
  }

  private effectBinding(
    step: Extract<FrameStep, { draw: 'effect' }>,
    textures: SceneTextures,
    own: GPUBindGroup,
  ): Binding | undefined {
    const resources = this.effects.get(step.effectId);
    const definition = resources?.definition ?? '';
    const drawn = this.pipelines.effects.get(definition);
    const pipeline = drawn?.pipeline;
    if (!pipeline) return undefined;
    const { input } = step;
    const { second } = step;
    const reads = second
      ? this.extraRead(
          textures,
          `effect/${definition}/${input}/${second}`,
          pipeline,
          [input, second],
        )
      : input === 'layerC'
        ? this.extraRead(textures, `effect/${definition}`, pipeline, [input])
        : textures.reads.effect.get(definition)?.[input];
    if (!reads) return undefined;
    const table = drawn.file && this.tables.group(pipeline, resources?.file);
    return { pipeline, groups: table ? [reads, own, table] : [reads, own] };
  }

  private sourceBinding(
    pictures: RenderedScene['pictures'],
    layerId: LayerId,
    own: GPUBindGroup,
  ): Binding | undefined {
    const kind = this.layers.get(layerId)?.kind;
    if (!kind) return undefined;
    const pipeline = this.pipelines.sources[kind];
    if (kind !== 'picture') return { pipeline, groups: [own] };
    const picture = this.shownPicture(pictures, layerId);
    if (!picture) return undefined;
    return { pipeline, groups: [own, this.pictureGroup(picture)] };
  }

  private shownPicture(
    pictures: ReadonlyMap<LayerId, SourceId>,
    layerId: LayerId,
  ): PictureSource | undefined {
    const sourceId = pictures.get(layerId);
    const picture = sourceId && this.pictureOf(sourceId);
    return picture && picture.slots.some(Boolean) ? picture : undefined;
  }

  private draw(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    step: Exclude<FrameStep, { draw: 'hand' }>,
    binding: Binding | undefined,
    owner: DrawOwner,
  ): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view, loadOp: step.load, storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
      ...this.stamps(owner),
    });
    if (binding) {
      pass.setPipeline(binding.pipeline);
      binding.groups.forEach((group, index) => {
        pass.setBindGroup(index, group);
      });
      pass.draw(3);
    }
    pass.end();
  }

  private stamps(
    owner: DrawOwner,
    untilNext = false,
  ): {
    timestampWrites?: GPURenderPassTimestampWrites;
  } {
    const timestampWrites = this.timed?.writes(owner, untilNext);
    return timestampWrites ? { timestampWrites } : {};
  }

  private drawWarps<Draw extends OutputDraw>(
    pass: GPURenderPassEncoder,
    draws: readonly Draw[],
    slots: Record<SlotKind, number>,
    by: {
      picture: (draw: Draw) => GPUBindGroup | undefined;
      pipeline: (warp: Warp['by']) => GPURenderPipeline;
    },
  ): void {
    for (const draw of draws) {
      const picture = by.picture(draw);
      if (!picture) continue;
      const { warp } = draw;
      const slot = this.mapSlot(warp.by, slots[warp.by]);
      slots[warp.by] += 1;
      this.device.queue.writeBuffer(slot.buffer, 0, warp.uniforms);
      pass.setPipeline(by.pipeline(warp.by));
      pass.setBindGroup(0, picture);
      pass.setBindGroup(1, slot.group);
      pass.draw(warp.by === 'pin' ? 3 : warp.vertices);
    }
  }

  private drawStage(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    results: ReadonlyMap<string, SceneTexture>,
    slots: Record<SlotKind, number>,
  ): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
      ...this.stamps({ part: 'canvas', canvas: { kind: 'stage' } }),
    });
    const draws = surfaceDraws(this.stage, new Set(results.keys()), this.fades);
    this.drawWarps(pass, draws, slots, {
      picture: (draw) => this.scenePicture(draw, results),
      pipeline: (by) =>
        by === 'pin' ? this.pipelines.stageMap : this.pipelines.stageMesh,
    });
    pass.end();
  }

  private mapPicture(
    draw: OutputDraw,
    destinationId: string,
    results: ReadonlyMap<string, SceneTexture>,
  ): GPUBindGroup | undefined {
    if (draw.input === 'pattern') {
      return this.patterns.get(destinationId)?.groups[draw.warp.by];
    }
    return this.scenePicture(draw, results);
  }

  private scenePicture(
    draw: SceneDraw,
    results: ReadonlyMap<string, SceneTexture>,
  ): GPUBindGroup | undefined {
    const { by } = draw.warp;
    const result = results.get(draw.key);
    const textures = this.scenes.get(draw.key)?.textures;
    if (!result || !textures) return undefined;
    if (draw.mix === undefined) {
      return textures.reads[by === 'pin' ? 'map' : 'mesh'][result];
    }
    const mixed = results.get(draw.mix);
    const other = this.scenes.get(draw.mix)?.textures;
    if (!mixed || !other) return undefined;
    return this.mixGroup(by, textures[result], other[mixed]);
  }

  private mixGroup(
    by: Warp['by'],
    picture: GPUTexture,
    other: GPUTexture,
  ): GPUBindGroup {
    const byPicture = this.mixGroups[by];
    const known = byPicture.get(picture)?.get(other);
    if (known) return known;
    const group = this.device.createBindGroup({
      layout: this.warpPipeline(by).getBindGroupLayout(0),
      entries: this.pictureEntries(picture, other),
    });
    const others = byPicture.get(picture) ?? new WeakMap();
    others.set(other, group);
    byPicture.set(picture, others);
    return group;
  }

  private drawOutput(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    target: Extract<CanvasTarget, { kind: 'output' }>,
    results: ReadonlyMap<string, SceneTexture>,
    slots: Record<SlotKind, number>,
    timed: boolean,
  ): void {
    const { destinationId } = target;
    const output = this.outputs.find(
      (candidate) => candidate.destinationId === destinationId,
    );
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
      ],
      ...(timed &&
        this.stamps({
          part: 'canvas',
          canvas: {
            kind: 'output',
            destinationId,
            monitor: target.monitor === true,
          },
        })),
    });
    const rendered = new Set(results.keys());
    const draws = output
      ? outputDraws(output, rendered, target.monitor === true, this.fades)
      : [];
    this.drawWarps(pass, draws, slots, {
      picture: (draw) => this.mapPicture(draw, destinationId, results),
      pipeline: (by) => this.warpPipeline(by),
    });
    const masks = output
      ? outputMaskDraws(output, target.monitor === true)
      : [];
    for (const uniforms of masks) {
      const slot = this.mapSlot('mask', slots.mask);
      slots.mask += 1;
      this.device.queue.writeBuffer(slot.buffer, 0, uniforms);
      pass.setPipeline(this.pipelines.outputMask);
      pass.setBindGroup(0, slot.group);
      pass.draw(3);
    }
    const blend = output && outputBlendDraw(output, target.monitor === true);
    if (blend) {
      const slot = this.mapSlot('blend', slots.blend);
      slots.blend += 1;
      this.device.queue.writeBuffer(slot.buffer, 0, blend);
      pass.setPipeline(this.pipelines.outputBlend);
      pass.setBindGroup(0, slot.group);
      pass.draw(3);
    }
    pass.end();
  }

  private renderScene(
    part: { encoder: GPUCommandEncoder },
    scene: RenderedScene,
    now: number,
    key: string,
  ): SceneTexture {
    this.cover(scene);
    for (const step of scene.frame.steps) {
      const { encoder } = part;
      if (step.draw === 'present') continue;
      if (step.draw === 'hand') {
        part.encoder = this.handOver(encoder, scene, key, step);
        continue;
      }
      if (step.draw === 'copy') {
        this.copyStep(encoder, scene.textures, step);
        continue;
      }
      const owner = stepOwner(step, key);
      const at = { scene, now, owner, key };
      if (!this.drawKeeping(encoder, step, at)) {
        this.drawStep(encoder, step, at);
      }
    }
    return scene.frame.result;
  }

  private cover(scene: RenderedScene): void {
    const coveredBy = coveringLayer(
      scene.plan,
      (layerId) => this.shownPicture(scene.pictures, layerId) !== undefined,
    );
    if (coveredBy !== scene.frame.coveredBy) {
      scene.frame = sceneFrame(scene.plan, coveredBy);
    }
  }

  private handOver(
    encoder: GPUCommandEncoder,
    scene: RenderedScene,
    key: string,
    step: Extract<FrameStep, { draw: 'hand' }>,
  ): GPUCommandEncoder {
    const layers = new Map<LayerId, LayerPicture>();
    const owner: DrawOwner = {
      part: 'source',
      render: key,
      layerId: step.layerId,
    };
    step.reads.forEach((read, at) => {
      const last = at === step.reads.length - 1;
      layers.set(
        read.layer,
        this.hand(encoder, scene, key, read, {
          owner,
          last,
        }),
      );
    });
    this.device.queue.submit([encoder.finish()]);
    const sourceId = scene.pictures.get(step.layerId);
    if (sourceId) {
      this.shaders?.drawReading(
        key,
        pictureSource(sourceId),
        layers,
        performance.now(),
      );
    }
    return this.device.createCommandEncoder();
  }

  private movePictures(plan: RenderPlan, from: string, to: string): void {
    for (const { source } of plan.layers) {
      if (source.kind !== 'picture' || shaderLayerReads(source).length === 0) {
        continue;
      }
      const old = viewPicture(source.sourceId, from);
      const next = viewPicture(source.sourceId, to);
      this.shaders?.move(old, next);
      const picture = this.pictures.get(old);
      if (!picture) continue;
      this.pictures.delete(old);
      this.pictures.set(next, picture);
    }
  }

  private pictureOf(sourceId: SourceId): PictureSource | undefined {
    const own = this.pictures.get(sourceId);
    if (own?.slots.some(Boolean)) return own;
    const source = pictureSource(sourceId);
    for (const [id, picture] of this.pictures) {
      if (pictureSource(id) === source && picture.slots.some(Boolean)) {
        return picture;
      }
    }
    return own;
  }

  private dropHanded(): void {
    const used = new Set(
      [...this.scenes].flatMap(([key, { frame }]) =>
        frame.steps.flatMap((step) =>
          step.draw === 'hand'
            ? step.reads.map(({ layer }) => `${key}/${layer}`)
            : [],
        ),
      ),
    );
    for (const [name, { context }] of this.handed) {
      if (used.has(name)) continue;
      context.unconfigure();
      this.handed.delete(name);
    }
  }

  private hand(
    encoder: GPUCommandEncoder,
    { textures }: RenderedScene,
    key: string,
    { layer, input }: HandedLayer,
    timed: { owner: DrawOwner; last: boolean },
  ): OffscreenCanvas {
    const { width, height } = textures.extent;
    const name = `${key}/${layer}`;
    let handed = this.handed.get(name);
    if (handed?.canvas.width !== width || handed.canvas.height !== height) {
      handed?.context.unconfigure();
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('webgpu');
      if (!context) throw new Error('No WebGPU canvas to hand a layer over.');
      context.configure({
        device: this.device,
        format: HAND_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        alphaMode: 'premultiplied',
      });
      handed = { canvas, context };
      this.handed.set(name, handed);
    }
    const { hand } = this.pipelines;
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: handed.context.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      ...this.stamps(timed.owner, timed.last),
    });
    pass.setPipeline(hand);
    pass.setBindGroup(
      0,
      this.device.createBindGroup({
        layout: hand.getBindGroupLayout(0),
        entries: [
          {
            binding: 0,
            resource: this.named(textures, input).texture.createView(),
          },
        ],
      }),
    );
    pass.draw(3);
    pass.end();
    return handed.canvas;
  }

  private copyStep(
    encoder: GPUCommandEncoder,
    textures: SceneTextures,
    step: Extract<FrameStep, { draw: 'copy' }>,
  ): void {
    const { width, height } = textures.extent;
    encoder.copyTextureToTexture(
      { texture: this.named(textures, step.input).texture },
      { texture: this.named(textures, step.target).texture },
      [width, height],
    );
  }

  private drawKeeping(
    encoder: GPUCommandEncoder,
    step: Exclude<FrameStep, { draw: 'present' | 'copy' | 'hand' }>,
    at: { scene: RenderedScene; now: number; owner: DrawOwner; key: string },
  ): boolean {
    const { scene, now, owner } = at;
    const { textures, plan } = scene;
    const held = at.key === this.held;
    switch (step.draw) {
      case 'emit':
        this.renderEmit(encoder, { step, ...at, held });
        return true;
      case 'effect': {
        const pass = scene.histories.get(step.effectId);
        if (pass) {
          const draw = { step, pass, textures, plan, now, owner, held };
          this.drawHistory(encoder, draw);
          return true;
        }
        return this.drawSoft(encoder, step, textures, owner);
      }
      case 'mask':
        return this.drawRemembering(encoder, step, textures, owner, {
          held,
          now,
        });
      default:
        return false;
    }
  }

  private drawSoft(
    encoder: GPUCommandEncoder,
    step: Extract<FrameStep, { draw: 'effect' }>,
    textures: SceneTextures,
    owner: DrawOwner,
  ): boolean {
    const effect = this.effects.get(step.effectId);
    const soft = effect?.soft;
    if (!effect || !soft?.pass) return false;
    const { shrinks } = soft.pass;
    const { softBell } = this.pipelines;
    const read: SoftRead = (key, pipeline, names, sampled = false) =>
      this.extraRead(textures, key, pipeline, names, sampled);
    const into: SoftInto = (name, binding) => {
      this.draw(encoder, this.named(textures, name).view, step, binding, owner);
    };
    const from = this.halveSoft(effect.definition, soft, shrinks, step.input, {
      read,
      into,
    });
    const across = softTexture(shrinks, 'B');
    const down = softTexture(shrinks, 'A');
    into(across, {
      pipeline: softBell,
      groups: [read(`bell/${from}`, softBell, [from], true), soft.acrossGroup],
    });
    into(down, {
      pipeline: softBell,
      groups: [
        read(`bell/${across}`, softBell, [across], true),
        soft.downGroup,
      ],
    });
    const { combine } = soft.pipelines;
    into(step.target, {
      pipeline: combine,
      groups: [
        read(
          `combine/${effect.definition}/${step.input}/${down}`,
          combine,
          [step.input, down],
          true,
        ),
        soft.combine,
      ],
    });
    return true;
  }

  private halveSoft(
    definition: string,
    soft: NonNullable<EffectResources['soft']>,
    shrinks: number,
    input: BaseTexture | ExtraTexture,
    { read, into }: { read: SoftRead; into: SoftInto },
  ): BaseTexture | ExtraTexture {
    const { shrink, softShrink } = this.pipelines;
    let from: BaseTexture | ExtraTexture = input;
    let level = 0;
    if (soft.spread && soft.pipelines.spread) {
      level = Math.min(1, shrinks);
      const spread = soft.pipelines.spread;
      into(softTexture(level, 'A'), {
        pipeline: spread,
        groups: [
          read(`spread/${definition}/${from}`, spread, [from]),
          soft.spread,
        ],
      });
      from = softTexture(level, 'A');
    }
    for (level += 1; level <= shrinks; level++) {
      const halve = level === 1 ? shrink : softShrink;
      const key = level === 1 ? 'shrink' : 'soft-shrink';
      into(softTexture(level, 'A'), {
        pipeline: halve,
        groups: [read(`${key}/${from}`, halve, [from], true)],
      });
      from = softTexture(level, 'A');
    }
    return from;
  }

  private drawStep(
    encoder: GPUCommandEncoder,
    step: Exclude<FrameStep, { draw: 'present' | 'copy' | 'hand' }>,
    {
      scene,
      owner,
      key,
    }: { scene: RenderedScene; owner: DrawOwner; key: string },
  ): void {
    const { textures } = scene;
    this.draw(
      encoder,
      this.named(textures, step.target).view,
      step,
      this.bindingFor(step, scene),
      owner,
    );
    if (step.draw === 'mix' || step.draw === 'cut') {
      this.drawShownMask(encoder, step, step, textures, owner, key);
    }
  }

  private renderEmit(
    encoder: GPUCommandEncoder,
    {
      step,
      scene,
      now,
      owner,
      key,
      held,
    }: {
      step: Extract<FrameStep, { draw: 'emit' }>;
      scene: RenderedScene;
      now: number;
      owner: DrawOwner;
      key: string;
      held: boolean;
    },
  ): void {
    const { textures, plan } = scene;
    const pass = scene.emitters.get(step.effectId);
    if (pass) {
      const draw = { step, pass, textures, plan, now, owner, held };
      this.drawEmitter(encoder, draw);
    }
    if (!step.masks) return;
    const { owner: masksOf, read } = step.masks;
    const shown = { owner: masksOf, mask: read };
    this.drawShownMask(encoder, step, shown, textures, owner, key);
  }

  private drawHistory(
    encoder: GPUCommandEncoder,
    {
      step,
      pass,
      textures,
      plan,
      now,
      owner,
      held,
    }: {
      step: Extract<FrameStep, { draw: 'effect' }>;
      pass: HistoryPass;
      textures: SceneTextures;
      plan: RenderPlan;
      now: number;
      owner: DrawOwner;
      held: boolean;
    },
  ): void {
    const history = this.histories.get(pass.effectId);
    const input = this.named(textures, step.input).texture;
    const { texture: target, view } = this.named(textures, step.target);
    if (!history) {
      this.draw(encoder, view, step, undefined, owner);
      return;
    }
    const holds = held && history.state.seeded;
    const work = holds
      ? heldStep(pass, history.state, plan.extent, this.perBeat)
      : historyStep(pass, history.state, now, plan.extent, this.perBeat);
    history.state = work.state;
    if (history.window) {
      const groups = history.window;
      this.drawWindow(encoder, {
        step,
        history,
        groups,
        work,
        input,
        view,
        owner,
      });
      return;
    }
    const size = [plan.extent.width, plan.extent.height];
    const copy = (from: GPUTexture, slot: number) => {
      const frame = history.frames[slot];
      if (frame) {
        encoder.copyTextureToTexture(
          { texture: from },
          { texture: frame },
          size,
        );
      }
    };
    for (const slot of work.before) copy(input, slot);
    this.write(history.uniforms, work.uniforms);
    const reads = this.historyReads(history, input, work.read);
    this.draw(
      encoder,
      view,
      step,
      { pipeline: this.pipelines.history, groups: [reads, history.group] },
      owner,
    );
    this.keepHistory(encoder, history, work.after, {
      step,
      reads,
      input,
      target,
      owner,
    });
  }

  private drawWindow(
    encoder: GPUCommandEncoder,
    {
      step,
      history,
      groups,
      work,
      input,
      view,
      owner,
    }: {
      step: Extract<FrameStep, { draw: 'effect' }>;
      history: HistoryResources;
      groups: WeakMap<GPUTexture, GPUBindGroup>;
      work: HistoryStep;
      input: GPUTexture;
      view: GPUTextureView;
      owner: DrawOwner;
    },
  ): void {
    const keeping =
      groups.get(input) ??
      this.device.createBindGroup({
        layout: this.pipelines.windowStore.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.sampler },
          { binding: 1, resource: input.createView() },
        ],
      });
    groups.set(input, keeping);
    for (const slot of work.before) {
      const frame = history.frames[slot];
      if (!frame) continue;
      this.draw(
        encoder,
        frame.createView(),
        { ...step, load: 'clear' },
        { pipeline: this.pipelines.windowStore, groups: [keeping] },
        owner,
      );
    }
    this.write(history.uniforms, work.uniforms);
    const frame = (slot: number) =>
      (history.frames[slot] ?? input).createView();
    const reads = this.device.createBindGroup({
      layout: this.pipelines.window.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: this.sampler },
        { binding: 1, resource: input.createView() },
        ...(work.window ?? [0, 0, 0, 0]).map((slot, index) => ({
          binding: index + 2,
          resource: frame(slot),
        })),
      ],
    });
    this.draw(
      encoder,
      view,
      step,
      { pipeline: this.pipelines.window, groups: [reads, history.group] },
      owner,
    );
  }

  private drawEmitter(
    encoder: GPUCommandEncoder,
    {
      step,
      pass,
      textures,
      plan,
      now,
      owner,
      held,
    }: {
      step: Extract<FrameStep, { draw: 'emit' }>;
      pass: EmitterPass;
      textures: SceneTextures;
      plan: RenderPlan;
      now: number;
      owner: DrawOwner;
      held: boolean;
    },
  ): void {
    const emitter = this.emitterFor(pass);
    const draw = this.emitterDraw(emitter, { step, pass, textures, owner });
    if (held && hasRun(emitter)) {
      drawParticles(encoder, draw);
      return;
    }
    const levels = pass.masks?.levels;
    const work = emitterStep(pass.parameters, emitter.state, now, {
      seconds: frameSeconds(emitter.state.lastDrawnMs, now),
      beat: this.beat,
      aspect: plan.extent.width / plan.extent.height,
      levels: levels && { invert: levels[0] ?? 0, strength: levels[1] ?? 1 },
      sprite: step.second !== undefined,
    });
    emitter.state = work.state;
    this.device.queue.writeBuffer(emitter.tick, 0, work.numbers);
    emitter.told = work.numbers;
    encodeEmitter(encoder, draw);
  }

  private emitterDraw(
    emitter: EmitterResources,
    {
      step,
      pass,
      textures,
      owner,
    }: {
      step: Extract<FrameStep, { draw: 'emit' }>;
      pass: EmitterPass;
      textures: SceneTextures;
      owner: DrawOwner;
    },
  ): EmitterDraw {
    return {
      device: this.device,
      pipelines: this.pipelines.emitter,
      sampler: this.sampler,
      emitter,
      input: this.named(textures, step.input).texture,
      mask: step.masks && this.named(textures, step.masks.read).texture,
      sprite: step.second && this.named(textures, step.second).texture,
      target: this.named(textures, step.target).view,
      blend: pass.parameters.blend === 'over' ? 'over' : 'add',
      stamps: () => this.stamps(owner),
    };
  }

  private historyReads(
    history: HistoryResources,
    input: GPUTexture,
    slot: number,
  ): GPUBindGroup {
    const known = history.reads.get(input) ?? new Map<number, GPUBindGroup>();
    history.reads.set(input, known);
    const group =
      known.get(slot) ??
      this.device.createBindGroup({
        layout: this.pipelines.history.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.sampler },
          { binding: 1, resource: input.createView() },
          {
            binding: 2,
            resource: (history.frames[slot] ?? input).createView(),
          },
        ],
      });
    known.set(slot, group);
    return group;
  }

  private keepHistory(
    encoder: GPUCommandEncoder,
    history: HistoryResources,
    after: HistoryStep['after'],
    {
      step,
      reads,
      input,
      target,
      owner,
    }: {
      step: Extract<FrameStep, { draw: 'effect' }>;
      reads: GPUBindGroup;
      input: GPUTexture;
      target: GPUTexture;
      owner: DrawOwner;
    },
  ): void {
    const frame = after && history.frames[after.to];
    if (!after || !frame) return;
    if (after.from !== 'draw') {
      encoder.copyTextureToTexture(
        { texture: after.from === 'output' ? target : input },
        { texture: frame },
        [history.extent.width, history.extent.height],
      );
      return;
    }
    this.write(history.store.uniforms, after.uniforms);
    this.draw(
      encoder,
      frame.createView(),
      step,
      {
        pipeline: this.pipelines.history,
        groups: [reads, history.store.group],
      },
      owner,
    );
  }

  private drawResult(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    id: string | undefined,
    results: ReadonlyMap<string, SceneTexture>,
    canvas: CostCanvas,
  ): boolean {
    const scene = id === undefined ? undefined : this.scenes.get(id);
    const result = id === undefined ? undefined : results.get(id);
    const input = result ?? 'sceneA';
    this.draw(
      encoder,
      view,
      { target: 'canvas', load: 'clear', draw: 'present', input },
      scene &&
        result && {
          pipeline: this.pipelines.present,
          groups: [scene.textures.reads.present[input]],
        },
      { part: 'canvas', canvas },
    );
    return result !== undefined;
  }

  private drawMaskView(encoder: GPUCommandEncoder, view: GPUTextureView) {
    const scene =
      this.preview !== undefined && this.shownIn === this.preview
        ? this.scenes.get(this.preview)
        : undefined;
    if (!scene) return false;
    const { present } = this.pipelines;
    this.draw(
      encoder,
      view,
      { target: 'canvas', load: 'clear', draw: 'present', input: 'sceneA' },
      {
        pipeline: present,
        groups: [
          this.extraRead(
            scene.textures,
            'present/shown',
            present,
            ['shown'],
            true,
          ),
        ],
      },
      { part: 'canvas', canvas: { kind: 'preview' } },
    );
    return true;
  }

  private frameTimer(): FrameTimer | undefined {
    if (!this.costs || !this.timing) return undefined;
    this.timer ??= new GpuTimer(this.device);
    return this.timer.frame();
  }

  private reportCost(
    timed: FrameTimer | undefined,
    prepareMs: number,
    done: Promise<number>,
  ): void {
    const costs = this.costs;
    if (!costs) return;
    const uploads = this.uploads;
    this.uploads = [];
    const covered = [...this.scenes].flatMap(([render, { plan, frame }]) =>
      coveredUnder(plan, frame.coveredBy).map((layer) => ({
        render,
        ...layer,
      })),
    );
    const gpu: Promise<FrameCost['gpu']> = !this.timing
      ? Promise.resolve('unavailable')
      : timed
        ? timed.read().then((times) => times ?? 'late')
        : Promise.resolve('late');
    void Promise.all([gpu, done]).then(([gpu, behindMs]) => {
      costs({ gpu, prepareMs, behindMs, uploads, covered });
    });
  }

  private drawCanvases(
    encoder: GPUCommandEncoder,
    results: Map<string, SceneTexture>,
    recording: Recording | undefined,
  ): void {
    const slots = { pin: 0, mesh: 0, mask: 0, blend: 0 };
    this.presented = undefined;
    if (recording) {
      this.drawOutput(
        encoder,
        this.viewOf(recording.context),
        { kind: 'output', destinationId: recording.frames.destinationId },
        results,
        slots,
        false,
      );
    }
    for (const { context, target } of this.canvases.values()) {
      const view = this.viewOf(context);
      if (target.kind === 'output') {
        this.drawOutput(encoder, view, target, results, slots, true);
      } else if (target.kind === 'stage') {
        this.drawStage(encoder, view, results, slots);
      } else if (
        !this.drawMaskView(encoder, view) &&
        this.drawResult(encoder, view, this.preview, results, {
          kind: 'preview',
        })
      ) {
        this.presented = this.preview;
      }
    }
  }

  private render(): void {
    if (this.canvases.size === 0 && this.stills.length === 0) return;
    this.copyWaiting();
    this.shaders?.draw(performance.now());
    for (const scene of this.scenes.values()) this.writePictures(scene);

    this.device.pushErrorScope('validation');
    const part = { encoder: this.device.createCommandEncoder() };
    this.copyCarried(part.encoder);
    const results = new Map<string, SceneTexture>();
    const now = performance.now();
    this.timed = this.frameTimer();
    this.shownIn = undefined;
    for (const [key, scene] of this.scenes) {
      results.set(key, this.renderScene(part, scene, now, key));
    }
    const { encoder } = part;
    const recording = this.recordingDue(now);
    this.drawCanvases(encoder, results, recording);
    const taken = this.stills.splice(0).map((still) => ({
      done: still.done,
      exact: still.exact,
      canvas: this.drawStill(encoder, still, results),
    }));
    this.submit(encoder, now, recording);
    for (const { done, exact, canvas } of taken) {
      encodeStill(canvas, exact, done);
    }
    void this.device.popErrorScope().then((error) => {
      this.say(statusOf(error));
    });
    if (this.recording || this.steady()) this.scheduleRender();
  }

  private submit(
    encoder: GPUCommandEncoder,
    now: number,
    recording: Recording | undefined,
  ): void {
    const timed = this.timed;
    this.timed = undefined;
    timed?.resolve(encoder);
    this.device.queue.submit([encoder.finish()]);
    recording?.frames.taken(now);
    this.onGpu += 1;
    const sent = performance.now();
    const presented = this.presented;
    const done = () => {
      this.frameDone();
      this.tellDrawn(presented);
      return performance.now() - sent;
    };
    const behind = this.device.queue.onSubmittedWorkDone().then(done, done);
    this.reportCost(timed, sent - now, behind);
  }
}

function resign(moved: { signature: string } | undefined, signature: string) {
  if (moved) moved.signature = signature;
}

const hasRun = (emitter: EmitterResources) =>
  emitter.state.frames > 0 && !emitter.emptied;

function moveKept<Kept>(
  kept: Map<string, Kept>,
  { to, from }: Carried,
): Kept | undefined {
  const found = kept.get(from);
  if (!found) return undefined;
  kept.delete(from);
  kept.set(to, found);
  return found;
}

function encodeStill(
  canvas: OffscreenCanvas | undefined,
  exact: boolean,
  done: (picture: Blob | undefined) => void,
): void {
  if (!canvas) {
    done(undefined);
    return;
  }
  canvas
    .convertToBlob(exact ? EXACT_ENCODING : STILL_ENCODING)
    .then(done, () => {
      done(undefined);
    });
}

function passesOf<Kind extends EffectPass['kind']>(
  plan: RenderPlan,
  kind: Kind,
): Map<EffectId, Extract<EffectPass, { kind: Kind }>> {
  return new Map(
    plannedEffects(plan).flatMap((pass) =>
      pass.kind === kind
        ? [
            [
              pass.effectId,
              pass as Extract<EffectPass, { kind: Kind }>,
            ] as const,
          ]
        : [],
    ),
  );
}

function pictureLayers(plan: RenderPlan, key: string): Map<LayerId, SourceId> {
  return new Map(
    plan.layers.flatMap(({ layerId, source }) => {
      if (source.kind !== 'picture') return [];
      const own = shaderLayerReads(source).length > 0;
      return [
        [layerId, own ? viewPicture(source.sourceId, key) : source.sourceId],
      ] as const;
    }),
  );
}

function pictureSources(plan: RenderPlan): SourceId[] {
  return plan.layers.flatMap(({ source }) =>
    source.kind === 'picture' ? [source.sourceId] : [],
  );
}

function destroyAll(textures: SceneTextures): void {
  for (const texture of textures.owned) texture.destroy();
}

function patternKey(output: {
  pattern: TestPattern | undefined;
  name: string;
}): string {
  return `${output.pattern ?? ''}/${output.name}`;
}
