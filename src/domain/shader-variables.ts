import {
  declarationsOf,
  partsOf,
  type Declaration,
} from './shader-declarations';
import {
  boxesOf,
  boxTexts,
  type ShaderBoxes,
  type ShaderBoxId,
  type ShaderVariable,
} from './definitions/shader';
import type { Color, NumberRange } from './values';

export const variableKey = (name: string): string => `var:${name}`;

interface Found {
  name: string;
  declared: string;
  part: number;
  line: number;
  box: ShaderBoxId;
}

export type ShaderCandidate = Found &
  (
    | {
        kind: 'number';
        whole: boolean;
        value: number;
        range?: NumberRange;
      }
    | { kind: 'color'; value: Color }
  );

const unit = (value: number): boolean => value >= 0 && value <= 1;

const clamped = (value: number): number => Math.min(1, Math.max(0, value));

function ownRange(
  { ends }: Declaration,
  part: number,
): NumberRange | undefined {
  const min = ends?.min[part];
  const max = ends?.max[part];
  return min === undefined || max === undefined ? undefined : { min, max };
}

function numberCandidate(
  declaration: Declaration,
  part: number,
  name: string,
  box: ShaderBoxId,
): ShaderCandidate {
  const range = ownRange(declaration, part);
  return {
    kind: 'number',
    name,
    declared: declaration.name,
    part,
    line: declaration.line,
    box,
    whole: declaration.type === 'int',
    value: declaration.value[part] ?? 0,
    ...(range && { range }),
  };
}

function candidatesOf(
  declaration: Declaration,
  box: ShaderBoxId,
): ShaderCandidate[] {
  const { name, type, value, origin, line } = declaration;
  if (partsOf(type) === 1) return [numberCandidate(declaration, 0, name, box)];
  if (type === 'vec2') {
    return ['x', 'y'].map((axis, part) =>
      numberCandidate(declaration, part, `${name}.${axis}`, box),
    );
  }
  if (origin !== 'isf' && !value.every(unit)) return [];
  const [r = 0, g = 0, b = 0, a = 1] = value.map(clamped);
  return [
    {
      kind: 'color',
      name,
      declared: name,
      part: 0,
      line,
      box,
      value: [r, g, b, a],
    },
  ];
}

const KEPT = 8;
const found = new Map<string, ShaderCandidate[]>();

function inOneBox(
  boxes: readonly [ShaderBoxId, Declaration[]][],
): [ShaderBoxId, Declaration[]][] {
  const counts = new Map<string, number>();
  for (const [, declarations] of boxes) {
    for (const { name } of declarations) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return boxes.map(([box, declarations]) => [
    box,
    declarations.filter(({ name }) => counts.get(name) === 1),
  ]);
}

export function shaderCandidates(
  pasted: string | ShaderBoxes,
): ShaderCandidate[] {
  const texts = boxTexts(boxesOf(pasted));
  const code = texts.map(([, text]) => text).join('\0');
  const known = found.get(code);
  if (known) return known;
  const candidates = inOneBox(
    texts.map(([box, text]) => [box, declarationsOf(text)]),
  ).flatMap(([box, declarations]) =>
    declarations.flatMap((declaration) => candidatesOf(declaration, box)),
  );
  found.set(code, candidates);
  for (const oldest of found.keys()) {
    if (found.size <= KEPT) break;
    found.delete(oldest);
  }
  return candidates;
}

export function proposedRange(
  candidate: Extract<ShaderCandidate, { kind: 'number' }>,
): NumberRange {
  if (candidate.range) return candidate.range;
  const twice = candidate.value * 2;
  if (twice > 0) return { min: 0, max: twice };
  return twice < 0 ? { min: twice, max: 0 } : { min: 0, max: 1 };
}

export function tickedVariable(candidate: ShaderCandidate): ShaderVariable {
  const { name } = candidate;
  if (candidate.kind === 'color') {
    return {
      kind: 'color',
      name,
      value: candidate.value,
      written: candidate.value,
    };
  }
  const { value, whole } = candidate;
  return {
    kind: 'number',
    name,
    value,
    written: value,
    ...proposedRange(candidate),
    whole,
    follows: 'none',
  };
}

const sameValue = (a: number | Color, b: number | Color): boolean =>
  [a].flat().join() === [b].flat().join();

export function candidateFor(
  variable: ShaderVariable,
  candidates: readonly ShaderCandidate[],
): ShaderCandidate | undefined {
  return candidates.find(
    (candidate) =>
      candidate.name === variable.name &&
      candidate.kind === variable.kind &&
      (candidate.kind !== 'number' ||
        variable.kind !== 'number' ||
        candidate.whole === variable.whole),
  );
}

function rewritten(
  variable: ShaderVariable,
  candidate: ShaderCandidate,
): ShaderVariable {
  if (sameValue(variable.written, candidate.value)) return variable;
  if (variable.kind === 'color' || candidate.kind === 'color') {
    return tickedVariable({ ...candidate, name: variable.name });
  }
  const { value } = candidate;
  return {
    ...variable,
    value,
    written: value,
    min: Math.min(variable.min, value),
    max: Math.max(variable.max, value),
  };
}

export function reconciled(
  variables: readonly ShaderVariable[],
  code: string | ShaderBoxes,
): { kept: ShaderVariable[]; lost: ShaderVariable[] } {
  const candidates = shaderCandidates(code);
  const kept: ShaderVariable[] = [];
  const lost: ShaderVariable[] = [];
  for (const variable of variables) {
    const candidate = candidateFor(variable, candidates);
    if (candidate) kept.push(rewritten(variable, candidate));
    else lost.push(variable);
  }
  return { kept, lost };
}

export interface ShaderInputs {
  names: string[];
  values: { name: string; value: number[] }[];
}

export function shaderInputs(
  code: string | ShaderBoxes,
  variables: readonly ShaderVariable[],
): ShaderInputs {
  const candidates = shaderCandidates(code);
  const values = new Map<string, number[]>();
  for (const variable of variables) {
    const candidate = candidateFor(variable, candidates);
    if (!candidate) continue;
    const { declared, part } = candidate;
    const numbers =
      values.get(declared) ??
      candidates
        .filter((entry) => entry.declared === declared)
        .flatMap((entry) => entry.value);
    if (variable.kind === 'color') numbers.splice(0, 4, ...variable.value);
    else numbers[part] = variable.value;
    values.set(declared, numbers);
  }
  return {
    names: [...values.keys()],
    values: [...values].map(([name, value]) => ({ name, value })),
  };
}
