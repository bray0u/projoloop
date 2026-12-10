import type { PictureFrame } from '../../runtime/render-protocol';
import type { PlayerSpec, TextSpec } from './player-specs';
import type { Player, PlayerSink } from './players';
import { textColor, textFont, textLines } from './text-layout';

export type DrawText = (spec: TextSpec) => Promise<PictureFrame>;

export async function drawText(
  { parameters, frame }: TextSpec,
  family: string,
): Promise<ImageBitmap> {
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas.');
  const font = textFont(parameters, family, frame);
  await document.fonts.load(font, parameters.text);
  context.font = font;
  context.textAlign = parameters.align;
  context.fillStyle = textColor(parameters.color);
  const measured = context.measureText('');
  const metrics = {
    ascentPx: measured.fontBoundingBoxAscent,
    descentPx: measured.fontBoundingBoxDescent,
  };
  for (const { words, x, y } of textLines(parameters, frame, metrics)) {
    context.fillText(words, x, y);
  }
  return canvas.transferToImageBitmap();
}

export class TextPlayer implements Player {
  private asked = 0;
  private sent = 0;
  private disposed = false;

  constructor(
    spec: TextSpec,
    private readonly draw: DrawText,
    private readonly sink: Pick<PlayerSink, 'frame' | 'clear' | 'status'>,
  ) {
    sink.status({ readiness: 'loading' });
    void this.show(spec);
  }

  update(spec: PlayerSpec): boolean {
    if (spec.kind !== 'text') return false;
    void this.show(spec);
    return true;
  }

  command(): void {}

  dispose(): void {
    this.disposed = true;
  }

  private async show(spec: TextSpec): Promise<void> {
    const turn = ++this.asked;
    const frame = await this.draw(spec).catch(() => undefined);
    if (this.disposed || turn < this.sent) {
      frame?.close();
      return;
    }
    if (frame) {
      this.sent = turn;
      this.sink.frame(frame);
      this.sink.status({ readiness: 'ready' });
    } else if (turn === this.asked) {
      this.sink.status({ readiness: 'failed' });
    }
  }
}
