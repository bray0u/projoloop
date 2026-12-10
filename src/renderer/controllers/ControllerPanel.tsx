import { useState } from 'react';
import { useStore } from 'zustand';
import type { Controller } from '../../domain/definitions/controls';
import { deadZoneOf } from '../../domain/dead-zones';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { standardOf, targetText } from '../bindings/binding-words';
import type { ControlsScope } from '../bindings/controls-scope';
import type { Marks } from './control-marks';
import { ControllerConnection } from './ControllerConnection';
import { viewControls, type Entry, type ViewControl } from './controller-view';
import { needsConnection, type Line } from './controllers-model';
import { availability } from '../controls/controls-runtime';
import type { ControlsRuntime } from '../controls/controls-runtime';
import { DeadZones } from './DeadZones';
import { GamepadView } from './GamepadView';
import { MidiView } from './MidiView';
import { Button } from '../ui/Button';
import { Hint } from '../ui/Hint';

export interface ControllerPanelProps {
  line: Line;
  entry: Entry;
  scope: ControlsScope;
  project: Project;
  onAir: boolean;
  onPoint: Marks['onPoint'];
  onPick: Marks['onPick'];
  onRemoved: () => void;
}

function isStandardPad(runtime: ControlsRuntime, entry: Entry): boolean {
  const { device, controller } = entry;
  if (device) return device.kind === 'gamepad' && device.standard;
  return controller?.kind === 'gamepad' && standardOf(runtime, controller.id);
}

export function axesOf(controls: readonly ViewControl[]): number[] {
  return controls
    .flatMap((entry) =>
      entry.control.type === 'axis' ? [entry.control.index] : [],
    )
    .toSorted((a, b) => a - b);
}

export function ControllerPanel(props: ControllerPanelProps) {
  const { line, entry, scope, project, onPoint, onPick } = props;
  const { runtime } = scope;
  const rows = useStore(runtime.state, (state) => state.test?.rows);
  const standardPad = isStandardPad(runtime, entry);
  const controls = viewControls(
    project,
    entry.controller?.id,
    rows ?? [],
    standardPad,
  );
  const marks: Marks = {
    boundText: (shown) =>
      shown.bindings
        .map((binding) => targetText(project, binding.target))
        .join(', '),
    onPoint,
    onPick,
  };
  return (
    <div className="controller-panel">
      {standardPad ? (
        <GamepadView
          controls={controls}
          marks={marks}
          zone={(control) => deadZoneOf(entry.controller, control)}
        />
      ) : (
        <MidiView controls={controls} marks={marks} />
      )}
      <div className="controller-about">
        <p className="controller-title">
          <span className="controller-name">{line.name}</span>{' '}
          <span className={`state-line ${line.state.tone}`}>
            <span aria-hidden="true">{line.state.shape}</span>{' '}
            {line.state.label}
          </span>
        </p>
        <Hint>{text('controllers.legend')}</Hint>
        {entry.controller && (
          <ControllerBlocks
            {...props}
            controller={entry.controller}
            standardPad={standardPad}
            axes={axesOf(controls)}
          />
        )}
      </div>
    </div>
  );
}

type Block = 'zones' | 'connection';

function BlockButton({
  block,
  open,
  onToggle,
}: {
  block: Block;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Button aria-expanded={open} onClick={onToggle}>
      {text(`controllers.${block}.${open ? 'close' : 'open'}`)}
    </Button>
  );
}

function ControllerBlocks({
  controller,
  standardPad,
  axes,
  scope,
  onAir,
  onRemoved,
}: ControllerPanelProps & {
  controller: Controller;
  standardPad: boolean;
  axes: readonly number[];
}) {
  const { store, runtime } = scope;
  const [open, setOpen] = useState<Block | undefined>(() =>
    needsConnection(availability(runtime.state.getState(), controller.id))
      ? 'connection'
      : undefined,
  );
  const toggle = (block: Block) => () => {
    setOpen(open === block ? undefined : block);
  };
  return (
    <>
      <div className="controller-blocks">
        {controller.kind === 'gamepad' && (
          <BlockButton
            block="zones"
            open={open === 'zones'}
            onToggle={toggle('zones')}
          />
        )}
        <BlockButton
          block="connection"
          open={open === 'connection'}
          onToggle={toggle('connection')}
        />
      </div>
      {open === 'zones' && (
        <fieldset className="plain-fieldset" disabled={onAir}>
          <DeadZones
            store={store}
            controller={controller}
            standard={standardPad}
            axes={axes}
          />
        </fieldset>
      )}
      {open === 'connection' && (
        <ControllerConnection
          controller={controller}
          scope={scope}
          onAir={onAir}
          onRemoved={onRemoved}
        />
      )}
    </>
  );
}
