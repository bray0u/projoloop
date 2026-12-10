import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { Project } from '../../domain/project';
import { countedText, text } from '../../domain/strings';
import type { OscStore } from '../app/osc-store';
import type { ControlsScope } from '../bindings/controls-scope';
import { ControllerBindings } from '../controllers/ControllerBindings';
import { ControllerPanel } from '../controllers/ControllerPanel';
import {
  ALL,
  deviceOf,
  firstLine,
  lines,
  litKeys,
  noteOf,
  type Line,
} from '../controllers/controllers-model';
import type {
  ControlsRuntime,
  ControlsState,
} from '../controls/controls-runtime';
import { MidiAccess } from '../controllers/MidiAccess';
import { OscLast } from '../controllers/OscPanel';
import { Button } from '../ui/Button';
import { Hint } from '../ui/Hint';

function useListenOnly(runtime: ControlsRuntime, onAir: boolean): void {
  useEffect(() => {
    runtime.cancelLearn();
  }, [runtime]);
  useEffect(() => {
    runtime.listenOnly(!onAir);
    return () => {
      runtime.listenOnly(false);
    };
  }, [runtime, onAir]);
}

function useLines(scope: ControlsScope, chosen: string | undefined) {
  const project = useStore(scope.store, (state) => state.project);
  const controls = useStore(scope.runtime.state);
  const listed = lines(controls, project);
  const key = chosen ?? firstLine(listed);
  const line = listed.find((entry) => entry.key === key) ?? listed[0];
  return { project, controls, listed, line };
}

export interface ControllerLinesProps {
  scope: ControlsScope;
  chosen: string | undefined;
  onChoose: (key: string) => void;
}

export function ControllerLines({
  scope,
  chosen,
  onChoose,
}: ControllerLinesProps) {
  const { listed, line: shown } = useLines(scope, chosen);
  return (
    <ul
      className="controller-lines rows-tight"
      aria-label={text('controllers.list')}
    >
      {listed.map((line) => (
        <li key={line.key}>
          <Button
            tone="quiet"
            className="device-row"
            aria-pressed={line.key === shown.key}
            onClick={() => {
              onChoose(line.key);
            }}
          >
            <span className="device-name" data-tip={line.name}>
              {line.name}
            </span>
            <span className="device-count" data-tip={countText(line.count)}>
              {line.count}
            </span>
            <span
              className={`state-line ${line.state.tone}`}
              role="img"
              aria-label={line.state.label}
              data-tip={line.state.label}
            >
              {line.state.shape}
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

export interface ControllersSectionProps extends ControllerLinesProps {
  osc: OscStore;
  onAir: boolean;
}

export function ControllersSection({
  scope,
  chosen,
  onChoose,
  osc,
  onAir,
}: ControllersSectionProps) {
  const { project, controls, line } = useLines(scope, chosen);
  useListenOnly(scope.runtime, onAir);
  useEffect(() => {
    if (chosen === undefined) onChoose(line.key);
  }, [chosen, line.key, onChoose]);
  return (
    <div className="settings-section controllers-section">
      <div className="settings-head">
        <h4>{text('settings.section.controllers')}</h4>
        <p>
          {text(onAir ? 'controllers.subtitle.onair' : 'controllers.subtitle')}
        </p>
      </div>
      <Shown
        key={line.key}
        line={line}
        scope={scope}
        project={project}
        state={controls}
        osc={osc}
        onAir={onAir}
        onRemoved={() => {
          onChoose(ALL);
        }}
      />
      <div className="controllers-foot">
        <Hint>
          {text(
            controls.gamepadAccess
              ? 'controllers.appear'
              : 'controllers.gamepad.none',
          )}
        </Hint>
        <MidiAccess runtime={scope.runtime} />
      </div>
    </div>
  );
}

function countText(count: number): string {
  return countedText('controllers.count', count);
}

function useShownDevice(runtime: ControlsRuntime, line: Line): void {
  const latest = useRef(deviceOf(line));
  latest.current = deviceOf(line);
  const connected = latest.current !== undefined;
  useEffect(() => {
    if (latest.current) runtime.startTest(latest.current);
    return () => {
      runtime.stopTest();
    };
  }, [runtime, line.key, connected]);
}

function goToRow(key: string): void {
  const row = [...document.querySelectorAll<HTMLElement>('.binding-row')].find(
    (entry) => entry.dataset.control === key,
  );
  row?.scrollIntoView({ block: 'nearest' });
  row
    ?.querySelector<HTMLElement>('button:not(:disabled):not(.shared-mark)')
    ?.focus();
}

function Shown({
  line,
  scope,
  project,
  state,
  osc,
  onAir,
  onRemoved,
}: {
  line: Line;
  scope: ControlsScope;
  project: Project;
  state: ControlsState;
  osc: OscStore;
  onAir: boolean;
  onRemoved: () => void;
}) {
  useShownDevice(scope.runtime, line);
  const [pointed, setPointed] = useState<string>();
  const note = noteOf(state, line);
  return (
    <div className="controllers-shown">
      {line.entry && (
        <ControllerPanel
          line={line}
          entry={line.entry}
          scope={scope}
          project={project}
          onAir={onAir}
          onPoint={setPointed}
          onPick={goToRow}
          onRemoved={onRemoved}
        />
      )}
      {line.kind === 'osc' && (
        <OscLast osc={osc} last={state.test?.rows.at(-1)} />
      )}
      {note && <p className={`controllers-note ${note.tone}`}>{note.text}</p>}
      <ControllerBindings
        scope={scope}
        project={project}
        line={line}
        onAir={onAir}
        pointed={pointed}
        lit={litKeys(state.test?.rows ?? [], line.entry?.controller)}
      />
    </div>
  );
}
