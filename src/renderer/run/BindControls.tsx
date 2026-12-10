import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { sameTarget } from '../../domain/bindings';
import type { ActionTarget } from '../../domain/definitions/controls';
import { text } from '../../domain/strings';
import { BoundGlyph } from '../bindings/BindingGlyph';
import { TargetBindings } from '../bindings/Bindings';
import { Button } from '../ui/Button';
import type { GroupAction } from '../ui/ButtonGroup';
import { Dialog } from '../ui/Dialog';
import { BindIcon } from '../ui/icons';
import { actionLabel } from './run-labels';
import type { ShowServices } from './services';

export function useBindAction(
  services: ShowServices,
  target: ActionTarget,
  name: string,
): GroupAction {
  const onAir = useStore(services.run, (state) => state.onAir);
  const bound = useStore(services.store, (state) =>
    state.project.bindings.some((binding) =>
      sameTarget(binding.target, target),
    ),
  );
  return {
    id: 'bind',
    label: text(bound ? 'run.bind' : 'run.bind.add', { target: name }),
    icon: bound ? <BoundGlyph target={target} size="tile" /> : <BindIcon />,
    unavailable: onAir ? text('run.bind.onair') : undefined,
    onRun: () => {
      services.run.showBindings(target);
    },
  };
}

export function BindingsDialog({ services }: { services: ShowServices }) {
  const { run, store, controls } = services;
  const target = useStore(run, (state) => state.binding);
  const project = useStore(store, (state) => state.project);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (target) body.current?.querySelector('button')?.focus();
  }, [target]);
  if (!target) return null;
  const label = text('run.bind', { target: actionLabel(project, target) });
  const close = () => {
    run.showBindings(undefined);
  };
  return (
    <Dialog
      title={label}
      className="preflight-dialog"
      small
      onClose={close}
      keepOnEscape={() => controls?.state.getState().learn !== undefined}
    >
      <div ref={body}>
        <TargetBindings target={target} label={label} onNone={close} />
        <div className="dialog-actions">
          <Button onClick={close}>{text('run.bind.done')}</Button>
        </div>
      </div>
    </Dialog>
  );
}
