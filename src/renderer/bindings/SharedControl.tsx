import { useRef, useState, type CSSProperties } from 'react';
import { removeBinding } from '../../domain/binding-edits';
import { sameControlAs } from '../../domain/bindings';
import type { Binding } from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { reachable } from './binding-links';
import { targetText } from './binding-words';
import type { ControlsScope } from './controls-scope';
import { Button } from '../ui/Button';
import { pressed } from '../ui/binds';
import { CloseIcon, LinkIcon } from '../ui/icons';

export const LIST_WIDTH = 280;
const EDGE = 8;

export function under(
  box: Pick<DOMRect, 'bottom' | 'left'> | undefined,
  windowWidth: number,
): CSSProperties {
  const room = windowWidth - LIST_WIDTH - EDGE;
  return {
    position: 'fixed',
    top: box?.bottom,
    left: Math.max(EDGE, Math.min(box?.left ?? EDGE, room)),
  };
}

function OtherPlace({
  scope,
  project,
  other,
  locked,
  onGo,
}: {
  scope: ControlsScope;
  project: Project;
  other: Binding;
  locked: boolean;
  onGo: () => void;
}) {
  const target = targetText(project, other.target);
  return (
    <li>
      <Button
        tone="link"
        disabled={locked || !reachable(project, other.target)}
        onClick={() => {
          onGo();
          scope.showBinding(other.id);
        }}
      >
        {target}
      </Button>
      <Button
        tone="quiet"
        className="binding-remove"
        disabled={locked}
        aria-label={text('shared.remove', { target })}
        data-tip={text('binding.remove')}
        onClick={() => scope.store.commit(removeBinding(other.id))}
      >
        <CloseIcon />
      </Button>
    </li>
  );
}

export function SharedControl({
  scope,
  project,
  binding,
  locked = false,
}: {
  scope: ControlsScope;
  project: Project;
  binding: Binding;
  locked?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const others = sameControlAs(project, binding);
  if (others.length === 0) return null;
  const label =
    others.length === 1
      ? text('shared.label.one')
      : text('shared.label', { count: String(others.length) });
  return (
    <span
      className="shared-control"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || !pressed(event, 'standard.cancel')) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <Button
        ref={button}
        tone="quiet"
        className="shared-mark"
        aria-label={label}
        data-tip={label}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <LinkIcon />
        <span aria-hidden="true">{others.length}</span>
      </Button>
      {open && (
        <ul
          className="shared-list"
          aria-label={label}
          style={under(
            button.current?.getBoundingClientRect(),
            window.innerWidth,
          )}
        >
          {others.map((other) => (
            <OtherPlace
              key={other.id}
              scope={scope}
              project={project}
              other={other}
              locked={locked}
              onGo={() => {
                setOpen(false);
              }}
            />
          ))}
        </ul>
      )}
    </span>
  );
}
