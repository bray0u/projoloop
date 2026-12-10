import { useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { playbackActions, sameTarget } from '../../../domain/bindings';
import type {
  BindingId,
  BindingTarget,
  PlaybackAction,
} from '../../../domain/definitions/controls';
import {
  layerOfSource,
  type Project,
  type Source,
} from '../../../domain/project';
import { text } from '../../../domain/strings';
import { BindingList, Scoped, type Bound } from '../../bindings/Bindings';
import { useControls, type ControlsScope } from '../../bindings/controls-scope';
import { useBindListening } from '../../bindings/LearnPanel';
import { MidiAccess } from '../../controllers/MidiAccess';
import { Button } from '../../ui/Button';
import {
  BindIcon,
  NextIcon,
  PlayPauseIcon,
  PreviousIcon,
  RestartIcon,
} from '../../ui/icons';
import { RowIcon } from '../../ui/RowIcon';

type PlaybackTarget = Extract<BindingTarget, { kind: 'playback' }>;

const SIGNS: Record<PlaybackAction, ReactNode> = {
  previous: <PreviousIcon />,
  toggle: <PlayPauseIcon />,
  next: <NextIcon />,
  restart: <RestartIcon />,
};

function targetsOf(source: Source): PlaybackTarget[] {
  return playbackActions(source).map((action) => ({
    kind: 'playback',
    source: source.id,
    action,
  }));
}

export function usePlaybackBind() {
  const [open, setOpen] = useState(false);
  return {
    open,
    toggle: () => {
      setOpen((was) => !was);
    },
  };
}

export function PlaybackBindButton(props: {
  source: Source;
  open: boolean;
  onToggle: () => void;
}) {
  const scope = useControls();
  return scope ? <BindButton scope={scope} {...props} /> : null;
}

function BindButton({
  scope,
  source,
  open,
  onToggle,
}: {
  scope: ControlsScope;
  source: Source;
  open: boolean;
  onToggle: () => void;
}) {
  const bound = useStore(scope.store, (state) =>
    state.project.bindings.some((binding) =>
      targetsOf(source).some((target) => sameTarget(binding.target, target)),
    ),
  );
  const name = text('learn.label', { setting: text('media.playback') });
  return (
    <RowIcon
      source="controller"
      set={bound}
      aria-label={name}
      data-tip={name}
      aria-expanded={open}
      onClick={onToggle}
    >
      <BindIcon />
    </RowIcon>
  );
}

function Listening({
  bound,
  onDone,
}: {
  bound: Bound;
  onDone: (id: BindingId | undefined) => void;
}) {
  const { problem, cancel } = useBindListening({
    scope: bound.scope,
    spec: bound.spec,
    onDone,
  });
  return (
    <>
      <div className="playback-bind-start">
        <Button onClick={cancel}>{text('learn.cancel')}</Button>
      </div>
      <div className="playback-bind-rest">
        <p role="status">{text('playback.bind.listening')}</p>
        {problem && <p role="alert">{problem}</p>}
      </div>
    </>
  );
}

function ActionLine({
  bound,
  action,
  listening,
  onListen,
}: {
  bound: Bound;
  action: PlaybackAction;
  listening: boolean;
  onListen: (on: boolean) => void;
}) {
  const [fresh, setFresh] = useState<BindingId>();
  const label = text(`binding.action.playback.${action}`);
  return (
    <li className={listening ? 'listening' : undefined}>
      <span
        className="playback-bind-sign"
        role="img"
        aria-label={label}
        data-tip={label}
      >
        {SIGNS[action]}
      </span>
      {listening ? (
        <Listening
          bound={bound}
          onDone={(id) => {
            onListen(false);
            if (id !== undefined) setFresh(id);
          }}
        />
      ) : (
        <>
          <div className="playback-bind-start">
            <Button
              aria-label={text('learn.label', { setting: label })}
              onClick={() => {
                onListen(true);
              }}
            >
              {text('learn.start')}
            </Button>
          </div>
          <div className="playback-bind-rest">
            <BindingList bound={bound} label={label} fresh={fresh} />
          </div>
        </>
      )}
    </li>
  );
}

export function PlaybackBindPanel({
  source,
  project,
}: {
  source: Source;
  project: Project;
}) {
  const scope = useControls();
  const [listening, setListening] = useState<PlaybackAction>();
  if (!scope) return null;
  const layerName = layerOfSource(project, source.id)?.name ?? '';
  return (
    <section
      className="playback-bind"
      aria-label={text('playback.bind.title', { layer: layerName })}
    >
      {listening && <MidiAccess runtime={scope.runtime} />}
      <ul className="rows-tight">
        {targetsOf(source).map((target) => (
          <Scoped key={target.action} target={target}>
            {(bound) => (
              <ActionLine
                bound={bound}
                action={target.action}
                listening={listening === target.action}
                onListen={(on) => {
                  setListening(on ? target.action : undefined);
                }}
              />
            )}
          </Scoped>
        ))}
      </ul>
    </section>
  );
}
