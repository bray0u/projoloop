import { useState } from 'react';
import { useStore } from 'zustand';
import {
  resetRange,
  setBindingInput,
  setBindingSetting,
} from '../../domain/binding-edits';
import { rangeProblem, type TargetSpec } from '../../domain/bindings';
import {
  behaviorsFor,
  CONTROL_SOURCE,
  ENCODINGS,
  INPUTS_OF,
  MODES,
  STEP_ENDS,
  targetKind,
  type Behavior,
  type Binding,
} from '../../domain/definitions/controls';
import { setOscAddress } from '../../domain/binding-edits';
import type { CommitResult } from '../../domain/project-store';
import { labelText, text } from '../../domain/strings';
import { valueText } from './binding-words';
import { Button } from '../ui/Button';
import { WarningIcon } from '../ui/icons';
import { CheckField, SelectField } from '../ui/SelectField';
import { NumberRow } from '../ui/SettingRow';
import { nameFormat } from '../ui/field-formats';
import { labelUnit, ValueField } from '../ui/ValueField';
import { setter, type BindingPart } from './binding-part';
import { Hint } from '../ui/Hint';

export function HowItWorks({ binding, store }: BindingPart) {
  const kind = targetKind(binding.target);
  const set = setter(store, binding);
  const inputs = INPUTS_OF[binding.control.type].filter(
    (input) => behaviorsFor(input, kind).length > 0,
  );
  const behaviors = behaviorsFor(binding.input, kind);
  return (
    <>
      {inputs.length > 1 && (
        <SelectField
          label={text('binding.input')}
          value={binding.input}
          choices={inputs}
          name={(input) => text(`binding.input.${input}`)}
          onChange={(input) => store.commit(setBindingInput(binding.id, input))}
        />
      )}
      {behaviors.length > 1 && (
        <SelectField
          label={text('binding.behavior')}
          value={binding.behavior}
          choices={behaviors}
          name={(behavior) => text(`binding.behavior.${behavior}`)}
          onChange={(behavior) => set('behavior', behavior)}
        />
      )}
      {binding.mode !== null && (
        <SelectField
          label={text('binding.mode')}
          value={binding.mode}
          choices={MODES}
          name={(mode) => text(`binding.mode.${mode}`)}
          onChange={(mode) => set('mode', mode)}
        />
      )}
      {binding.encoding !== null && (
        <SelectField
          label={text('binding.encoding')}
          value={binding.encoding}
          choices={ENCODINGS}
          name={(encoding) => text(`binding.encoding.${encoding}`)}
          onChange={(encoding) => set('encoding', encoding)}
        />
      )}
    </>
  );
}

export function OscAddress({ binding, store }: BindingPart) {
  if (binding.control.type !== 'osc') return null;
  return (
    <ValueField
      label={text('binding.address')}
      value={binding.control.address}
      format={nameFormat}
      problem={text('binding.address.problem')}
      onCommit={(address) => store.commit(setOscAddress(binding.id, address))}
    />
  );
}

function targetUnit(spec: TargetSpec): string | undefined {
  return labelUnit(labelText(spec.label)).unit;
}

type RangeCommit = (change: Partial<Binding>, gesture?: object) => CommitResult;

const RANGED: readonly Behavior[] = ['absolute', 'velocity', 'step', 'toggle'];
const INVERTIBLE: readonly Behavior[] = ['absolute', 'relative', 'velocity'];

export function RangeSettings({
  binding,
  spec,
  store,
  problem,
  commit,
}: BindingPart & {
  problem: string | undefined;
  commit: RangeCommit;
}) {
  const set = setter(store, binding);
  const ranged =
    spec !== undefined &&
    targetKind(binding.target) === 'continuous' &&
    RANGED.includes(binding.behavior);
  return (
    <>
      {ranged && (
        <>
          <NumberRow
            label={text('binding.min')}
            value={binding.min}
            range={spec.range}
            scale={spec.scale}
            unit={targetUnit(spec)}
            problem={problem}
            onCommit={(min, gesture) => commit({ min }, gesture)}
          />
          <NumberRow
            label={text('binding.max')}
            value={binding.max}
            range={spec.range}
            scale={spec.scale}
            unit={targetUnit(spec)}
            problem={problem}
            onCommit={(max, gesture) => commit({ max }, gesture)}
          />
          <Button onClick={() => store.commit(resetRange(binding.id, spec))}>
            {text('binding.reset.range')}
          </Button>
        </>
      )}
      {INVERTIBLE.includes(binding.behavior) && (
        <CheckField
          label={text('binding.invert')}
          checked={binding.invert}
          onChange={(checked) => set('invert', checked)}
        />
      )}
    </>
  );
}

function stepRange(rate: boolean, span: number) {
  return rate
    ? { range: { min: span / 100, max: span * 10 }, curve: 'log' as const }
    : { range: { min: 0.0001, max: span }, curve: undefined };
}

export function StepSize({ binding, spec, store }: BindingPart) {
  const rate = binding.mode === 'rate';
  const stepping =
    rate || binding.behavior === 'relative' || binding.behavior === 'step';
  if (!spec || !stepping) return null;
  const { range, curve } = stepRange(rate, spec.range.max - spec.range.min);
  return (
    <NumberRow
      label={text(rate ? 'binding.rate' : 'binding.step')}
      value={binding.step}
      range={range}
      curve={{ curve }}
      scale={spec.scale}
      unit={targetUnit(spec)}
      onCommit={(step, gesture) =>
        step < range.min || step > range.max
          ? { ok: false, reasons: [] }
          : store.commit(setBindingSetting(binding.id, 'step', step), gesture)
      }
    />
  );
}

export function StepWay({ binding, store }: BindingPart) {
  if (binding.behavior !== 'step') return null;
  const set = setter(store, binding);
  return (
    <>
      <SelectField
        label={text('binding.step.direction')}
        value={binding.stepUp ? 'up' : 'down'}
        choices={['up', 'down'] as const}
        name={(direction) => text(`binding.step.${direction}`)}
        onChange={(direction) => set('stepUp', direction === 'up')}
      />
      <SelectField
        label={text('binding.step.end')}
        value={binding.stepEnd}
        choices={STEP_ENDS}
        name={(end) => text(`binding.step.end.${end}`)}
        onChange={(end) => set('stepEnd', end)}
      />
    </>
  );
}

export function FixedValue({
  binding,
  spec,
  store,
  problem,
  commit,
}: BindingPart & {
  problem: string | undefined;
  commit: RangeCommit;
}) {
  if (binding.behavior !== 'fixed' || !spec) return null;
  if (targetKind(binding.target) === 'continuous') {
    return (
      <NumberRow
        label={text('binding.fixed')}
        value={binding.fixed}
        range={spec.range}
        scale={spec.scale}
        unit={targetUnit(spec)}
        problem={problem}
        onCommit={(fixed, gesture) => commit({ fixed }, gesture)}
      />
    );
  }
  return (
    <SelectField
      label={text('binding.fixed')}
      value={binding.fixed >= 0.5 ? 'show' : 'hide'}
      choices={['show', 'hide'] as const}
      name={(value) => text(`binding.fixed.${value}`)}
      onChange={(value) =>
        setter(store, binding)('fixed', value === 'show' ? 1 : 0)
      }
    />
  );
}

export function Feedback({ binding, store, runtime }: BindingPart) {
  const pairing = useStore(
    runtime.state,
    (state) => state.pairings[binding.controller],
  );
  if (CONTROL_SOURCE[binding.control.type] !== 'midi') return null;
  const output = pairing?.kind === 'midi' && pairing.output !== null;
  return (
    <>
      <CheckField
        label={text('binding.feedback')}
        checked={binding.feedback}
        onChange={(checked) => setter(store, binding)('feedback', checked)}
      />
      {binding.feedback && !output && (
        <Problem words={text('binding.feedback.no.output')} />
      )}
    </>
  );
}

export function Takeover({ project, binding, spec, runtime }: BindingPart) {
  useStore(runtime.state, (state) => state.liveVersion);
  if (!spec || binding.behavior !== 'absolute' || binding.mode !== null) {
    return null;
  }
  const current = runtime.engine.stable(project, spec) ?? binding.min;
  return (
    <Hint>
      {text('binding.takeover', { current: valueText(spec, current) })}
    </Hint>
  );
}

export function Problem({ words, role }: { words: string; role?: 'status' }) {
  return (
    <p className="binding-alert" role={role}>
      <WarningIcon />
      {words}
    </p>
  );
}

export function useRangeCommit(part: BindingPart) {
  const { binding, spec, store } = part;
  const [problem, setProblem] = useState<string>();
  const commit: RangeCommit = (change, gesture) => {
    const reason = spec && rangeProblem({ ...binding, ...change }, spec);
    const message = reason && text(reason);
    setProblem(message);
    if (!spec || message)
      return { ok: false, reasons: message ? [message] : [] };
    const [key, value] = Object.entries(change)[0] as [
      'min' | 'max' | 'fixed',
      number,
    ];
    return store.commit(setBindingSetting(binding.id, key, value), gesture);
  };
  return { problem, commit };
}
