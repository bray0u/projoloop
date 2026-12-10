import { useState } from 'react';
import type { TargetSpec } from '../../domain/bindings';
import type { Binding, Control } from '../../domain/definitions/controls';
import { text } from '../../domain/strings';
import { valueText } from './binding-words';
import { encoderSteps, mapped } from '../controls/engine';
import { Slider } from '../ui/Slider';
import { Button } from '../ui/Button';
import { ButtonGroup } from '../ui/ButtonGroup';
import type { BindingPart } from './binding-part';

export function rawAt(control: Control, unit: number): number {
  switch (control.type) {
    case 'cc':
    case 'note':
      return Math.round(unit * 127);
    case 'pitch':
      return Math.round(unit * 16383);
    case 'axis':
      return unit * 2 - 1;
    default:
      return unit;
  }
}

export function stepRaw(binding: Binding, up: boolean): number {
  const encoding = binding.encoding ?? 'twos-complement';
  const wanted = up ? 1 : -1;
  for (let raw = 0; raw < 128; raw++) {
    if (encoderSteps(encoding, raw) === wanted) return raw;
  }
  return 0;
}

function TestPosition({
  binding,
  spec,
  runtime,
}: BindingPart & { spec: TargetSpec }) {
  const [position, setPosition] = useState(0.5);
  const send = {
    label: text('binding.execute.send', {
      value: valueText(spec, mapped(binding, position, spec)),
    }),
    onRun: () => {
      runtime.execute(binding.id, rawAt(binding.control, position));
    },
  };
  const release = {
    label: text('binding.execute.release'),
    onRun: () => {
      runtime.execute(binding.id, 0);
    },
  };
  return (
    <>
      <Slider
        aria-label={text('binding.execute.position')}
        min={0}
        max={100}
        value={Math.round(position * 100)}
        onChange={(event) => {
          setPosition(Number(event.target.value) / 100);
        }}
      />
      {binding.mode === null ? (
        <Button onClick={send.onRun}>{send.label}</Button>
      ) : (
        <ButtonGroup
          label={text('binding.test.actions')}
          items={[send, release]}
        />
      )}
    </>
  );
}

function testKind(binding: Binding): 'position' | 'steps' | 'press' {
  if (binding.behavior === 'absolute' || binding.mode !== null) {
    return 'position';
  }
  return binding.behavior === 'relative' ? 'steps' : 'press';
}

export function TestPress({ binding, runtime }: BindingPart) {
  return (
    <Button
      onClick={() => {
        runtime.execute(binding.id, rawAt(binding.control, 1));
        runtime.execute(binding.id, rawAt(binding.control, 0));
      }}
    >
      {text('binding.execute.press')}
    </Button>
  );
}

export function testsByPress(part: BindingPart): boolean {
  return part.spec !== undefined && testKind(part.binding) === 'press';
}

function TestSteps({ binding, runtime }: BindingPart) {
  const step = (up: boolean) => ({
    label: text(up ? 'binding.execute.up' : 'binding.execute.down'),
    onRun: () => {
      runtime.execute(binding.id, stepRaw(binding, up));
    },
  });
  return (
    <ButtonGroup
      label={text('binding.test.actions')}
      items={[step(true), step(false)]}
    />
  );
}

function TestRun(part: BindingPart & { spec: TargetSpec }) {
  return testKind(part.binding) === 'position' ? (
    <TestPosition {...part} />
  ) : (
    <TestSteps {...part} />
  );
}

export function TestRow(part: BindingPart) {
  if (!part.spec || testsByPress(part)) return null;
  return (
    <div
      className="field binding-test"
      role="group"
      aria-label={text('binding.test')}
    >
      <span aria-hidden="true">{text('binding.test')}</span>
      <div className="binding-test-run">
        <TestRun {...part} spec={part.spec} />
      </div>
    </div>
  );
}
