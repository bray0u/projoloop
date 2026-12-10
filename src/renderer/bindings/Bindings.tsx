import { Button } from '../ui/Button';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BindIcon } from '../ui/icons';
import { RowIcon } from '../ui/RowIcon';
import { SwitchRow, useRowPanel } from '../ui/SettingRow';
import { useStore } from 'zustand';
import { sameTarget, targetSpec, type TargetSpec } from '../../domain/bindings';
import type {
  Binding,
  BindingId,
  BindingTarget,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { BindingCard } from './BindingSettings';
import { useControls, type ControlsScope } from './controls-scope';
import { BoundGlyph } from './BindingGlyph';
import { LearnPanel } from './LearnPanel';
import { AddButton } from '../ui/AddButton';

export interface Bound {
  scope: ControlsScope;
  project: Project;
  spec: TargetSpec;
  bindings: Binding[];
}

export function Scoped({
  target,
  children,
}: {
  target: BindingTarget;
  children: (bound: Bound) => ReactNode;
}) {
  const scope = useControls();
  if (!scope) return null;
  return (
    <ScopedTarget scope={scope} target={target}>
      {children}
    </ScopedTarget>
  );
}

function ScopedTarget({
  scope,
  target,
  children,
}: {
  scope: ControlsScope;
  target: BindingTarget;
  children: (bound: Bound) => ReactNode;
}) {
  const project = useStore(scope.store, (state) => state.project);
  const spec = targetSpec(project, target);
  if (!spec) return null;
  const bindings = project.bindings.filter((binding) =>
    sameTarget(binding.target, target),
  );
  return children({ scope, project, spec, bindings });
}

export function BindingList({
  bound,
  label,
  fresh,
}: {
  bound: Bound;
  label: string;
  fresh: BindingId | undefined;
}) {
  const { shownBinding } = bound.scope;
  const [open, setOpen] = useState<BindingId | undefined>(shownBinding?.id);
  const lines = useRef(new Map<BindingId, HTMLButtonElement>());
  useEffect(() => {
    if (!shownBinding) return;
    setOpen(shownBinding.id);
    lines.current.get(shownBinding.id)?.focus();
  }, [shownBinding]);
  useEffect(() => {
    if (fresh) setOpen(fresh);
  }, [fresh]);
  if (bound.bindings.length === 0) return null;
  return (
    <ul
      className="binding-cards rows-loose"
      aria-label={text('binding.on', { setting: label })}
    >
      {bound.bindings.map((binding) => (
        <li key={binding.id}>
          <BindingCard
            binding={binding}
            scope={bound.scope}
            lineRef={(line) => {
              if (line) lines.current.set(binding.id, line);
              else lines.current.delete(binding.id);
            }}
            open={open === binding.id}
            onToggle={() => {
              setOpen(open === binding.id ? undefined : binding.id);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

interface LearnerProps {
  atOnce: boolean;
  button: { name: string; text?: string; add?: boolean };
  onNone?: (() => void) | undefined;
}

function Learner({
  spec,
  atOnce,
  button,
  onNone,
  onBound,
}: LearnerProps & {
  spec: TargetSpec;
  onBound: (id: BindingId) => void;
}) {
  const [learning, setLearning] = useState(atOnce);
  const Start = button.add ? AddButton : Button;
  if (!learning) {
    return (
      <Start
        aria-label={button.text === undefined ? undefined : button.name}
        onClick={() => {
          setLearning(true);
        }}
      >
        {button.text ?? button.name}
      </Start>
    );
  }
  return (
    <LearnPanel
      spec={spec}
      onDone={(id) => {
        setLearning(false);
        if (id === undefined) onNone?.();
        else onBound(id);
      }}
    />
  );
}

function BindingsAndLearner({
  bound,
  label,
  ...learner
}: LearnerProps & { bound: Bound; label: string }) {
  const [fresh, setFresh] = useState<BindingId>();
  return (
    <>
      <BindingList bound={bound} label={label} fresh={fresh} />
      <Learner spec={bound.spec} onBound={setFresh} {...learner} />
    </>
  );
}

export function TargetBindings({
  target,
  label,
  onNone,
}: {
  target: BindingTarget;
  label: string;
  onNone?: () => void;
}) {
  return (
    <Scoped target={target}>
      {(bound) => {
        const eager = onNone !== undefined && bound.bindings.length === 0;
        return (
          <div className="target-bindings">
            <BindingsAndLearner
              bound={bound}
              label={label}
              atOnce={eager}
              button={{
                name: text('learn.label', { setting: label }),
                text: text('learn.start'),
              }}
              onNone={eager ? onNone : undefined}
            />
          </div>
        );
      }}
    </Scoped>
  );
}

interface Panel {
  open: boolean;
  show: () => void;
  toggle: () => void;
}

function BindToggle({
  bound,
  target,
  label,
  panel,
}: {
  bound: Bound;
  target: BindingTarget;
  label: string;
  panel: Panel;
}) {
  const { shownBinding } = bound.scope;
  const asked = bound.bindings.some(
    (binding) => binding.id === shownBinding?.id,
  );
  const show = useRef(panel.show);
  show.current = panel.show;
  useEffect(() => {
    if (asked) show.current();
  }, [asked, shownBinding]);
  const name = text('learn.label', { setting: label });
  return (
    <RowIcon
      source="controller"
      set={bound.bindings.length > 0}
      aria-label={name}
      data-tip={name}
      aria-expanded={panel.open}
      onClick={panel.toggle}
    >
      {bound.bindings.length > 0 ? (
        <BoundGlyph target={target} />
      ) : (
        <BindIcon />
      )}
    </RowIcon>
  );
}

export function BindButton({
  target,
  label,
  panel,
}: {
  target: BindingTarget;
  label: string;
  panel: Panel;
}) {
  return (
    <Scoped target={target}>
      {(bound) => (
        <BindToggle bound={bound} target={target} label={label} panel={panel} />
      )}
    </Scoped>
  );
}

export function BindPanel({
  target,
  label,
  onClose,
}: {
  target: BindingTarget;
  label: string;
  onClose: () => void;
}) {
  return (
    <Scoped target={target}>
      {(bound) => (
        <div className="row-panel target-bindings">
          <BindingsAndLearner
            bound={bound}
            label={label}
            atOnce={bound.bindings.length === 0}
            button={{ name: text('learn.another'), add: true }}
            onNone={bound.bindings.length === 0 ? onClose : undefined}
          />
        </div>
      )}
    </Scoped>
  );
}

export function BoundSwitch({
  label,
  checked,
  onChange,
  target,
  actions,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  target: BindingTarget;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const panel = useRowPanel(`bind:${JSON.stringify(target)}`);
  return (
    <SwitchRow
      label={label}
      checked={checked}
      onChange={onChange}
      actions={
        <>
          <BindButton target={target} label={label} panel={panel} />
          {actions}
        </>
      }
    >
      {children}
      {panel.open && (
        <BindPanel target={target} label={label} onClose={panel.close} />
      )}
    </SwitchRow>
  );
}
