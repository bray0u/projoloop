import {
  boxesOf,
  isLayerRead,
  type ShaderBoxes,
  type ShaderParameters,
} from '../domain/definitions/shader';
import {
  programText,
  readShader,
  withoutSkipped,
  type ShaderProgram,
  type ShaderReading,
  type ShaderValue,
} from '../domain/shader-code';
import type { LayerId } from '../domain/project';
import type { SourcePass } from './render-plan';
import { followedVariables } from '../domain/shader-mouse';
import { shaderInputs } from '../domain/shader-variables';

export interface ShaderDraw {
  program: ShaderProgram;
  values: readonly ShaderValue[];
  speed: number;
  half: boolean;
  restart: boolean;
  mouse: ShaderMouse;
}

export interface ShaderMouse {
  x: number;
  y: number;
  down: boolean;
}

export function layerReads(program: ShaderProgram): LayerId[] {
  const reads = program.passes.flatMap(({ channels }) =>
    (channels ?? []).flatMap((channel) =>
      channel && isLayerRead(channel.from) ? [channel.from] : [],
    ),
  );
  return [...new Set(reads)];
}

export const shaderLayerReads = (source: SourcePass): LayerId[] =>
  source.kind === 'picture' && source.shader
    ? layerReads(source.shader.program)
    : [];

const keys = new WeakMap<ShaderProgram, string>();

export function shaderKey(program: ShaderProgram): string {
  const known = keys.get(program);
  if (known !== undefined) return known;
  const text = programText(program);
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193);
  }
  const key = `${(hash >>> 0).toString(16)}-${String(text.length)}`;
  keys.set(program, key);
  return key;
}

const KEPT = 8;
const readings = new Map<string, ShaderReading>();

export function shaderReading(
  code: string | ShaderBoxes,
  inputs: readonly string[] = [],
): ShaderReading {
  const { common, buffers, channels } = boxesOf(code);
  const rest =
    typeof code === 'string'
      ? []
      : [JSON.stringify([common, buffers, channels])];
  const key = [boxesOf(code).code, ...rest, ...inputs].join('\0');
  const known = readings.get(key);
  if (known) return known;
  const read = readShader(code, inputs);
  readings.set(key, read);
  for (const oldest of readings.keys()) {
    if (readings.size <= KEPT) break;
    readings.delete(oldest);
  }
  return read;
}

const drawn = new WeakMap<ShaderProgram, ShaderProgram>();

function drawnOf(program: ShaderProgram): ShaderProgram {
  const known = drawn.get(program);
  if (known) return known;
  const made = withoutSkipped(program);
  drawn.set(program, made);
  return made;
}

export function shaderDraw(
  parameters: ShaderParameters,
): ShaderDraw | undefined {
  const { names, values } = shaderInputs(
    parameters,
    followedVariables(parameters),
  );
  const { program } = shaderReading(parameters, names);
  return (
    program && {
      program: drawnOf(program),
      values,
      speed: parameters.speed,
      half: parameters.detail === 'half',
      restart: parameters.restartWhenShown,
      mouse: {
        x: parameters.mouseX,
        y: parameters.mouseY,
        down: parameters.mouseDown,
      },
    }
  );
}
