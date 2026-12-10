import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Binding } from '../../domain/definitions/controls';
import { losses, type Doomed, type Losses } from '../../domain/delete-losses';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { countedText, text } from '../../domain/strings';
import {
  controllerName,
  standardOf,
  targetText,
} from '../bindings/binding-words';
import { useControls } from '../bindings/controls-scope';
import type { ControlsRuntime } from '../controls/controls-runtime';
import { controlName } from '../controls/readings';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Hint } from '../ui/Hint';

export const NAMED = 5;

export interface DeleteQuestion {
  doomed: Doomed;
  title: string;
  confirm: string;
  run: () => void;
}

export interface Deletion {
  onRun: () => void;
  asksFirst: boolean;
}

function counted(
  id:
    | 'audio.used.reactions'
    | 'delete.lanes'
    | 'delete.seconds'
    | 'delete.layerMasks',
  count: number,
) {
  return countedText(id, count);
}

export function drivenLine({
  reactions,
  lanes,
  seconds = 0,
  layerMasks = 0,
  shaders = [],
}: Pick<Losses, 'reactions' | 'lanes'> &
  Partial<Pick<Losses, 'seconds' | 'layerMasks' | 'shaders'>>):
  string | undefined {
  const parts = [
    reactions > 0 && counted('audio.used.reactions', reactions),
    lanes > 0 && counted('delete.lanes', lanes),
    seconds > 0 && counted('delete.seconds', seconds),
    layerMasks > 0 && counted('delete.layerMasks', layerMasks),
    shaders.length > 0 && text('delete.shaders', { names: shaders.join(', ') }),
  ].filter((part) => part !== false);
  const last = parts.pop();
  if (last === undefined) return undefined;
  return text('delete.also', {
    what:
      parts.length === 0
        ? last
        : text('audio.used.and', { first: parts.join(', '), second: last }),
  });
}

export function clipsLine({ clips, arrangements }: Losses['clips']): string {
  return text('delete.clips', {
    clips: countedText('delete.clips.count', clips),
    arrangements: countedText('delete.clips.in', arrangements),
  });
}

export function needsQuestion(doomed: Doomed, lost: Losses): boolean {
  if (doomed.kind === 'audio-input') return lost.reactions > 0;
  if (doomed.kind === 'variables' && lost.reactions + lost.lanes > 0)
    return true;
  return (
    lost.bindings.length > 0 ||
    lost.seconds > 0 ||
    lost.layerMasks > 0 ||
    lost.shaders.length > 0 ||
    lost.clips.clips > 0
  );
}

function bindingLine(
  project: Project,
  binding: Binding,
  runtime: ControlsRuntime | undefined,
): string {
  return text('delete.binding', {
    control: text('bindings.row', {
      control: controlName(
        binding.control,
        runtime ? standardOf(runtime, binding.controller) : true,
      ),
      controller: controllerName(project, binding.controller),
    }),
    target: targetText(project, binding.target),
  });
}

function LostBindings({
  project,
  doomed,
  bindings,
}: {
  project: Project;
  doomed: Doomed;
  bindings: readonly Binding[];
}) {
  const runtime = useControls()?.runtime;
  const count = String(bindings.length);
  const one = bindings.length === 1;
  if (doomed.kind === 'controller') {
    return (
      <p>
        {one
          ? text('delete.controller.one')
          : text('delete.controller', { count })}
      </p>
    );
  }
  const more = bindings.length - NAMED;
  return (
    <>
      <p>
        {one ? text('delete.bindings.one') : text('delete.bindings', { count })}
      </p>
      <ul className="delete-losses">
        {bindings.slice(0, NAMED).map((binding) => (
          <li key={binding.id}>{bindingLine(project, binding, runtime)}</li>
        ))}
        {more > 0 && <li>{text('delete.more', { count: String(more) })}</li>}
      </ul>
    </>
  );
}

export function goneLine({
  names,
  mouse,
}: Extract<Doomed, { kind: 'variables' }>): string {
  return text('shader.apply.gone', {
    names: [...names, ...(mouse ? [text('shader.mouse')] : [])].join(', '),
  });
}

function Question({
  question,
  project,
  onClose,
}: {
  question: DeleteQuestion;
  project: Project;
  onClose: () => void;
}) {
  const lost = losses(project, question.doomed);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);
  const driven = drivenLine(lost);
  return (
    <Dialog title={question.title} className="delete-dialog" onClose={onClose}>
      <div className="modal-body delete-body">
        {question.doomed.kind === 'variables' && (
          <p>{goneLine(question.doomed)}</p>
        )}
        {lost.bindings.length > 0 && (
          <LostBindings
            project={project}
            doomed={question.doomed}
            bindings={lost.bindings}
          />
        )}
        {driven !== undefined && <p>{driven}</p>}
        {lost.clips.clips > 0 && <p>{clipsLine(lost.clips)}</p>}
        <Hint>{text('delete.undo')}</Hint>
        <div className="dialog-actions">
          <Button ref={cancel} onClick={onClose}>
            {text('delete.cancel')}
          </Button>
          <Button
            tone="danger"
            onClick={() => {
              onClose();
              question.run();
            }}
          >
            {question.confirm}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function useDeleteConfirmation(store: ProjectStore): {
  ask: (question: DeleteQuestion) => void;
  deletion: (question: DeleteQuestion) => Deletion;
  dialog: ReactNode;
} {
  const [asking, setAsking] = useState<DeleteQuestion>();
  const asks = ({ doomed }: DeleteQuestion) =>
    needsQuestion(doomed, losses(store.getState().project, doomed));
  const ask = (question: DeleteQuestion) => {
    if (asks(question)) {
      setAsking(question);
    } else {
      question.run();
    }
  };
  return {
    ask,
    deletion: (question) => ({
      onRun: () => {
        ask(question);
      },
      asksFirst: asks(question),
    }),
    dialog: asking && (
      <Question
        question={asking}
        project={store.getState().project}
        onClose={() => {
          setAsking(undefined);
        }}
      />
    ),
  };
}
