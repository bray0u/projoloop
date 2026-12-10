import { isLayerRead, type BufferId } from '../domain/definitions/shader';
import type { LayerId } from '../domain/project';
import {
  programText,
  type ShaderChannel,
  type ShaderPass,
  type ShaderProgram,
  type ShaderValue,
} from '../domain/shader-code';
import {
  isNoise,
  samplerName,
  samplerReading,
  type Noise,
} from './channel-sampler';
import { shaderInput, type ShaderFrame } from './shader-frame';
import { noise2d, noise3d, NOISE_2D_SIZE, NOISE_3D_SIZE } from './shader-noise';

export type ShaderState =
  { state: 'ready' } | { state: 'failed'; log: string } | { state: 'lost' };

export interface ShaderPicture {
  source: OffscreenCanvas;
  origin: [number, number];
}

export interface ShaderSize {
  width: number;
  height: number;
}

export type LayerPicture = TexImageSource & ShaderSize;

export interface ShaderRunner {
  draw(
    key: string,
    program: ShaderProgram,
    frame: ShaderFrame,
    values?: readonly ShaderValue[],
    layers?: ReadonlyMap<LayerId, LayerPicture>,
  ): ShaderPicture | undefined;
  keeps(key: string, size: ShaderSize): boolean;
  drop(key: string): void;
  rename(from: string, to: string): void;
  failed(key: string): boolean;
  check(fragment: string): Promise<string | undefined>;
}

const VERTEX = `#version 300 es
out vec2 isf_FragNormCoord;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  isf_FragNormCoord = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NO_WEBGL = 'WebGL2 is not available on this computer.';

const POLL_MS = 8;

function attempt<Made>(make: () => Made): Made | undefined {
  try {
    return make();
  } catch {
    return undefined;
  }
}

const CHANNELS = [0, 1, 2, 3] as const;

type Setter = (frame: ShaderFrame, values: readonly ShaderValue[]) => void;

interface Linked {
  program: WebGLProgram;
  fragment: WebGLShader;
}

interface BuiltPass extends Linked {
  buffer: BufferId | undefined;
  channels: readonly (ShaderChannel | undefined)[];
  setters: Setter[];
  sizes: WebGLUniformLocation | null;
  times: WebGLUniformLocation | null;
}

interface Target {
  textures: [WebGLTexture, WebGLTexture];
  shown: 0 | 1;
}

interface Handed extends ShaderSize {
  texture: WebGLTexture;
}

interface Built {
  text: string;
  passes: BuiltPass[];
  state: 'compiling' | 'ready' | 'failed';
  targets: Map<BufferId, Target>;
  layers: Map<LayerId, Handed>;
  size: ShaderSize | undefined;
}

interface Shared {
  vertex: WebGLShader;
  parallel: KHR_parallel_shader_compile | null;
  format: number;
  frame: WebGLFramebuffer;
  noises: Map<string, WebGLTexture>;
  samplers: Map<string, WebGLSampler>;
}

function padded(numbers: readonly number[], size: number): number[] {
  return Array.from({ length: size }, (_, at) => numbers[at] ?? 0);
}

export function createShaderRunner(
  report: (key: string, state: ShaderState) => void,
  canvas: OffscreenCanvas = new OffscreenCanvas(1, 1),
): ShaderRunner {
  const gl = canvas.getContext('webgl2', {
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
  });
  return gl ? runnerOn(gl, canvas, report) : withoutWebGl(report);
}

function runnerOn(
  gl: WebGL2RenderingContext,
  canvas: OffscreenCanvas,
  report: (key: string, state: ShaderState) => void,
): ShaderRunner {
  const built = new Map<string, Built>();
  let lost = false;
  let made: Shared | undefined;

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    for (const key of built.keys()) report(key, { state: 'lost' });
    built.clear();
    made = undefined;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
  });

  function compiled(type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error(NO_WEBGL);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }

  function bufferFormat(): number {
    const full = gl.getExtension('EXT_color_buffer_float');
    if (full && gl.getExtension('OES_texture_float_linear')) return gl.RGBA32F;
    return full || gl.getExtension('EXT_color_buffer_half_float')
      ? gl.RGBA16F
      : gl.RGBA8;
  }

  function shared(): Shared {
    made ??= {
      vertex: compiled(gl.VERTEX_SHADER, VERTEX),
      parallel: gl.getExtension('KHR_parallel_shader_compile'),
      format: bufferFormat(),
      frame: gl.createFramebuffer(),
      noises: new Map(),
      samplers: new Map(),
    };
    return made;
  }

  function linked(fragmentText: string): Linked {
    const fragment = compiled(gl.FRAGMENT_SHADER, fragmentText);
    const program = gl.createProgram();
    gl.attachShader(program, shared().vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    return { program, fragment };
  }

  function done({ program }: Linked): boolean {
    const { parallel } = shared();
    return (
      !parallel ||
      gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === true
    );
  }

  function logOf({ program, fragment }: Linked): string | undefined {
    if (gl.getProgramParameter(program, gl.LINK_STATUS) === true) {
      return undefined;
    }
    const log = gl.getShaderInfoLog(fragment) ?? '';
    return log.trim() === '' ? (gl.getProgramInfoLog(program) ?? '') : log;
  }

  function discard({ program, fragment }: Linked): void {
    gl.deleteProgram(program);
    gl.deleteShader(fragment);
  }

  function free(targets: Map<BufferId, Target>): void {
    for (const { textures } of targets.values()) {
      for (const texture of textures) gl.deleteTexture(texture);
    }
    targets.clear();
  }

  function forget(entry: Built): void {
    for (const pass of entry.passes) discard(pass);
    free(entry.targets);
    for (const { texture } of entry.layers.values()) gl.deleteTexture(texture);
    entry.layers.clear();
  }

  function setterOf(
    program: WebGLProgram,
    { name, type }: WebGLActiveInfo,
  ): Setter | undefined {
    const at = gl.getUniformLocation(program, name);
    const size = SIZES[type];
    if (!at || size === undefined) return undefined;
    const whole = WHOLE.has(type);
    return (frame, values) => {
      const given =
        values.find((value) => value.name === name)?.value ??
        shaderInput(name, frame);
      if (!given) return;
      const numbers = padded(given, size);
      const call = (whole ? INT_CALLS : FLOAT_CALLS)[size - 1];
      if (call) gl[call](at, whole ? numbers.map(Math.round) : numbers);
    };
  }

  function settersOf(program: WebGLProgram): Setter[] {
    const count = Number(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS));
    return Array.from({ length: count }, (_, index) => {
      const info = gl.getActiveUniform(program, index);
      return info ? setterOf(program, info) : undefined;
    }).filter((setter) => setter !== undefined);
  }

  function wire(pass: BuiltPass): void {
    const { program } = pass;
    pass.setters = settersOf(program);
    pass.sizes = gl.getUniformLocation(program, 'iChannelResolution[0]');
    pass.times = gl.getUniformLocation(program, 'iChannelTime[0]');
    gl.useProgram(program);
    for (const channel of CHANNELS) {
      const at = gl.getUniformLocation(program, `iChannel${String(channel)}`);
      if (at) gl.uniform1i(at, channel);
    }
  }

  function settle(key: string, entry: Built): void {
    if (entry.state !== 'compiling' || !entry.passes.every(done)) return;
    const log = entry.passes.map(logOf).find((said) => said !== undefined);
    if (log === undefined) {
      entry.state = 'ready';
      entry.passes.forEach(wire);
      report(key, { state: 'ready' });
    } else {
      entry.state = 'failed';
      report(key, { state: 'failed', log });
    }
  }

  const passOf = ({ fragment, buffer, channels }: ShaderPass): BuiltPass => ({
    ...linked(fragment),
    buffer,
    channels: channels ?? [],
    setters: [],
    sizes: null,
    times: null,
  });

  function entryFor(key: string, program: ShaderProgram): Built {
    const text = programText(program);
    const known = built.get(key);
    if (known?.text === text) return known;
    if (known) forget(known);
    const entry: Built = {
      text,
      passes: program.passes.map(passOf),
      state: 'compiling',
      targets: new Map(),
      layers: new Map(),
      size: undefined,
    };
    built.set(key, entry);
    return entry;
  }

  function fit(width: number, height: number): void {
    if (canvas.width < width) canvas.width = width;
    if (canvas.height < height) canvas.height = height;
  }

  function bufferTexture({ width, height }: ShaderSize): WebGLTexture {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, shared().format, width, height);
    return texture;
  }

  const sameSize = (a: ShaderSize | undefined, b: ShaderSize): boolean =>
    a?.width === b.width && a.height === b.height;

  function sized(entry: Built, { width, height }: ShaderSize): void {
    if (sameSize(entry.size, { width, height })) return;
    free(entry.targets);
    entry.size = { width, height };
    for (const { buffer } of entry.passes) {
      if (!buffer) continue;
      entry.targets.set(buffer, {
        textures: [bufferTexture(entry.size), bufferTexture(entry.size)],
        shown: 0,
      });
    }
  }

  function noiseTexture(from: Noise): WebGLTexture {
    const { noises } = shared();
    const known = noises.get(from);
    if (known) return known;
    const texture = gl.createTexture();
    const flat = from === 'noise-2d';
    const kind = flat ? gl.TEXTURE_2D : gl.TEXTURE_3D;
    gl.bindTexture(kind, texture);
    if (flat) {
      const size = NOISE_2D_SIZE;
      gl.texImage2D(
        kind,
        0,
        gl.RGBA8,
        size,
        size,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        noise2d(),
      );
    } else {
      const size = NOISE_3D_SIZE;
      gl.texImage3D(
        kind,
        0,
        gl.RGBA8,
        size,
        size,
        size,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        noise3d(),
      );
    }
    gl.generateMipmap(kind);
    noises.set(from, texture);
    return texture;
  }

  function samplerFor(channel: ShaderChannel): WebGLSampler {
    const { samplers } = shared();
    const reading = samplerReading(channel);
    const key = samplerName(reading);
    const known = samplers.get(key);
    if (known) return known;
    const sampler = gl.createSampler();
    const filters = {
      nearest: gl.NEAREST,
      linear: gl.LINEAR,
      mipmap: gl.LINEAR_MIPMAP_LINEAR,
    };
    const mode = reading.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.samplerParameteri(
      sampler,
      gl.TEXTURE_MIN_FILTER,
      filters[reading.minify],
    );
    gl.samplerParameteri(
      sampler,
      gl.TEXTURE_MAG_FILTER,
      filters[reading.magnify],
    );
    gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_S, mode);
    gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_T, mode);
    gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_R, mode);
    samplers.set(key, sampler);
    return sampler;
  }

  function bindChannels(
    entry: Built,
    pass: BuiltPass,
    { width, height }: ShaderSize,
  ): number[] {
    return CHANNELS.flatMap((unit) => {
      const channel = pass.channels[unit];
      if (!channel) return [0, 0, 0];
      const { from } = channel;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindSampler(unit, samplerFor(channel));
      if (isNoise(from)) {
        const flat = from === 'noise-2d';
        gl.bindTexture(
          flat ? gl.TEXTURE_2D : gl.TEXTURE_3D,
          noiseTexture(from),
        );
        return flat
          ? [NOISE_2D_SIZE, NOISE_2D_SIZE, 1]
          : [NOISE_3D_SIZE, NOISE_3D_SIZE, NOISE_3D_SIZE];
      }
      if (isLayerRead(from)) {
        const handed = entry.layers.get(from);
        gl.bindTexture(gl.TEXTURE_2D, handed?.texture ?? null);
        return handed ? [handed.width, handed.height, 1] : [0, 0, 1];
      }
      const target = entry.targets.get(from);
      gl.bindTexture(gl.TEXTURE_2D, target?.textures[target.shown] ?? null);
      return [width, height, 1];
    });
  }

  function aim(entry: Built, pass: BuiltPass): Target | undefined {
    const target = pass.buffer ? entry.targets.get(pass.buffer) : undefined;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? shared().frame : null);
    if (target) {
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        target.textures[target.shown === 0 ? 1 : 0],
        0,
      );
    }
    return target;
  }

  function drawPass(
    entry: Built,
    pass: BuiltPass,
    frame: ShaderFrame,
    values: readonly ShaderValue[],
  ): void {
    const sizes = bindChannels(entry, pass, frame);
    const target = aim(entry, pass);
    gl.viewport(0, 0, frame.width, frame.height);
    gl.useProgram(pass.program);
    for (const set of pass.setters) set(frame, values);
    if (pass.sizes) gl.uniform3fv(pass.sizes, sizes);
    if (pass.times) {
      gl.uniform1fv(
        pass.times,
        CHANNELS.map((unit) => (pass.channels[unit] ? frame.time : 0)),
      );
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (target) target.shown = target.shown === 0 ? 1 : 0;
  }

  function takeLayers(
    entry: Built,
    layers: ReadonlyMap<LayerId, LayerPicture>,
  ): void {
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const [id, picture] of layers) {
      const known = entry.layers.get(id);
      const texture = known?.texture ?? gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        picture,
      );
      entry.layers.set(id, {
        texture,
        width: picture.width,
        height: picture.height,
      });
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  function emptied(entry: Built): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shared().frame);
    gl.clearColor(0, 0, 0, 0);
    for (const { textures } of entry.targets.values()) {
      for (const texture of textures) {
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          texture,
          0,
        );
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    }
  }

  return {
    draw(key, program, frame, values = [], layers = new Map()) {
      if (lost || program.passes.length === 0) return undefined;
      const entry = entryFor(key, program);
      settle(key, entry);
      if (entry.state !== 'ready') return undefined;
      fit(frame.width, frame.height);
      sized(entry, frame);
      takeLayers(entry, layers);
      if (frame.frame === 0) emptied(entry);
      const given = [...values, ...program.values];
      for (const pass of entry.passes) drawPass(entry, pass, frame, given);
      return { source: canvas, origin: [0, canvas.height - frame.height] };
    },
    keeps(key, size) {
      const entry = built.get(key);
      return entry !== undefined && sameSize(entry.size, size);
    },
    drop(key) {
      const known = built.get(key);
      if (known) forget(known);
      built.delete(key);
    },
    rename(from, to) {
      const moved = built.get(from);
      if (!moved) return;
      const replaced = built.get(to);
      if (replaced) forget(replaced);
      built.delete(from);
      built.set(to, moved);
    },
    failed: (key) => built.get(key)?.state === 'failed',
    check(fragment) {
      let tried: ReturnType<typeof linked> | undefined;
      return new Promise((resolve) => {
        const ask = () => {
          if (!lost) tried ??= attempt(() => linked(fragment));
          if (lost) {
            tried = undefined;
          } else if (tried && done(tried)) {
            resolve(logOf(tried));
            discard(tried);
            return;
          }
          setTimeout(ask, POLL_MS);
        };
        ask();
      });
    },
  };
}

function withoutWebGl(
  report: (key: string, state: ShaderState) => void,
): ShaderRunner {
  const told = new Set<string>();
  return {
    draw(key) {
      if (!told.has(key)) report(key, { state: 'failed', log: NO_WEBGL });
      told.add(key);
      return undefined;
    },
    keeps: () => true,
    drop(key) {
      told.delete(key);
    },
    rename(from, to) {
      if (told.delete(from)) told.add(to);
    },
    failed: (key) => told.has(key),
    check: () => Promise.resolve(NO_WEBGL),
  };
}

const GL_FLOAT = 0x1406;
const GL_FLOAT_VEC2 = 0x8b50;
const GL_INT = 0x1404;
const GL_INT_VEC2 = 0x8b53;
const GL_BOOL = 0x8b56;

const SIZES: Readonly<Record<number, number>> = {
  [GL_FLOAT]: 1,
  [GL_FLOAT_VEC2]: 2,
  [GL_FLOAT_VEC2 + 1]: 3,
  [GL_FLOAT_VEC2 + 2]: 4,
  [GL_INT]: 1,
  [GL_INT_VEC2]: 2,
  [GL_INT_VEC2 + 1]: 3,
  [GL_INT_VEC2 + 2]: 4,
  [GL_BOOL]: 1,
};

const WHOLE: ReadonlySet<number> = new Set([
  GL_INT,
  GL_INT_VEC2,
  GL_INT_VEC2 + 1,
  GL_INT_VEC2 + 2,
  GL_BOOL,
]);

const FLOAT_CALLS = [
  'uniform1fv',
  'uniform2fv',
  'uniform3fv',
  'uniform4fv',
] as const;

const INT_CALLS = [
  'uniform1iv',
  'uniform2iv',
  'uniform3iv',
  'uniform4iv',
] as const;
