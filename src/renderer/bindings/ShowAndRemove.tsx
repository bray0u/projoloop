import { removeBinding } from '../../domain/binding-edits';
import type { Binding } from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { CloseIcon } from '../ui/icons';
import { controlText, targetText } from './binding-words';
import type { ControlsScope } from './controls-scope';

export function ShowAndRemove({
  scope,
  project,
  binding,
  canShow = true,
  disabled = false,
  onShow,
}: {
  scope: ControlsScope;
  project: Project;
  binding: Binding;
  canShow?: boolean;
  disabled?: boolean;
  onShow?: () => void;
}) {
  const control = controlText(project, scope.runtime, binding);
  const target = targetText(project, binding.target);
  return (
    <>
      {canShow ? (
        <Button
          disabled={disabled}
          aria-label={text('bindings.show.label', { control })}
          onClick={() => {
            onShow?.();
            scope.showBinding(binding.id);
          }}
        >
          {text('bindings.show')}
        </Button>
      ) : (
        <span />
      )}
      <Button
        tone="quiet"
        className="binding-remove"
        disabled={disabled}
        aria-label={text('bindings.remove.label', { control, target })}
        data-tip={text('binding.remove')}
        onClick={() => scope.store.commit(removeBinding(binding.id))}
      >
        <CloseIcon />
      </Button>
    </>
  );
}
