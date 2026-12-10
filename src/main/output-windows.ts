import { OUTPUT_FRAME_PREFIX, type Display } from '../domain/bridge';

export interface ScreenDisplay {
  id: number;
  label: string;
  scaleFactor: number;
  bounds: { x: number; y: number; width: number; height: number };
}

export function describeDisplays(
  displays: readonly ScreenDisplay[],
  editorDisplayId: number | undefined,
): Display[] {
  return displays.map((display) => ({
    id: String(display.id),
    label: display.label,
    width: Math.round(display.bounds.width * display.scaleFactor),
    height: Math.round(display.bounds.height * display.scaleFactor),
    editor: display.id === editorDisplayId,
  }));
}

export interface OutputWindowOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  frame: false;
  fullscreen: true;
  backgroundColor: string;
  autoHideMenuBar: true;
  title: string;
}

export type WindowOpenAnswer =
  | { action: 'deny' }
  | { action: 'allow'; overrideBrowserWindowOptions: OutputWindowOptions };

export function outputWindowAnswer(
  request: { url: string; frameName: string },
  displays: readonly ScreenDisplay[],
): WindowOpenAnswer {
  if (request.url !== 'about:blank') return { action: 'deny' };
  if (!request.frameName.startsWith(OUTPUT_FRAME_PREFIX)) {
    return { action: 'deny' };
  }
  const id = request.frameName.slice(OUTPUT_FRAME_PREFIX.length);
  const display = displays.find((candidate) => String(candidate.id) === id);
  if (!display) return { action: 'deny' };
  const { x, y, width, height } = display.bounds;
  return {
    action: 'allow',
    overrideBrowserWindowOptions: {
      x,
      y,
      width,
      height,
      frame: false,
      fullscreen: true,
      backgroundColor: '#000000',
      autoHideMenuBar: true,
      title: 'Projoloop output',
    },
  };
}
