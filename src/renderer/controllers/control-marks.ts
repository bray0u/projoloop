import type { KeyboardEvent } from 'react';
import { text } from '../../domain/strings';
import type { ViewControl } from './controller-view';
import { controlName } from '../controls/readings';
import { pressed } from '../ui/binds';

export interface Marks {
  boundText: (entry: ViewControl) => string;
  onPoint: (key: string | undefined) => void;
  onPick: (key: string) => void;
}

const isBound = (entry: ViewControl | undefined): entry is ViewControl =>
  entry !== undefined && entry.bindings.length > 0;

export function tipText(
  entry: ViewControl,
  boundText: Marks['boundText'],
): string {
  const control = controlName(entry.control);
  return isBound(entry)
    ? text('controllers.control.bound', { control, targets: boundText(entry) })
    : text('controllers.control.free', { control });
}

export function markClasses(
  entry: ViewControl | undefined,
  ...more: (string | false | undefined)[]
): string {
  return [...more, entry?.pressed && 'on', isBound(entry) && 'bound']
    .filter(Boolean)
    .join(' ');
}

export function markProps(entry: ViewControl | undefined, marks: Marks) {
  if (!isBound(entry)) return {};
  const { key } = entry;
  const point = () => {
    marks.onPoint(key);
  };
  const leave = () => {
    marks.onPoint(undefined);
  };
  const pick = () => {
    marks.onPick(key);
  };
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': tipText(entry, marks.boundText),
    onMouseEnter: point,
    onMouseLeave: leave,
    onFocus: point,
    onBlur: leave,
    onClick: pick,
    onKeyDown(event: KeyboardEvent) {
      if (!pressed(event, 'standard.press')) return;
      event.preventDefault();
      pick();
    },
  };
}
