import type { MessageBoxOptions, OpenDialogOptions } from 'electron';
import type { CloseChoice } from '../domain/autosave';
import type { MediaFamily } from '../domain/bridge';
import { text } from '../domain/strings';
import { FONT_EXTENSIONS } from '../domain/definitions/text';

export function locationDialog(from: string): OpenDialogOptions {
  return {
    title: text('dialog.location.title'),
    buttonLabel: text('dialog.location.button'),
    defaultPath: from,
    properties: ['openDirectory', 'createDirectory'],
  };
}

export function openProjectDialog(from: string): OpenDialogOptions {
  return {
    title: text('dialog.open.title'),
    buttonLabel: text('dialog.open.button'),
    defaultPath: from,
    properties: ['openDirectory'],
  };
}

const opening = (from: string | undefined) =>
  from === undefined ? {} : { defaultPath: from };

export function lutDialog(from: string | undefined): OpenDialogOptions {
  return {
    title: text('dialog.lut.title'),
    buttonLabel: text('dialog.media.button'),
    filters: [{ name: text('dialog.lut.files'), extensions: ['cube'] }],
    properties: ['openFile'],
    ...opening(from),
  };
}

export function fontDialog(from: string | undefined): OpenDialogOptions {
  return {
    title: text('dialog.font.title'),
    buttonLabel: text('dialog.media.button'),
    filters: [
      { name: text('dialog.font.files'), extensions: [...FONT_EXTENSIONS] },
    ],
    properties: ['openFile'],
    ...opening(from),
  };
}

export function mediaDialog(
  family: MediaFamily,
  extensions: { image: string[]; video: string[] },
  from?: string,
): OpenDialogOptions {
  const all = [...extensions.image, ...extensions.video];
  const filters = {
    image: [
      { name: text('dialog.media.images'), extensions: extensions.image },
    ],
    video: [
      { name: text('dialog.media.videos'), extensions: extensions.video },
    ],
    files: [{ name: text('dialog.media.all'), extensions: all }],
    folder: [],
    sequence: [],
  }[family];
  return {
    title: text(`dialog.media.${family}`),
    buttonLabel: text('dialog.media.button'),
    filters,
    properties:
      family === 'folder' || family === 'sequence'
        ? ['openDirectory']
        : family === 'files'
          ? ['openFile', 'multiSelections']
          : ['openFile'],
    ...opening(from),
  };
}

const CLOSE_CHOICES: readonly CloseChoice[] = ['retry', 'discard', 'cancel'];

export function closeDialog(name: string, reason: string): MessageBoxOptions {
  return {
    type: 'warning',
    message: text('close.message', { name }),
    detail: text('close.detail', { reason }),
    buttons: [text('close.retry'), text('close.discard'), text('close.cancel')],
    defaultId: CLOSE_CHOICES.indexOf('retry'),
    cancelId: CLOSE_CHOICES.indexOf('cancel'),
    noLink: true,
  };
}

export function closeChoiceFor(response: number): CloseChoice {
  return CLOSE_CHOICES[response] ?? 'cancel';
}
