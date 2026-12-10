import { useRef, type ReactNode } from 'react';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { useBox, type Size } from '../ui/fit-box';
import { FullscreenIcon } from '../ui/icons';

const WELL_EDGE = 18;

export function pictureRoom(column: Size, ratio: number): Size | undefined {
  const width = column.width - WELL_EDGE;
  if (width <= 0 || column.height <= 0) return undefined;
  return { width, height: Math.min(width / ratio, column.height / 2) };
}

function FullscreenButton({ picture }: { picture: () => HTMLElement | null }) {
  return (
    <div className="preview-full">
      <Button
        aria-label={text('preview.fullscreen')}
        data-tip={text('preview.fullscreen')}
        onClick={() => {
          const box = picture();
          if (!box) return;
          const asked =
            document.fullscreenElement === box
              ? document.exitFullscreen()
              : box.requestFullscreen();
          asked.catch(() => undefined);
        }}
      >
        <FullscreenIcon />
      </Button>
    </div>
  );
}

export function PreviewColumn({
  extent,
  preview,
  over,
  under,
  children,
}: {
  extent: Size;
  preview: ReactNode;
  over?: ReactNode;
  under?: ReactNode;
  children?: ReactNode;
}) {
  const column = useBox();
  const picture = useRef<HTMLDivElement>(null);
  const room = pictureRoom(column.box, extent.width / extent.height);
  return (
    <div className="scene-side" ref={column.ref}>
      {children}
      <div className="preview-well">
        <div
          ref={picture}
          className="scene-preview"
          style={room && { height: `${String(Math.round(room.height))}px` }}
        >
          {preview}
          <FullscreenButton picture={() => picture.current} />
          {over !== undefined && over !== null && over !== false && (
            <div className="preview-over">{over}</div>
          )}
        </div>
        {under}
      </div>
    </div>
  );
}
