import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  VARIABLE_FOLLOWS,
  boxesOf,
  type BufferId,
  type ShaderBoxes,
  type ShaderVariable,
} from '../../../domain/definitions/shader';
import { losses } from '../../../domain/delete-losses';
import type { Project, Source, SourceId } from '../../../domain/project';
import type { CommitResult, ProjectStore } from '../../../domain/project-store';
import { boxesKey, severalBoxes } from '../../../domain/shader-box-edits';
import { compileProblems, readShader } from '../../../domain/shader-code';
import {
  setShaderVariable,
  setShaderVariables,
} from '../../../domain/shader-edits';
import {
  reconciled,
  shaderCandidates,
  tickedVariable,
  variableKey,
  type ShaderCandidate,
} from '../../../domain/shader-variables';
import { usesMouse } from '../../../domain/shader-mouse';
import type { ShaderLoss } from '../../../domain/shader-presets';
import { countedText, text } from '../../../domain/strings';
import { drivenLine, goneLine } from '../../app/DeleteConfirmation';
import { ColorRow, cssColor } from '../../color/ColorSetting';
import type { ShaderGuard } from '../../shader-guard';
import { numberFormat, tidyNumber } from '../../ui/field-formats';
import { Hint } from '../../ui/Hint';
import { RegionHeading } from '../../ui/RegionHeading';
import { Select } from '../../ui/Select';
import { CheckField } from '../../ui/SelectField';
import { useValueBox } from '../../ui/ValueField';
import { ReactiveField } from './Reactions';
import type { OrderRow } from './row-order';

type ShaderSource = Extract<Source, { definitionId: 'generated.shader' }>;
type Check = ShaderGuard['check'];

const rgb = (color: readonly number[]) => color.slice(0, 3);

export function variableRows(
  source: ShaderSource,
  store: ProjectStore,
): OrderRow[] {
  return source.parameters.variables.map((variable): OrderRow => {
    const { name } = variable;
    const key = variableKey(name);
    const set = (value: ShaderVariable['value'], gesture?: object) =>
      store.commit(setShaderVariable(source.id, name, value), gesture);
    const reset = () => {
      set(variable.written);
    };
    if (variable.kind === 'color') {
      const alpha = variable.value[3];
      return {
        id: key,
        facts: {
          owner: source.id,
          key,
          value: rgb(variable.value),
          fallback: rgb(variable.written),
          reset,
        },
        node: (
          <ColorRow
            label={name}
            color={variable.value}
            setting={{ owner: source.id, key }}
            onCommit={([r, g, b], gesture) => set([r, g, b, alpha], gesture)}
          />
        ),
      };
    }
    return {
      id: key,
      facts: {
        owner: source.id,
        key,
        value: variable.value,
        fallback: variable.written,
        reset,
      },
      node: (
        <ReactiveField
          setting={key}
          label={name}
          value={variable.value}
          range={{ min: variable.min, max: variable.max }}
          scale={1}
          whole={variable.whole}
          onCommit={(value, gesture) =>
            set(variable.whole ? Math.round(value) : value, gesture)
          }
        />
      ),
    };
  });
}

async function refuses(
  code: ShaderBoxes,
  names: readonly string[],
  check: Check,
): Promise<boolean> {
  const { program } = readShader(code, names);
  if (!program) return true;
  const logs = await check(program.passes.map((pass) => pass.fragment));
  const said = logs.filter((log) => log !== undefined).join('\n');
  return compileProblems(said).length > 0;
}

export async function fixedNames(
  code: string | ShaderBoxes,
  names: readonly string[],
  check: Check,
): Promise<ReadonlySet<string>> {
  const boxes = boxesOf(code);
  if (names.length === 0 || !(await refuses(boxes, names, check))) {
    return new Set();
  }
  const fixed = new Set<string>();
  for (const name of names) {
    if (await refuses(boxes, [name], check)) fixed.add(name);
  }
  return fixed;
}

const NONE: ReadonlySet<string> = new Set();

const PLACE = /^scenes\.[\w.]+: /;

const reasonOf = (reasons: readonly string[]): string | undefined =>
  reasons[0]?.replace(PLACE, '');

function useFixed(
  boxes: ShaderBoxes,
  candidates: readonly ShaderCandidate[],
  check: Check | undefined,
): ReadonlySet<string> {
  const code = boxesKey(boxes);
  const [known, setKnown] = useState<{
    code: string;
    fixed: ReadonlySet<string>;
  }>();
  const latest = useRef(boxes);
  latest.current = boxes;
  useEffect(() => {
    if (!check) return undefined;
    let stale = false;
    const names = [...new Set(candidates.map(({ declared }) => declared))];
    void fixedNames(latest.current, names, check).then((fixed) => {
      if (!stale) setKnown({ code, fixed });
    });
    return () => {
      stale = true;
    };
  }, [code, candidates, check]);
  return known?.code === code ? known.fixed : NONE;
}

function Written({ candidate }: { candidate: ShaderCandidate }) {
  return candidate.kind === 'color' ? (
    <span
      className="shader-var-color"
      style={{ '--sample': cssColor(candidate.value) } as CSSProperties}
    />
  ) : (
    <span>{tidyNumber(candidate.value)}</span>
  );
}

const plain = numberFormat(1);

const END_FORMAT: typeof plain = {
  ...plain,
  parse: (typed) => plain.parse(typed) ?? Number.NaN,
};

const notNumber = (): CommitResult => ({
  ok: false,
  reasons: [text('shader.variable.end')],
});

type NumberVariable = Extract<ShaderVariable, { kind: 'number' }>;
type SetEnd = (end: 'min' | 'max', value: number) => CommitResult;

function useEnd(variable: NumberVariable, end: 'min' | 'max', onEnd: SetEnd) {
  const [why, setWhy] = useState<string>();
  return useValueBox({
    name: text(`shader.variable.${end}`, { name: variable.name }),
    value: variable[end],
    format: END_FORMAT,
    problem: why ?? '',
    onCommit: (value) => {
      const result = Number.isNaN(value) ? notNumber() : onEnd(end, value);
      setWhy(result.ok ? undefined : reasonOf(result.reasons));
      return result;
    },
  });
}

function Ends({
  variable,
  onEnd,
}: {
  variable: NumberVariable;
  onEnd: SetEnd;
}) {
  const min = useEnd(variable, 'min', onEnd);
  const max = useEnd(variable, 'max', onEnd);
  return (
    <>
      {min.input}
      {max.input}
      {min.problem}
      {max.problem}
    </>
  );
}

function EndCells({
  variable,
  locked,
  onEnd,
}: {
  variable: ShaderVariable | undefined;
  locked: boolean;
  onEnd: SetEnd;
}) {
  if (variable?.kind !== 'number') {
    return (
      <>
        <span />
        <span />
      </>
    );
  }
  if (!locked) return <Ends variable={variable} onEnd={onEnd} />;
  return (
    <>
      <span>{tidyNumber(variable.min)}</span>
      <span>{tidyNumber(variable.max)}</span>
    </>
  );
}

type Follows = NumberVariable['follows'];

function FollowCell({
  variable,
  locked,
  onFollow,
}: {
  variable: ShaderVariable | undefined;
  locked: boolean;
  onFollow: (follows: Follows) => void;
}) {
  if (variable?.kind !== 'number') return <span />;
  return (
    <Select
      label={text('shader.variable.follows', { name: variable.name })}
      value={variable.follows === 'none' ? '' : variable.follows}
      first={{ name: text('shader.follows.none') }}
      choices={VARIABLE_FOLLOWS.filter((follows) => follows !== 'none').map(
        (follows) => ({
          value: follows,
          name: text(`shader.follows.${follows}`),
        }),
      )}
      disabled={locked}
      onChange={(follows) => {
        onFollow(follows === '' ? 'none' : (follows as Follows));
      }}
    />
  );
}

function Line({
  candidate,
  named,
  variable,
  fixed,
  locked,
  skipped,
  onTick,
  onEnd,
  onFollow,
}: {
  onFollow: (follows: Follows) => void;
  candidate: ShaderCandidate;
  named: boolean;
  variable: ShaderVariable | undefined;
  fixed: boolean;
  locked: boolean;
  skipped: boolean;
  onTick: (ticked: boolean) => void;
  onEnd: SetEnd;
}) {
  const off = locked || skipped;
  const label = named
    ? text('shader.variable.in', {
        name: candidate.name,
        box: text(`shader.box.${candidate.box}`),
      })
    : candidate.name;
  if (!variable && fixed) {
    return (
      <div className="shader-var-fixed">
        <span>{label}</span>
        <Hint>{text('shader.variable.fixed')}</Hint>
      </div>
    );
  }
  return (
    <>
      <div className="field-checks">
        <CheckField
          label={label}
          checked={variable !== undefined}
          disabled={off}
          tip={
            skipped
              ? text('shader.variable.skipped', {
                  box: text(`shader.box.${candidate.box}`),
                })
              : undefined
          }
          onChange={onTick}
        />
      </div>
      <span>{text(`shader.variable.${candidate.kind}`)}</span>
      <Written candidate={candidate} />
      <EndCells variable={variable} locked={off} onEnd={onEnd} />
      <FollowCell variable={variable} locked={off} onFollow={onFollow} />
    </>
  );
}

const whole = (variable: ShaderVariable): boolean =>
  variable.kind === 'number' && variable.whole;

const withTick = (
  saved: readonly ShaderVariable[],
  candidate: ShaderCandidate,
  on: boolean,
): ShaderVariable[] =>
  on
    ? [...saved, tickedVariable(candidate)]
    : saved.filter((entry) => entry.name !== candidate.name);

const withEnd = (
  saved: readonly ShaderVariable[],
  name: string,
  end: 'min' | 'max',
  value: number,
): ShaderVariable[] =>
  saved.map((entry) =>
    entry.name === name
      ? { ...entry, [end]: whole(entry) ? Math.round(value) : value }
      : entry,
  );

const withFollow = (
  saved: readonly ShaderVariable[],
  name: string,
  follows: Follows,
): ShaderVariable[] =>
  saved.map((entry) =>
    entry.name === name && entry.kind === 'number'
      ? { ...entry, follows }
      : entry,
  );

const HEADS = [
  'name',
  'kind',
  'value',
  'min.head',
  'max.head',
  'follows.head',
] as const;

export function VariableList({
  source,
  store,
  code,
  skipped,
  locked,
  check,
}: {
  source: ShaderSource;
  store: ProjectStore;
  code: ShaderBoxes;
  skipped: readonly BufferId[];
  locked: boolean;
  check: Check | undefined;
}) {
  const candidates = shaderCandidates(code);
  const saved = source.parameters.variables;
  const ticked = locked ? reconciled(saved, code).kept : saved;
  const fixed = useFixed(code, candidates, locked ? undefined : check);
  const [refused, setRefused] = useState<string>();
  if (candidates.length === 0) return null;
  const named = severalBoxes(code);
  const save = (next: readonly ShaderVariable[], quiet = false) => {
    const result = store.commit(setShaderVariables(source.id, next));
    setRefused(result.ok || quiet ? undefined : reasonOf(result.reasons));
    return result;
  };
  return (
    <>
      <div className="shader-head">
        <RegionHeading>{text('shader.variables')}</RegionHeading>
      </div>
      <div
        className="shader-vars"
        role="group"
        aria-label={text('shader.variables')}
      >
        {HEADS.map((head) => (
          <Hint key={head}>{text(`shader.variable.${head}`)}</Hint>
        ))}
        {candidates.map((candidate) => (
          <Line
            key={candidate.name}
            candidate={candidate}
            named={named}
            variable={ticked.find((entry) => entry.name === candidate.name)}
            fixed={fixed.has(candidate.declared)}
            locked={locked}
            skipped={skipped.some((buffer) => buffer === candidate.box)}
            onTick={(on) => {
              save(withTick(saved, candidate, on));
            }}
            onEnd={(end, value) =>
              save(withEnd(saved, candidate.name, end, value), true)
            }
            onFollow={(follows) => {
              save(withFollow(saved, candidate.name, follows));
            }}
          />
        ))}
      </div>
      {locked && <Hint>{text('shader.variables.locked')}</Hint>}
      {refused !== undefined && (
        <p className="problem-text" role="alert">
          {refused}
        </p>
      )}
    </>
  );
}

export function applyLoss(
  project: Project,
  source: ShaderSource,
  code: ShaderBoxes,
): string | undefined {
  const { kept, lost } = reconciled(source.parameters.variables, code);
  return lossText(project, source.id, {
    names: lost.map((variable) => variable.name),
    mouse:
      usesMouse(source.parameters) && !usesMouse({ ...code, variables: kept }),
  });
}

export function lossText(
  project: Project,
  sourceId: SourceId,
  { names, mouse }: ShaderLoss,
): string | undefined {
  if (names.length === 0 && !mouse) return undefined;
  const doomed = { kind: 'variables', source: sourceId, names, mouse } as const;
  const lost = losses(project, doomed);
  const binds = lost.bindings.length;
  const parts = [
    binds > 0 ? countedText('shader.apply.binds', binds) : undefined,
    drivenLine(lost),
  ].filter((part) => part !== undefined);
  if (parts.length === 0) return undefined;
  return [goneLine(doomed), ...parts, text('delete.undo')].join(' ');
}
