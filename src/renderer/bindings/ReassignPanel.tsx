import { reassignTarget, removeBinding } from '../../domain/binding-edits';
import {
  allTargets,
  sameTarget,
  targetKey,
  type TargetSpec,
} from '../../domain/bindings';
import {
  behaviorsFor,
  targetKind,
  type Binding,
} from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { targetText } from './binding-words';
import { LearnPanel } from './LearnPanel';
import type { GroupAction } from '../ui/ButtonGroup';
import {
  DeleteIcon,
  ReassignControlIcon,
  ReassignTargetIcon,
} from '../ui/icons';
import { ListField } from '../ui/SelectField';
import type { BindingPart } from './binding-part';

export function compatibleTargets(
  project: Project,
  binding: Pick<Binding, 'input'>,
): TargetSpec[] {
  return allTargets(project).filter(
    (spec) => behaviorsFor(binding.input, targetKind(spec.target)).length > 0,
  );
}

export function TargetChoice({
  project,
  targets,
  value,
  onChange,
  label,
}: {
  project: Project;
  targets: TargetSpec[];
  value: string;
  onChange: (spec: TargetSpec | undefined) => void;
  label: string;
}) {
  return (
    <ListField
      label={label}
      value={value}
      first={{ name: text('binding.target.choose') }}
      choices={targets.map((spec) => ({
        value: targetKey(spec.target),
        name: targetText(project, spec.target),
      }))}
      onChange={(chosen) => {
        onChange(targets.find((spec) => targetKey(spec.target) === chosen));
      }}
    />
  );
}

export type Reassigning = 'control' | 'target' | undefined;

export function ReassignPanel({
  project,
  binding,
  spec,
  store,
  reassigning,
  done,
}: BindingPart & { reassigning: Reassigning; done: () => void }) {
  if (reassigning === 'control' && spec) {
    return <LearnPanel spec={spec} replacing={binding} onDone={done} />;
  }
  if (reassigning !== 'target') return null;
  return (
    <TargetChoice
      project={project}
      targets={compatibleTargets(project, binding)}
      value=""
      label={text('binding.reassign.target.new')}
      onChange={(chosen) => {
        if (chosen && !sameTarget(chosen.target, binding.target)) {
          store.commit(reassignTarget(binding.id, chosen));
        }
        done();
      }}
    />
  );
}

export function cardActions(
  { binding, spec, store }: BindingPart,
  reassigning: Reassigning,
  setReassigning: (which: Reassigning) => void,
): GroupAction[] {
  const toggle = (which: 'control' | 'target') => () => {
    setReassigning(reassigning === which ? undefined : which);
  };
  return [
    {
      label: text('binding.reassign.control'),
      icon: <ReassignControlIcon />,
      pressed: reassigning === 'control',
      unavailable: spec ? undefined : text('binding.state.missing-target'),
      onRun: toggle('control'),
    },
    {
      label: text('binding.reassign.target'),
      icon: <ReassignTargetIcon />,
      pressed: reassigning === 'target',
      onRun: toggle('target'),
    },
    {
      label: text('binding.delete'),
      icon: <DeleteIcon />,
      danger: true,
      onRun: () => store.commit(removeBinding(binding.id)),
    },
  ];
}
