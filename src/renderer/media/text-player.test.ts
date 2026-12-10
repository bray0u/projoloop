import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultTextParameters } from '../../domain/definitions/text';
import type { SourceId } from '../../domain/project';
import type { PictureFrame } from '../../runtime/render-protocol';
import type { TextSpec } from './player-specs';
import type { PlayerStatus } from './players';
import { drawText, TextPlayer } from './text-player';

const spec = (words: string): TextSpec => ({
  kind: 'text',
  sourceId: 's' as SourceId,
  parameters: { ...defaultTextParameters(), text: words },
  frame: { width: 100, height: 50 },
  fonts: 0,
});

const settled = () => new Promise((done) => setTimeout(done));

function rig() {
  const draws: { words: string; done: () => void; fail: () => void }[] = [];
  const shown: string[] = [];
  const closed: string[] = [];
  const statuses: PlayerStatus[] = [];
  let cleared = 0;
  const player = new TextPlayer(
    spec('a'),
    (asked) =>
      new Promise((resolve, reject) => {
        const words = asked.parameters.text;
        const frame = {
          words,
          close: () => closed.push(words),
        } as unknown as PictureFrame;
        draws.push({
          words,
          done: () => {
            resolve(frame);
          },
          fail: () => {
            reject(new Error('no canvas'));
          },
        });
      }),
    {
      frame: (frame) => {
        shown.push((frame as unknown as { words: string }).words);
      },
      clear: () => {
        cleared++;
      },
      status: (status) => statuses.push(status),
    },
  );
  return { player, draws, shown, closed, statuses, cleared: () => cleared };
}

describe('the Text player', () => {
  it('is loading until its first picture is sent', async () => {
    const { draws, shown, statuses } = rig();
    expect(statuses).toEqual([{ readiness: 'loading' }]);
    draws[0]?.done();
    await settled();
    expect(shown).toEqual(['a']);
    expect(statuses.at(-1)).toEqual({ readiness: 'ready' });
  });

  it('draws a changed text in place, without clearing', async () => {
    const { player, draws, shown, cleared } = rig();
    draws[0]?.done();
    expect(player.update(spec('ab'))).toBe(true);
    draws[1]?.done();
    await settled();
    expect(shown).toEqual(['a', 'ab']);
    expect(cleared()).toBe(0);
  });

  it('drops a picture that finishes after a newer one', async () => {
    const { player, draws, shown, closed } = rig();
    player.update(spec('ab'));
    draws[1]?.done();
    await settled();
    draws[0]?.done();
    await settled();
    expect(shown).toEqual(['ab']);
    expect(closed).toEqual(['a']);
  });

  it('sends nothing once disposed', async () => {
    const { player, draws, shown, closed } = rig();
    player.dispose();
    draws[0]?.done();
    await settled();
    expect(shown).toEqual([]);
    expect(closed).toEqual(['a']);
  });

  it('says failed when the newest text cannot be drawn', async () => {
    const { draws, statuses } = rig();
    draws[0]?.fail();
    await settled();
    expect(statuses.at(-1)).toEqual({ readiness: 'failed' });
  });

  it('stays quiet when a disposed player’s text cannot be drawn', async () => {
    const { player, draws, statuses } = rig();
    player.dispose();
    draws[0]?.fail();
    await settled();
    expect(statuses).toEqual([{ readiness: 'loading' }]);
  });

  it('takes no spec of another kind', () => {
    const { player } = rig();
    expect(player.update({ kind: 'camera', sourceId: 's' as SourceId })).toBe(
      false,
    );
  });
});

describe('drawing a text on a canvas', () => {
  const steps: string[] = [];

  function canvas(context: boolean) {
    steps.length = 0;
    vi.stubGlobal('document', {
      fonts: {
        load: (font: string, words: string) => {
          steps.push(`load ${font} for ${words}`);
          return Promise.resolve([]);
        },
      },
    });
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          readonly width: number,
          readonly height: number,
        ) {}
        getContext() {
          if (!context) return null;
          return {
            measureText: () => ({
              fontBoundingBoxAscent: 8,
              fontBoundingBoxDescent: 2,
            }),
            fillText: (words: string) => steps.push(`draw ${words}`),
          };
        }
        transferToImageBitmap() {
          return { width: this.width, height: this.height };
        }
      },
    );
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('waits for the face, then draws each line at the frame’s size', async () => {
    canvas(true);
    const bitmap = await drawText(spec('One\nTwo'), 'Arial');
    expect(bitmap).toEqual({ width: 100, height: 50 });
    expect(steps).toEqual([
      expect.stringMatching(/^load .*Arial.* for One\nTwo$/),
      'draw One',
      'draw Two',
    ]);
  });

  it('fails without a canvas to draw on', async () => {
    canvas(false);
    await expect(drawText(spec('a'), 'Arial')).rejects.toThrow('No 2D canvas.');
  });
});
