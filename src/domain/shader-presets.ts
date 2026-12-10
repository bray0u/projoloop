import { z } from 'zod';
import {
  SHADER_DEFINITION_ID,
  SHADER_DEFINITION_VERSION,
  shaderParametersSchema,
  type ShaderParameters,
  type ShaderVariable,
} from './definitions/shader';
import { allLayers, onSourceOf, type Edit } from './edits';
import { presetNameSchema } from './presets';
import type { Project, SourceId } from './project';
import { readShader } from './shader-code';
import { settleSeconds } from './second-pictures';
import { dropDrivers } from './shader-edits';
import { usesMouse } from './shader-mouse';
import { reconciled } from './shader-variables';
import { countedText, text } from './strings';

const BODY_KEYS = [
  'code',
  'common',
  'buffers',
  'channels',
  'speed',
  'detail',
  'restartWhenShown',
  'variables',
] as const satisfies readonly (keyof ShaderParameters)[];

export type ShaderPresetBody = Pick<
  ShaderParameters,
  (typeof BODY_KEYS)[number]
>;

export interface ShaderPreset {
  name: string;
  shader: ShaderPresetBody;
}

const shaderPresetFileSchema = z.object({
  source: z.literal(SHADER_DEFINITION_ID),
  version: z.number().int().min(0),
  name: presetNameSchema,
  shader: z.record(z.string(), z.unknown()),
});

export type ShaderPresetFile = z.infer<typeof shaderPresetFileSchema>;

export function shaderPresetBody(
  parameters: ShaderPresetBody,
): ShaderPresetBody {
  const picked = Object.fromEntries(
    BODY_KEYS.map((key) => [key, parameters[key]]),
  ) as ShaderPresetBody;
  return JSON.parse(JSON.stringify(picked)) as ShaderPresetBody;
}

export function parseShaderPreset(input: unknown): ShaderPreset | undefined {
  const file = shaderPresetFileSchema.safeParse(input);
  if (!file.success) return undefined;
  const parameters = shaderParametersSchema.safeParse(file.data.shader);
  if (!parameters.success) return undefined;
  const shader = shaderPresetBody(parameters.data);
  if (reconciled(shader.variables, shader).lost.length > 0) return undefined;
  return { name: file.data.name, shader };
}

export function shaderPresetFile(preset: ShaderPreset): ShaderPresetFile {
  return {
    source: SHADER_DEFINITION_ID,
    version: SHADER_DEFINITION_VERSION,
    name: preset.name,
    shader: shaderPresetBody(preset.shader),
  };
}

export function shaderPresetLine(shader: ShaderPresetBody): string {
  const { form } = readShader(shader);
  const count = shader.variables.length;
  return [
    text(form === undefined ? 'shader.form.unknown' : `shader.form.${form}`),
    ...(count > 0 ? [countedText('shader.preset.variables', count)] : []),
  ].join(' · ');
}

export interface ShaderLoss {
  names: string[];
  mouse: boolean;
}

const sameVariable = (a: ShaderVariable) => (b: ShaderVariable) =>
  a.name === b.name && a.kind === b.kind;

export function lossOf(
  parameters: ShaderParameters,
  shader: ShaderPresetBody,
): ShaderLoss {
  return {
    names: parameters.variables
      .filter((variable) => !shader.variables.some(sameVariable(variable)))
      .map((variable) => variable.name),
    mouse: usesMouse(parameters) && !usesMouse(shader),
  };
}

export function presetLoss(
  project: Project,
  id: SourceId,
  shader: ShaderPresetBody,
): ShaderLoss {
  const source = allLayers(project).find(
    (layer) => layer.source.id === id,
  )?.source;
  if (source?.definitionId !== SHADER_DEFINITION_ID) {
    return { names: [], mouse: false };
  }
  return lossOf(source.parameters, shader);
}

function holdingLanes(
  project: Project,
  id: SourceId,
  variables: readonly ShaderVariable[],
): ShaderVariable[] {
  return variables.map((variable) => {
    if (variable.kind !== 'number') return variable;
    const values = project.scenes.flatMap((scene) =>
      scene.timeline.lanes
        .filter(
          ({ target }) =>
            target.owner === id && target.key === `var:${variable.name}`,
        )
        .flatMap((lane) => lane.points.map((point) => point.value))
        .filter((value) => typeof value === 'number'),
    );
    if (values.length === 0) return variable;
    const round = variable.whole ? Math.round : (value: number) => value;
    return {
      ...variable,
      min: round(Math.min(variable.min, ...values)),
      max: round(Math.max(variable.max, ...values)),
    };
  });
}

export function applyShaderPreset(
  id: SourceId,
  shader: ShaderPresetBody,
): Edit {
  return onSourceOf(
    'shader.preset',
    id,
    [SHADER_DEFINITION_ID],
    (source, project) => {
      const { names, mouse } = lossOf(source.parameters, shader);
      dropDrivers(project, source.id, names, mouse);
      const body = shaderPresetBody(shader);
      body.variables = holdingLanes(project, source.id, body.variables);
      Object.assign(source.parameters, body);
      for (const scene of project.scenes) settleSeconds(scene);
    },
  );
}
