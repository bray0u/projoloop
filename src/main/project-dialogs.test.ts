import { describe, expect, it } from 'vitest';
import {
  closeChoiceFor,
  closeDialog,
  lutDialog,
  mediaDialog,
  locationDialog,
  openProjectDialog,
} from './project-dialogs';

describe('the project dialogs', () => {
  it('Choose… asks for a folder, starting in the typed Location', () => {
    expect(locationDialog('D:\\Shows')).toEqual({
      title: 'Location',
      buttonLabel: 'Choose',
      defaultPath: 'D:\\Shows',
      properties: ['openDirectory', 'createDirectory'],
    });
  });

  it('Open… asks for a folder, starting in the given folder', () => {
    expect(openProjectDialog('D:\\Shows')).toMatchObject({
      title: 'Open project',
      defaultPath: 'D:\\Shows',
      properties: ['openDirectory'],
    });
  });

  it('the close dialog names the project, the reason, and what is lost', () => {
    const options = closeDialog('My Show', 'The disk is full.');
    expect(options.message).toBe('My Show has changes that are not saved.');
    expect(options.detail).toBe(
      'The disk is full. If you close without saving, the changes made since the last successful save are lost.',
    );
    expect(options.buttons).toEqual([
      'Retry save',
      'Close without saving',
      'Cancel',
    ]);
  });

  it('the close dialog starts on Retry save and Escape cancels', () => {
    const options = closeDialog('My Show', 'Denied.');
    expect(closeChoiceFor(options.defaultId ?? -1)).toBe('retry');
    expect(closeChoiceFor(options.cancelId ?? -1)).toBe('cancel');
    expect(options.noLink).toBe(true);
  });

  it('maps each button to its choice, and anything else to Cancel', () => {
    expect([0, 1, 2, 3, -1].map(closeChoiceFor)).toEqual([
      'retry',
      'discard',
      'cancel',
      'cancel',
      'cancel',
    ]);
  });
});

describe('the media dialog', () => {
  const extensions = { image: ['png', 'gif'], video: ['mp4'] };

  it('asks for one file of a family, with its extensions', () => {
    expect(mediaDialog('image', extensions)).toMatchObject({
      title: 'Choose an image',
      buttonLabel: 'Choose',
      filters: [{ name: 'Images', extensions: ['png', 'gif'] }],
    });
    expect(mediaDialog('video', extensions).filters).toEqual([
      { name: 'Videos', extensions: ['mp4'] },
    ]);
  });

  it('opens where it is told to, and where the system chooses with nothing told', () => {
    expect(mediaDialog('image', extensions)).not.toHaveProperty('defaultPath');
    expect(mediaDialog('image', extensions, 'D:/Clips').defaultPath).toBe(
      'D:/Clips',
    );
    expect(lutDialog(undefined)).not.toHaveProperty('defaultPath');
    expect(lutDialog('D:/Looks')).toMatchObject({
      defaultPath: 'D:/Looks',
      filters: [{ extensions: ['cube'] }],
      properties: ['openFile'],
    });
  });

  it('takes several files of both families, or a folder', () => {
    expect(mediaDialog('files', extensions)).toMatchObject({
      title: 'Choose media files',
      filters: [
        { name: 'Images and videos', extensions: ['png', 'gif', 'mp4'] },
      ],
      properties: ['openFile', 'multiSelections'],
    });
    expect(mediaDialog('image', extensions).properties).toEqual(['openFile']);
    expect(mediaDialog('folder', extensions)).toMatchObject({
      title: 'Choose a media folder',
      filters: [],
      properties: ['openDirectory'],
    });
  });
});
