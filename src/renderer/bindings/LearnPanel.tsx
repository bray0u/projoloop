import { Button } from '../ui/Button';
import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import {
  addBinding,
  addControllerWithBinding,
  replaceBindings,
} from '../../domain/binding-edits';
import {
  bindingsOfControl,
  RESERVED_KEYS,
  sameTarget,
  newBinding,
  type TargetSpec,
} from '../../domain/bindings';
import {
  behaviorsFor,
  INPUTS_OF,
  KEYBOARD,
  OSC,
  targetKind,
  type Binding,
  type BindingId,
  type ControllerId,
  type ControllerRef,
  type Input,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { controllerForDevice, deviceName } from './binding-links';
import {
  devicePairing,
  type Captured,
  type ConnectedDevice,
  type ControlsRuntime,
} from '../controls/controls-runtime';
import { MidiAccess } from '../controllers/MidiAccess';
import { controlName } from '../controls/readings';
import { useControls, type ControlsScope } from './controls-scope';
import { specText } from './binding-words';
import { RegionHeading } from '../ui/RegionHeading';

export function defaultInput(
  captured: Pick<Captured, 'control' | 'trigger' | 'reports'>,
  spec: Pick<TargetSpec, 'target'>,
): Input | undefined {
  const kind = targetKind(spec.target);
  const inputs = INPUTS_OF[captured.control.type];
  const order: readonly Input[] = captured.trigger
    ? ['absolute', ...inputs]
    : captured.reports
      ? [captured.reports, ...inputs]
      : inputs;
  return order.find(
    (input) => input !== 'relative' && behaviorsFor(input, kind).length > 0,
  );
}

function othersOnControl(
  project: Project,
  captured: Captured,
  replacing: BindingId | undefined,
): Binding[] {
  return captured.controller
    ? bindingsOfControl(project, captured.controller, captured.control).filter(
        (other) => other.id !== replacing,
      )
    : [];
}

function bindProblem(
  project: Project,
  captured: Captured,
  spec: TargetSpec,
  replacing: BindingId | undefined,
): string | undefined {
  const { control } = captured;
  if (control.type === 'key' && RESERVED_KEYS.includes(control.code)) {
    return text('learn.reserved', { key: controlName(control) });
  }
  if (!defaultInput(captured, spec)) return text('learn.incompatible');
  const others = othersOnControl(project, captured, replacing);
  return others.some((other) => sameTarget(other.target, spec.target))
    ? text('learn.duplicate')
    : undefined;
}

export function LearnPanel({
  spec,
  onDone,
  replacing,
}: {
  spec: TargetSpec;
  onDone: (id: BindingId | undefined) => void;
  replacing?: Binding;
}) {
  const scope = useControls();
  if (!scope) return null;
  return (
    <Listening
      scope={scope}
      spec={spec}
      onDone={onDone}
      replacing={replacing}
    />
  );
}

export function useBindListening({
  scope,
  spec,
  onDone,
  replacing,
}: {
  scope: ControlsScope;
  spec: TargetSpec;
  onDone: (id: BindingId | undefined) => void;
  replacing?: Binding | undefined;
}): { problem: string | undefined; cancel: () => void } {
  const { runtime } = scope;
  const captured = useLearning(runtime, onDone);
  const [problem, setProblem] = useState<string>();
  const handled = useRef<Captured>(undefined);
  useEffect(() => {
    if (!captured || handled.current === captured) return;
    handled.current = captured;
    const project = scope.store.getState().project;
    const found = bindProblem(project, captured, spec, replacing?.id);
    setProblem(found);
    if (found === undefined) {
      onDone(bindCaptured(scope, { captured, spec, replacing }));
    } else {
      runtime.relearn();
    }
  }, [captured, scope, runtime, spec, replacing, onDone]);
  return {
    problem,
    cancel: () => {
      runtime.cancelLearn();
      onDone(undefined);
    },
  };
}

function Listening({
  scope,
  spec,
  onDone,
  replacing,
}: {
  scope: ControlsScope;
  spec: TargetSpec;
  onDone: (id: BindingId | undefined) => void;
  replacing: Binding | undefined;
}) {
  const { runtime } = scope;
  const { problem, cancel } = useBindListening({
    scope,
    spec,
    onDone,
    replacing,
  });
  const target = specText(spec);
  return (
    <section
      className="learn"
      role="group"
      aria-label={text('learn.title', { target })}
    >
      <RegionHeading level={4}>{text('learn.title', { target })}</RegionHeading>
      <p className="sentence" role="status">
        {text('learn.listening')}
      </p>
      {problem && (
        <p className="sentence" role="alert">
          {problem}
        </p>
      )}
      <MidiAccess runtime={runtime} />
      <Button onClick={cancel}>{text('learn.cancel')}</Button>
    </section>
  );
}

function useLearning(
  runtime: ControlsRuntime,
  onDone: (id: BindingId | undefined) => void,
): Captured | undefined {
  const learn = useStore(runtime.state, (state) => state.learn);
  useEffect(() => {
    runtime.startLearn();
    return () => {
      runtime.cancelLearn();
    };
  }, [runtime]);
  const started = useRef(false);
  useEffect(() => {
    if (learn) started.current = true;
    else if (started.current) onDone(undefined);
  }, [learn, onDone]);
  return learn?.captured;
}

const FIXED = { keyboard: KEYBOARD, osc: OSC } as const;

function bindCaptured(
  { runtime, store, newId }: ControlsScope,
  {
    captured,
    spec,
    replacing,
  }: {
    captured: Captured;
    spec: TargetSpec;
    replacing: Binding | undefined;
  },
): BindingId {
  const project = store.getState().project;
  const id = (replacing?.id ?? newId()) as BindingId;
  const { device } = captured;
  const made = (controller: ControllerRef): Binding =>
    newBinding({
      id,
      controller,
      control: captured.control,
      input: defaultInput(captured, spec),
      spec,
    });
  const taken = replacing ? [replacing.id] : [];
  if (device.kind === 'keyboard' || device.kind === 'osc') {
    commitBinding(store, made(FIXED[device.kind]), taken);
    return id;
  }
  const found = { device, controller: captured.controller };
  const pairings = runtime.state.getState().pairings;
  const known = controllerForDevice(project, pairings, found);
  if (known) {
    commitBinding(store, made(known), taken);
  } else {
    const created = newId() as ControllerId;
    store.commit(
      addControllerWithBinding(
        { id: created, kind: device.kind, name: deviceName(device) },
        made(created),
        replacing?.id,
      ),
    );
    pairDevice(runtime, created, device);
    return id;
  }
  if (!captured.controller) pairDevice(runtime, known, device);
  return id;
}

function commitBinding(
  store: ProjectStore,
  binding: Binding,
  taken: readonly BindingId[],
): void {
  store.commit(
    taken.length > 0 ? replaceBindings(taken, binding) : addBinding(binding),
  );
}

function pairDevice(
  runtime: ControlsRuntime,
  controller: ControllerRef,
  device: ConnectedDevice['device'],
): void {
  void runtime.pair(
    controller,
    devicePairing(runtime.state.getState(), device),
  );
  if (device.kind === 'gamepad') runtime.chooseSlot(controller, device.slot);
}
