import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { CommitResult } from '../../domain/project-store';
import type { NumberRange } from '../../domain/values';
import { numberFormat, tidyNumber, type FieldFormat } from './field-formats';
import { text } from '../../domain/strings';

export interface ValueFieldProps<Value> {
  label: string;
  value: Value;
  format: FieldFormat<Value>;
  problem: string;
  unit?: string | undefined;
  name?: string | undefined;
  onCommit: (value: Value) => CommitResult;
}

function useTypedText<Value>(
  format: FieldFormat<Value>,
  onCommit: (value: Value) => CommitResult,
) {
  const [typed, setTyped] = useState<string>();
  const [refused, setRefused] = useState(false);
  const [blocked, setBlocked] = useState<string>();
  return {
    typed,
    refused,
    blocked,
    type(text: string) {
      setTyped(text);
      setRefused(false);
    },
    restore() {
      setTyped(undefined);
      setRefused(false);
    },
    commit() {
      if (typed === undefined) return;
      const parsed = format.parse(typed);
      const result = parsed === undefined ? undefined : onCommit(parsed);
      if (!result?.ok) {
        setRefused(true);
        setBlocked(result?.blocked ? result.reasons[0] : undefined);
        return;
      }
      setTyped(undefined);
    },
  };
}

type ValueBoxProps<Value> = Omit<ValueFieldProps<Value>, 'label'> & {
  labelledBy?: string;
  onCancel?: () => void;
};

function boxEscape(
  event: KeyboardEvent,
  field: { typed: string | undefined; restore: () => void },
  onCancel: (() => void) | undefined,
): void {
  if (event.key !== 'Escape') return;
  if (field.typed === undefined && !onCancel) return;
  event.stopPropagation();
  field.restore();
  onCancel?.();
}

export function useValueBox<Value>({
  labelledBy,
  value,
  format,
  problem,
  unit,
  name,
  onCommit,
  onCancel,
}: ValueBoxProps<Value>) {
  const field = useTypedText(format, onCommit);
  const problemId = useId();
  const input = (
    <input
      type="text"
      value={field.typed ?? format.format(value)}
      aria-label={name}
      aria-labelledby={labelledBy}
      aria-invalid={field.refused}
      aria-describedby={field.refused ? problemId : undefined}
      data-uncommitted={field.typed === undefined ? undefined : ''}
      onChange={(event) => {
        field.type(event.target.value);
      }}
      onBlur={() => {
        field.commit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') field.commit();
        else boxEscape(event, field, onCancel);
      }}
    />
  );
  return {
    input:
      unit === undefined ? (
        input
      ) : (
        <span
          className="unit-box"
          style={{ '--unit-chars': unit.length } as CSSProperties}
        >
          {input}
          <span className="unit" aria-hidden="true">
            {unit}
          </span>
        </span>
      ),
    problem: field.refused && (
      <p className="field-problem" role="alert" id={problemId}>
        {field.blocked ?? problem}
      </p>
    ),
  };
}

export function ValueBox<Value>(props: ValueBoxProps<Value>) {
  const box = useValueBox(props);
  return (
    <>
      {box.input}
      {box.problem}
    </>
  );
}

export function ValueField<Value>({ label, ...rest }: ValueFieldProps<Value>) {
  const box = useValueBox(rest);
  return (
    <div className="field-group">
      <label className="field">
        <span>{label}</span>
        {box.input}
      </label>
      {box.problem}
    </div>
  );
}

export interface NumberFieldProps {
  label: string;
  value: number;
  range: NumberRange;
  scale?: number;
  problem?: string | undefined;
  unit?: string | undefined;
  onCommit: (value: number, gesture?: object) => CommitResult;
}

export function rangeProblem(range: NumberRange, scale: number): string {
  return text('field.number', {
    min: tidyNumber(range.min * scale),
    max: tidyNumber(range.max * scale),
  });
}

export function labelUnit(label: string): {
  name: string;
  unit?: string | undefined;
} {
  const [, name, unit] = /^(.+) \(([^() ]{1,6})\)$/.exec(label) ?? [];
  return name === undefined ? { name: label } : { name, unit };
}

export function shownUnit(
  label: string,
  scale: number,
  asked: string | undefined,
): { name: string; unit: string | undefined; full: string } {
  const own = labelUnit(label);
  const unit = asked ?? own.unit ?? (scale === 100 ? '%' : undefined);
  return {
    name: own.name,
    unit,
    full: unit === undefined ? own.name : `${own.name} (${unit})`,
  };
}

export function NumberField({
  label,
  value,
  range,
  scale = 1,
  problem,
  unit,
  onCommit,
}: NumberFieldProps) {
  const shown = shownUnit(label, scale, unit);
  return (
    <ValueField
      label={shown.name}
      name={shown.unit === undefined ? undefined : shown.full}
      unit={shown.unit}
      value={value}
      format={numberFormat(scale)}
      problem={problem ?? rangeProblem(range, scale)}
      onCommit={onCommit}
    />
  );
}
