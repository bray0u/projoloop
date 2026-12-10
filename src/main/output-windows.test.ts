import { describe, expect, it } from 'vitest';
import {
  describeDisplays,
  outputWindowAnswer,
  type ScreenDisplay,
} from './output-windows';

const laptop: ScreenDisplay = {
  id: 101,
  label: 'Built-in display',
  scaleFactor: 1.5,
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
};
const projector: ScreenDisplay = {
  id: 202,
  label: 'EPSON PJ',
  scaleFactor: 1,
  bounds: { x: 1280, y: 0, width: 1920, height: 1080 },
};

describe('describeDisplays', () => {
  it('names each display by its own ID, in pixels, and marks the editor one', () => {
    expect(describeDisplays([laptop, projector], 101)).toEqual([
      {
        id: '101',
        label: 'Built-in display',
        width: 1920,
        height: 1200,
        editor: true,
      },
      {
        id: '202',
        label: 'EPSON PJ',
        width: 1920,
        height: 1080,
        editor: false,
      },
    ]);
  });
});

describe('outputWindowAnswer', () => {
  const displays = [laptop, projector];

  it('opens an output window borderless and fullscreen on the named display', () => {
    expect(
      outputWindowAnswer(
        { url: 'about:blank', frameName: 'projoloop-output:202' },
        displays,
      ),
    ).toEqual({
      action: 'allow',
      overrideBrowserWindowOptions: {
        x: 1280,
        y: 0,
        width: 1920,
        height: 1080,
        frame: false,
        fullscreen: true,
        backgroundColor: '#000000',
        autoHideMenuBar: true,
        title: 'Projoloop output',
      },
    });
  });

  it.each([
    [
      'a page',
      { url: 'https://example.com/', frameName: 'projoloop-output:202' },
    ],
    ['another window name', { url: 'about:blank', frameName: 'popup' }],
    [
      'a display that is not connected',
      { url: 'about:blank', frameName: 'projoloop-output:303' },
    ],
    ['no display', { url: 'about:blank', frameName: 'projoloop-output:' }],
  ])('denies %s', (_label, request) => {
    expect(outputWindowAnswer(request, displays)).toEqual({ action: 'deny' });
  });
});
