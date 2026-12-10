import {
  type AppKeyId,
  chordKeys,
  held,
  isHoldKey,
  matchIn,
  matches,
  type Press,
} from '../../domain/app-keys';
import { inListBox } from './list-box';

export const ctrlHeld = (event: { ctrlKey: boolean; metaKey: boolean }) =>
  event.ctrlKey || event.metaKey;

interface Mods {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const pressOf = (event: Mods & { key: string }): Press => ({
  key: event.key,
  ctrl: ctrlHeld(event),
  alt: event.altKey,
  shift: event.shiftKey,
});

export const pressed = (event: Mods & { key: string }, id: AppKeyId) =>
  matches(pressOf(event), id);

export const pressedIn = <Id extends AppKeyId>(
  event: Mods & { key: string },
  ids: readonly Id[],
) => matchIn(pressOf(event), ids);

export const keysOf = <Id extends string>(
  table: Partial<Record<Id, unknown>>,
) => Object.keys(table) as Id[];

export const withCtrl = (event: Mods) => ctrlHeld(event);

export const sameKeyAs = (event: { key: string }, ids: readonly AppKeyId[]) =>
  ids.some((id) => chordKeys(id).includes(event.key));

export const holdsSpace = (event: { key: string }) =>
  isHoldKey(event.key, 'space');

export const heldFor = (event: Mods, id: AppKeyId, space = false) =>
  held(
    { ctrl: ctrlHeld(event), alt: event.altKey, shift: event.shiftKey, space },
    id,
  );

export const lockedShift = ([dx, dy]: readonly [number, number]): [
  number,
  number,
] => (Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy]);

export function matching(
  element: HTMLElement,
  selector: string,
  otherwise: boolean,
): boolean {
  try {
    return element.matches(selector);
  } catch {
    return otherwise;
  }
}

export const byKeyboard = (element: HTMLElement) =>
  element.matches(':focus-visible');

const NOT_TYPED = [
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
];

export function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (inListBox(target)) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return !NOT_TYPED.includes(target.type);
}

export const inField = (target: EventTarget | null) =>
  typingIn(target) || target instanceof HTMLInputElement;
