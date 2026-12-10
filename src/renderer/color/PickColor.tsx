import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { colorKey } from '../../domain/colors';
import { text } from '../../domain/strings';
import { hexColorFormat, type Rgb } from '../ui/field-formats';
import { pressed } from '../ui/binds';
import type { RenderClient } from '../render-client';

export interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export async function decodeStill(blob: Blob): Promise<Pixels | undefined> {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, width, height);
}

function pixel(pixels: Pixels, x: number, y: number): Rgb {
  const column = Math.min(pixels.width - 1, Math.max(0, x));
  const row = Math.min(pixels.height - 1, Math.max(0, y));
  const at = (row * pixels.width + column) * 4;
  const channel = (offset: number) => (pixels.data[at + offset] ?? 0) / 255;
  return [channel(0), channel(1), channel(2)];
}

function cell(pixels: Pixels, u: number, v: number) {
  return {
    x: Math.min(pixels.width - 1, Math.floor(u * pixels.width)),
    y: Math.min(pixels.height - 1, Math.floor(v * pixels.height)),
  };
}

export const LOUPE = 9;
const SAMPLE = 5;

function square(pixels: Pixels, u: number, v: number, side: number): Rgb[] {
  const { x, y } = cell(pixels, u, v);
  const half = (side - 1) / 2;
  return Array.from({ length: side * side }, (_, index) =>
    pixel(
      pixels,
      x - half + (index % side),
      y - half + Math.floor(index / side),
    ),
  );
}

export function loupeAt(pixels: Pixels, u: number, v: number): Rgb[] {
  return square(pixels, u, v, LOUPE);
}

export function averageAt(pixels: Pixels, u: number, v: number): Rgb {
  const taken = square(pixels, u, v, SAMPLE);
  const mean = (channel: 0 | 1 | 2) =>
    taken.reduce((sum, rgb) => sum + rgb[channel], 0) / taken.length;
  return [mean(0), mean(1), mean(2)];
}

interface Picking {
  token: string;
  owner: string;
  take: (rgb: Rgb) => void;
}

export interface Picker {
  picking: string | undefined;
  start: (
    setting: { owner: string; key: string },
    take: (rgb: Rgb) => void,
  ) => void;
  cancel: () => void;
}

const PickerContext = createContext<Picker | undefined>(undefined);

export const PickerProvider = PickerContext.Provider;

export function usePicker(): Picker | undefined {
  return useContext(PickerContext);
}

export function usePicking(): { picker: Picker; picking: Picking | undefined } {
  const [picking, setPicking] = useState<Picking>();
  const cancel = useCallback(() => {
    setPicking(undefined);
  }, []);
  return {
    picking,
    picker: {
      picking: picking?.token,
      start: (setting, take) => {
        setPicking({ token: colorKey(setting), owner: setting.owner, take });
      },
      cancel,
    },
  };
}

export const REFRESH_MS = 250;

interface Pointed {
  left: number;
  top: number;
  u: number;
  v: number;
}

const css = ([r, g, b]: Rgb) =>
  `rgb(${String(Math.round(r * 255))} ${String(Math.round(g * 255))} ${String(Math.round(b * 255))})`;

const onPicture = (share: number) => share >= 0 && share <= 1;

function pointOn(
  box: DOMRect | undefined,
  area: DOMRect | undefined,
  event: { clientX: number; clientY: number },
): Pointed | undefined {
  if (!box || !area || box.width === 0 || box.height === 0) return undefined;
  const u = (event.clientX - box.left) / box.width;
  const v = (event.clientY - box.top) / box.height;
  if (!onPicture(u) || !onPicture(v)) return undefined;
  return {
    left: event.clientX - area.left,
    top: event.clientY - area.top,
    u,
    v,
  };
}

function useStills(
  client: Pick<RenderClient, 'still'>,
  renderKey: string,
  read: (blob: Blob) => Promise<Pixels | undefined>,
  width: () => number | undefined,
) {
  const [pixels, setPixels] = useState<Pixels>();
  const take = async () => {
    const still = await client.still(renderKey, Math.max(1, width() ?? 1), {
      exact: true,
    });
    return still && (await read(still));
  };
  const colorAt = async (u: number, v: number) => {
    const source = (await take()) ?? pixels;
    return source && averageAt(source, u, v);
  };

  useEffect(() => {
    let current = true;
    const refresh = () => {
      void take().then((next) => {
        if (current && next) setPixels(next);
      });
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [client, renderKey]);

  return { pixels, colorAt };
}

function canvasBeside(overlay: HTMLElement | null) {
  return overlay?.parentElement?.querySelector('canvas') ?? undefined;
}

function useEscape(onDone: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!pressed(event, 'standard.cancel')) return;
      event.preventDefault();
      event.stopPropagation();
      onDone();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onDone]);
}

function Loupe({ pixels, pointed }: { pixels: Pixels; pointed: Pointed }) {
  const color = averageAt(pixels, pointed.u, pointed.v);
  return (
    <div
      className="pick-loupe"
      style={{
        left: `${String(pointed.left)}px`,
        top: `${String(pointed.top)}px`,
      }}
    >
      <span className="pick-pixels" aria-hidden="true">
        {loupeAt(pixels, pointed.u, pointed.v).map((rgb, index) => (
          <span key={index} style={{ background: css(rgb) }} />
        ))}
        <span className="pick-sample" />
      </span>
      <span className="pick-chip">
        <span className="pick-swatch" style={{ background: css(color) }} />
        {hexColorFormat.format(color)}
      </span>
    </div>
  );
}

export function PickOverlay({
  client,
  renderKey,
  picking,
  onDone,
  read = decodeStill,
}: {
  client: Pick<RenderClient, 'still'>;
  renderKey: string;
  picking: Picking;
  onDone: () => void;
  read?: (blob: Blob) => Promise<Pixels | undefined>;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const [pointed, setPointed] = useState<Pointed>();
  const canvas = () => canvasBeside(overlay.current);
  const { pixels, colorAt } = useStills(
    client,
    renderKey,
    read,
    () => canvas()?.width,
  );
  useEscape(onDone);

  const point = (event: { clientX: number; clientY: number }) =>
    pointOn(
      canvas()?.getBoundingClientRect(),
      overlay.current?.getBoundingClientRect(),
      event,
    );

  return (
    <div
      ref={overlay}
      className="pick-overlay"
      role="group"
      aria-label={text('color.pick')}
      onPointerMove={(event) => {
        setPointed(point(event));
      }}
      onPointerLeave={() => {
        setPointed(undefined);
      }}
      onClick={(event) => {
        const at = point(event);
        if (!at) return;
        void colorAt(at.u, at.v).then((rgb) => {
          if (rgb) picking.take(rgb);
          onDone();
        });
      }}
    >
      {pointed && pixels && <Loupe pixels={pixels} pointed={pointed} />}
    </div>
  );
}
