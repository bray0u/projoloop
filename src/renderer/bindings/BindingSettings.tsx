import { TimelineDrives } from '../timeline/TimelineDrives';
import { useState, type Ref } from 'react';
import { useStore } from 'zustand';
import { bindingState, targetSpec } from '../../domain/bindings';
import {
  behaviorsFor,
  OSC,
  targetKind,
  type Binding,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { BindingGlyph } from './BindingGlyph';
import {
  behaviorWord,
  bindingText,
  controllerName,
  standardOf,
  targetText,
} from './binding-words';
import type { ControlsScope } from './controls-scope';
import { availability, type ControlsState } from '../controls/controls-runtime';
import { shortControlName } from '../controls/glyphs';
import { Button } from '../ui/Button';
import { ButtonGroup } from '../ui/ButtonGroup';
import { WarningIcon } from '../ui/icons';
import { SharedControl } from './SharedControl';
import type { BindingPart } from './binding-part';
import {
  Feedback,
  FixedValue,
  HowItWorks,
  OscAddress,
  Problem,
  RangeSettings,
  StepSize,
  StepWay,
  Takeover,
  useRangeCommit,
} from './BindingFields';
import { TestPress, TestRow, testsByPress } from './BindingTest';
import { cardActions, ReassignPanel, type Reassigning } from './ReassignPanel';

export function problemOf(
  project: Project,
  binding: Binding,
  controls: ControlsState,
): string | undefined {
  const found = bindingState(project, binding);
  if (found.state !== 'valid') return text(`binding.state.${found.state}`);
  if (binding.controller === OSC && controls.osc !== 'listening') {
    return text(
      `binding.state.osc.${controls.osc === 'busy' ? 'busy' : 'off'}`,
    );
  }
  const reachable =
    availability(controls, binding.controller).state === 'connected';
  return reachable ? undefined : text('binding.state.unavailable');
}

function DrivenTarget({
  binding: { target },
  store,
}: {
  binding: Binding;
  store: ProjectStore;
}) {
  if (target.kind === 'setting') {
    return (
      <TimelineDrives store={store} owner={target.owner} setting={target.key} />
    );
  }
  if (target.kind === 'visibility') {
    return (
      <TimelineDrives store={store} owner={target.layer} setting="visible" />
    );
  }
  if (target.kind === 'switch') {
    return (
      <TimelineDrives store={store} owner={target.owner} setting={target.key} />
    );
  }
  return null;
}

function BindingSettings({
  part,
  problem,
  reassigning,
  done,
}: {
  part: BindingPart;
  problem: string | undefined;
  reassigning: Reassigning;
  done: () => void;
}) {
  const range = useRangeCommit(part);
  return (
    <div className="binding-body">
      {problem && <Problem words={problem} role="status" />}
      <ReassignPanel {...part} reassigning={reassigning} done={done} />
      <DrivenTarget binding={part.binding} store={part.store} />
      <OscAddress {...part} />
      <HowItWorks {...part} />
      <RangeSettings {...part} {...range} />
      <Takeover {...part} />
      <StepSize {...part} />
      <StepWay {...part} />
      <FixedValue {...part} {...range} />
      <Feedback {...part} />
      {reassigning !== 'control' && <TestRow {...part} />}
    </div>
  );
}

function hasBehaviorChoice(binding: Binding): boolean {
  return (
    binding.mode !== null ||
    behaviorsFor(binding.input, targetKind(binding.target)).length > 1
  );
}

function CardLine({
  part: { project, binding, runtime },
  problem,
  open,
  onToggle,
  lineRef,
}: {
  part: BindingPart;
  problem: string | undefined;
  open: boolean;
  onToggle: () => void;
  lineRef: Ref<HTMLButtonElement> | undefined;
}) {
  const summary = bindingText(
    project,
    binding,
    standardOf(runtime, binding.controller),
  );
  return (
    <Button
      ref={lineRef}
      tone="quiet"
      className="binding-line"
      aria-expanded={open}
      aria-label={problem ? `${summary} · ${problem}` : summary}
      data-tip={controllerName(project, binding.controller)}
      onClick={onToggle}
    >
      <span className="binding-fold" aria-hidden="true">
        {open ? '▾' : '▸'}
      </span>
      <BindingGlyph binding={binding} runtime={runtime} />
      {hasBehaviorChoice(binding) && (
        <span className="binding-card-behavior">{behaviorWord(binding)}</span>
      )}
      {problem && (
        <span className="binding-sign" role="img" aria-label={problem}>
          <WarningIcon />
        </span>
      )}
    </Button>
  );
}

export function BindingCard({
  binding,
  scope,
  open,
  onToggle,
  lineRef,
}: {
  binding: Binding;
  scope: ControlsScope;
  open: boolean;
  onToggle: () => void;
  lineRef?: Ref<HTMLButtonElement>;
}) {
  const { store, runtime } = scope;
  const project = useStore(store, (state) => state.project);
  const controls = useStore(runtime.state);
  const [reassigning, setReassigning] = useState<Reassigning>();
  const part: BindingPart = {
    project,
    binding,
    spec: targetSpec(project, binding.target),
    store,
    runtime,
  };
  const problem = problemOf(project, binding, controls);
  const summary = `${shortControlName(binding.control)} → ${targetText(project, binding.target)}`;
  const done = () => {
    setReassigning(undefined);
  };
  return (
    <div
      className="binding-card"
      role="group"
      aria-label={text('binding.inspector', { summary })}
    >
      <div className="binding-head">
        <CardLine
          part={part}
          problem={problem}
          open={open}
          lineRef={lineRef}
          onToggle={() => {
            done();
            onToggle();
          }}
        />
        <SharedControl scope={scope} project={project} binding={binding} />
        {open && reassigning !== 'control' && testsByPress(part) && (
          <TestPress {...part} />
        )}
        {open && (
          <ButtonGroup
            className="binding-actions"
            label={text('binding.actions', { summary })}
            items={cardActions(part, reassigning, setReassigning)}
          />
        )}
      </div>
      {open && (
        <BindingSettings
          part={part}
          problem={problem}
          reassigning={reassigning}
          done={done}
        />
      )}
    </div>
  );
}
