import type { ElectronApplication } from '@playwright/test';

export type Light = { mean: number; dark: number; chroma: number };
export type Pair = { at: number; output: Light; stage: Light };
export type Box = { x: number; y: number; width: number; height: number };

const SAME_WITHIN = 10;
const OUTPUT_BLACK_UP_TO = 2;
const STAGE_BACKDROP_UNDER = 40;
const DIP_OVER = 3;
const DARK_UNDER = 12;
const CAPTURE_WIDTH = 64;

const matches = (output: Light, stage: Light | undefined): boolean => {
  if (!stage) return false;
  if (output.mean <= OUTPUT_BLACK_UP_TO)
    return stage.mean < STAGE_BACKDROP_UNDER;
  return Math.abs(output.mean - stage.mean) <= SAME_WITHIN;
};

export function outOfStep(pairs: readonly Pair[]): number[] {
  return pairs.flatMap((pair, at) =>
    [pairs[at - 1], pair, pairs[at + 1]].some((near) =>
      matches(pair.output, near?.stage),
    )
      ? []
      : [at],
  );
}

export function dips(readings: readonly number[]): number[] {
  let highest = -Infinity;
  return readings.flatMap((reading, at) => {
    const dipped = reading < highest - DIP_OVER;
    highest = Math.max(highest, reading);
    return dipped ? [at] : [];
  });
}

export function lightOf(pixels: Uint8Array): Light {
  let sum = 0;
  let dark = 0;
  let chroma = 0;
  const count = pixels.length / 4;
  const bytes = new DataView(
    pixels.buffer,
    pixels.byteOffset,
    pixels.byteLength,
  );
  for (let at = 0; at < pixels.length; at += 4) {
    const one = bytes.getUint8(at);
    const two = bytes.getUint8(at + 1);
    const three = bytes.getUint8(at + 2);
    const level = (one + two + three) / 3;
    sum += level;
    if (level < DARK_UNDER) dark += 1;
    chroma +=
      (Math.abs(one - two) + Math.abs(two - three) + Math.abs(three - one)) / 3;
  }
  return {
    mean: Math.round(sum / count),
    dark: Math.round((dark / count) * 100),
    chroma: Math.round(chroma / count),
  };
}

export async function readTogether(
  app: ElectronApplication,
  stage: Box,
  forMs: number,
): Promise<Pair[]> {
  const captures = await app.evaluate(
    async ({ BrowserWindow }, { stage, forMs, width }) => {
      const windows = BrowserWindow.getAllWindows();
      const output = windows.find(
        (window) => window.webContents.getURL() === 'about:blank',
      );
      const editor = windows.find(
        (window) => window.webContents.getURL() !== 'about:blank',
      );
      if (!output || !editor) throw new Error('No output or no editor window.');
      const captures = [];
      const end = Date.now() + forMs;
      while (Date.now() < end) {
        const at = Date.now();
        const [shown, staged] = await Promise.all([
          output.webContents.capturePage(),
          editor.webContents.capturePage(stage),
        ]);
        captures.push({
          at,
          output: shown.resize({ width }).toBitmap().toString('base64'),
          stage: staged.resize({ width }).toBitmap().toString('base64'),
        });
      }
      return captures;
    },
    { stage, forMs, width: CAPTURE_WIDTH },
  );
  return captures.map(({ at, output, stage }) => ({
    at,
    output: lightOf(Buffer.from(output, 'base64')),
    stage: lightOf(Buffer.from(stage, 'base64')),
  }));
}
