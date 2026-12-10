import {
  boxesOf,
  boxTexts,
  type ShaderBoxes,
  type ShaderParameters,
  type ShaderVariable,
} from './definitions/shader';
import { withoutComments } from './shader-declarations';
import type { ParameterSpec } from './parameters';

export const MOUSE_X = 'mouseX';
export const MOUSE_Y = 'mouseY';
export const MOUSE_DOWN = 'mouseDown';

export const MOUSE_KEYS = [MOUSE_X, MOUSE_Y, MOUSE_DOWN] as const;

export const MOUSE_SPECS: readonly ParameterSpec[] = [
  {
    key: MOUSE_X,
    range: { min: 0, max: 1 },
    boundary: 'clamp',
    label: 'shader.mouse.x',
    scale: 100,
  },
  {
    key: MOUSE_Y,
    range: { min: 0, max: 1 },
    boundary: 'clamp',
    label: 'shader.mouse.y',
    scale: 100,
  },
];

const READS = /\biMouse\b|\buniform\s+(?:\w+\s+)?\w+\s+(?:u_mouse|mouse)\b/;

const read = new Map<string, boolean>();
const KEPT = 8;

export function readsMouse(pasted: string | ShaderBoxes): boolean {
  const texts = boxTexts(boxesOf(pasted)).map(([, text]) => text);
  const code = texts.join('\u0000');
  const known = read.get(code);
  if (known !== undefined) return known;
  const found = texts.some((text) => READS.test(withoutComments(text)));
  if (read.size >= KEPT) read.delete([...read.keys()][0] ?? '');
  read.set(code, found);
  return found;
}

export function lostShaderKeys(
  names: readonly string[],
  mouse: boolean,
): Set<string> {
  return new Set([
    ...names.map((name) => `var:${name}`),
    ...(mouse ? MOUSE_KEYS : []),
  ]);
}

type MouseUser = ShaderBoxes & { variables: readonly ShaderVariable[] };

const follows = (variable: ShaderVariable): boolean =>
  variable.kind === 'number' && variable.follows !== 'none';

export function usesMouse(parameters: MouseUser): boolean {
  return parameters.variables.some(follows) || readsMouse(parameters);
}

export function followedVariables({
  variables,
  mouseX,
  mouseY,
}: Pick<
  ShaderParameters,
  'variables' | 'mouseX' | 'mouseY'
>): ShaderVariable[] {
  return variables.map((variable) => {
    if (variable.kind !== 'number' || variable.follows === 'none') {
      return variable;
    }
    const share = variable.follows === MOUSE_X ? mouseX : mouseY;
    const value = variable.min + (variable.max - variable.min) * share;
    return { ...variable, value: variable.whole ? Math.round(value) : value };
  });
}
