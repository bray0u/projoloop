import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { bindingsOn } from '../../domain/bindings';
import type { Binding } from '../../domain/definitions/controls';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { BindingGlyph } from './BindingGlyph';
import { summaryRest, targetText } from './binding-words';
import { useControls, type ControlsScope } from './controls-scope';
import { under } from './SharedControl';
import { ShowAndRemove } from './ShowAndRemove';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { BindIcon } from '../ui/icons';

function BindingLine({
  scope,
  project,
  binding,
}: {
  scope: ControlsScope;
  project: Project;
  binding: Binding;
}) {
  return (
    <span className="row-binding">
      <BindingGlyph binding={binding} runtime={scope.runtime} />{' '}
      {summaryRest(project, binding)} → {targetText(project, binding.target)}
    </span>
  );
}

function BindingsModal({
  scope,
  project,
  bound,
  title,
  onClose,
}: {
  scope: ControlsScope;
  project: Project;
  bound: readonly Binding[];
  title: string;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} className="row-bindings-dialog" onClose={onClose}>
      <ul className="row-bindings">
        {bound.map((binding) => (
          <li key={binding.id}>
            <BindingLine scope={scope} project={project} binding={binding} />
            <ShowAndRemove
              scope={scope}
              project={project}
              binding={binding}
              onShow={onClose}
            />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function PointedList({
  scope,
  project,
  bound,
  title,
  under: sign,
}: {
  scope: ControlsScope;
  project: Project;
  bound: readonly Binding[];
  title: string;
  under: HTMLElement | null;
}) {
  return (
    <ul
      className="shared-list row-bound-list"
      role="tooltip"
      aria-label={title}
      style={under(sign?.getBoundingClientRect(), window.innerWidth)}
    >
      {bound.map((binding) => (
        <li key={binding.id}>
          <BindingLine scope={scope} project={project} binding={binding} />
        </li>
      ))}
    </ul>
  );
}

function useCloseWhenEmptied(
  emptied: boolean,
  setOpen: (open: boolean) => void,
  onEmptied: (() => void) | undefined,
): void {
  useEffect(() => {
    if (!emptied) return;
    setOpen(false);
    onEmptied?.();
  }, [emptied, setOpen, onEmptied]);
}

function Sign({
  scope,
  owners,
  name,
  only,
  onOpen,
  onEmptied,
}: {
  scope: ControlsScope;
  owners: readonly string[];
  name: string;
  only: ((binding: Binding) => boolean) | undefined;
  onOpen: (() => void) | undefined;
  onEmptied: (() => void) | undefined;
}) {
  const project = useStore(scope.store, (state) => state.project);
  const [pointed, setPointed] = useState(false);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const bound = bindingsOn(project, owners).filter(only ?? (() => true));
  useCloseWhenEmptied(open && bound.length === 0, setOpen, onEmptied);
  if (bound.length === 0) return null;
  const title = text('row.bound', { name });
  return (
    <span
      className="row-bound"
      onMouseEnter={() => {
        setPointed(true);
      }}
      onMouseLeave={() => {
        setPointed(false);
      }}
      onFocus={() => {
        setPointed(true);
      }}
      onBlur={() => {
        setPointed(false);
      }}
    >
      <Button
        ref={button}
        tone="quiet"
        className="row-bound-sign"
        aria-label={title}
        data-tip={title}
        aria-haspopup={onOpen ? undefined : 'dialog'}
        onClick={() => {
          if (onOpen) onOpen();
          else setOpen(true);
        }}
      >
        <BindIcon />
      </Button>
      {pointed && !open && (
        <PointedList
          scope={scope}
          project={project}
          bound={bound}
          title={title}
          under={button.current}
        />
      )}
      {open && (
        <BindingsModal
          scope={scope}
          project={project}
          bound={bound}
          title={title}
          onClose={() => {
            setOpen(false);
            setPointed(false);
          }}
        />
      )}
    </span>
  );
}

export function RowBindings({
  owners,
  name,
  only,
  onOpen,
  onEmptied,
}: {
  owners: readonly string[];
  name: string;
  only?: (binding: Binding) => boolean;
  onOpen?: () => void;
  onEmptied?: () => void;
}) {
  const scope = useControls();
  if (!scope) return null;
  return (
    <Sign
      scope={scope}
      owners={owners}
      name={name}
      only={only}
      onOpen={onOpen}
      onEmptied={onEmptied}
    />
  );
}
