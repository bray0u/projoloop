import type { Binding } from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { selectionOf } from '../bindings/binding-links';
import { BindingGlyph } from '../bindings/BindingGlyph';
import {
  controllerName,
  targetText,
  valueText,
} from '../bindings/binding-words';
import type { ControlsScope } from '../bindings/controls-scope';
import { controlKey } from './controller-view';
import {
  behaviorText,
  bindingProblem,
  listedBindings,
  specOf,
  type Line,
} from './controllers-model';
import { SharedControl } from '../bindings/SharedControl';
import { ShowAndRemove } from '../bindings/ShowAndRemove';
import { Section } from '../ui/Dialog';
import { Hint } from '../ui/Hint';

export interface ControllerBindingsProps {
  scope: ControlsScope;
  project: Project;
  line: Line;
  onAir: boolean;
  pointed: string | undefined;
  lit: ReadonlySet<string>;
}

export function ControllerBindings(props: ControllerBindingsProps) {
  const { project, line } = props;
  const bindings = listedBindings(project, line);
  const all = line.kind === 'all';
  return (
    <Section
      title={
        all
          ? text('controllers.all')
          : text('controllers.bindings.of', { name: line.name })
      }
      className="binding-list"
      action={<span className="hint">{text('controllers.bindings.hint')}</span>}
    >
      {bindings.length === 0 ? (
        <Hint className="binding-none">
          {text('controllers.bindings.none')}
        </Hint>
      ) : (
        <ul className="binding-rows">
          {bindings.map((binding) => (
            <BindingRow
              key={binding.id}
              {...props}
              binding={binding}
              withController={all}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

export function rowClasses(pointed: boolean, lit: boolean): string {
  return ['binding-row', pointed && 'pointed', lit && 'on']
    .filter(Boolean)
    .join(' ');
}

function BindingRow({
  scope,
  project,
  binding,
  withController,
  onAir,
  pointed,
  lit,
}: ControllerBindingsProps & { binding: Binding; withController: boolean }) {
  const { runtime } = scope;
  const key = controlKey(binding.control);
  const target = targetText(project, binding.target);
  const problem = bindingProblem(project, binding);
  return (
    <li
      className={rowClasses(key === pointed, lit.has(key))}
      data-control={key}
    >
      <span className="binding-control">
        <BindingGlyph binding={binding} runtime={runtime} size="tile" />
        <SharedControl
          scope={scope}
          project={project}
          binding={binding}
          locked={onAir}
        />
      </span>
      <span className="binding-target">
        {withController && (
          <span className="binding-controller">
            {controllerName(project, binding.controller)}
          </span>
        )}
        {target}
        {problem !== undefined && (
          <span className="binding-problem">{problem}</span>
        )}
      </span>
      <span className="binding-behavior">
        {behaviorText(binding, specOf(project, binding), valueText)}
      </span>
      <ShowAndRemove
        scope={scope}
        project={project}
        binding={binding}
        canShow={selectionOf(project, binding.target) !== undefined}
        disabled={onAir}
      />
    </li>
  );
}
