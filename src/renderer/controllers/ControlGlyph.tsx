import type { ReactNode } from 'react';
import type { Control } from '../../domain/definitions/controls';
import { text } from '../../domain/strings';
import { glyphOf, type Direction, type Glyph } from '../controls/glyphs';
import { controlName } from '../controls/readings';

export type GlyphSize = 'row' | 'tile' | 'bind';

const PIXELS: Record<GlyphSize, number> = { row: 18, tile: 24, bind: 32 };

export function GlyphDefs() {
  const linear = (id: string, from: string, to: string) => (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={from} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  );
  return (
    <svg aria-hidden="true" width="0" height="0" className="glyph-defs">
      <defs>
        <radialGradient id="glyph-dome" cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#f6f8fb" />
          <stop offset=".55" stopColor="#c9ced6" />
          <stop offset="1" stopColor="#868d98" />
        </radialGradient>
        {linear('glyph-dish', '#8a919c', '#e6e9ee')}
        {linear('glyph-body', '#525862', '#272a2f')}
        {linear('glyph-well', '#0e0f11', '#23262a')}
        {linear('glyph-cap', '#f3f5f8', '#a9afb9')}
        {linear('glyph-lit', '#fffaf0', '#c9c4b6')}
      </defs>
    </svg>
  );
}

interface Paint {
  off: boolean;
  shape: (fill: string) => {
    fill: string;
    stroke: string;
    strokeWidth: number;
    strokeDasharray?: string;
  };
  dark: string;
}

function paintOf(off: boolean): Paint {
  return {
    off,
    shape: (fill) =>
      off
        ? {
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.2,
            strokeDasharray: '3 2.4',
          }
        : { fill: `url(#glyph-${fill})`, stroke: '#7c8490', strokeWidth: 1 },
    dark: off ? 'currentColor' : '#17191c',
  };
}

function Shine({
  paint,
  d,
  opacity,
}: {
  paint: Paint;
  d: string;
  opacity: number;
}) {
  if (paint.off) return null;
  return (
    <path
      d={d}
      fill="none"
      stroke="#ffffff"
      strokeOpacity={opacity}
      strokeWidth="1"
      strokeLinecap="round"
    />
  );
}

function Letter({
  paint,
  x,
  y,
  size,
  children,
}: {
  paint: Paint;
  x: number;
  y: number;
  size: number;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontSize={size}
      fontWeight="700"
      fill={paint.dark}
    >
      {children}
    </text>
  );
}

function Stick({
  glyph,
  paint,
  size,
}: {
  glyph: Extract<Glyph, { kind: 'stick' }>;
  paint: Paint;
  size: number;
}) {
  const sideways = glyph.axis === 'horizontal';
  const [cx, cy] = sideways ? [21, 14] : [14, 21];
  const long = Math.round(size * 1.5);
  return (
    <svg
      width={sideways ? long : size}
      height={sideways ? size : long}
      viewBox={sideways ? '0 0 42 28' : '0 0 28 42'}
    >
      <circle
        cx={cx}
        cy={cy}
        r={paint.off ? 10.5 : 11.5}
        {...paint.shape('well')}
      />
      {!paint.off && (
        <circle cx={cx} cy={cy - 0.6} r="8.4" fill="url(#glyph-dome)" />
      )}
      <Shine
        paint={paint}
        d={`M${String(cx - 5.8)} ${String(cy - 4.4)}a7.4 7.4 0 0 1 11.6 0`}
        opacity={0.75}
      />
      <Letter paint={paint} x={cx} y={cy + 3.4} size={10}>
        {glyph.side}
      </Letter>
      <path
        d={
          sideways
            ? 'M5.5 10.5L2 14l3.5 3.5M36.5 10.5L40 14l-3.5 3.5'
            : 'M10.5 5.5L14 2l3.5 3.5M10.5 36.5L14 40l3.5-3.5'
        }
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StickPress({
  glyph,
  paint,
  size,
}: {
  glyph: Extract<Glyph, { kind: 'stick-press' }>;
  paint: Paint;
  size: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28">
      <circle
        cx="14"
        cy="14"
        r={paint.off ? 10.5 : 11.5}
        {...paint.shape('well')}
      />
      {!paint.off && (
        <circle cx="14" cy="14.6" r="8.4" fill="url(#glyph-dish)" />
      )}
      <circle
        cx="14"
        cy="14.6"
        r="6"
        fill="none"
        stroke={paint.dark}
        strokeOpacity={paint.off ? 1 : 0.55}
        strokeWidth="1.1"
      />
      <Shine paint={paint} d="M8.4 18.6a7.4 7.4 0 0 0 11.2 0" opacity={0.7} />
      <Letter paint={paint} x={14} y={17.8} size={9}>
        {glyph.side}
      </Letter>
    </svg>
  );
}

const ARMS: Record<
  Direction,
  { x: number; y: number; width: number; height: number }
> = {
  up: { x: 9.8, y: 2.8, width: 4.4, height: 6.2 },
  right: { x: 15, y: 9.8, width: 6.2, height: 4.4 },
  down: { x: 9.8, y: 15, width: 4.4, height: 6.2 },
  left: { x: 2.8, y: 9.8, width: 6.2, height: 4.4 },
};

function Dpad({
  direction,
  paint,
  size,
}: {
  direction: Direction;
  paint: Paint;
  size: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path
        d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"
        strokeLinejoin="round"
        {...paint.shape('body')}
      />
      <Shine
        paint={paint}
        d="M9.6 2.7h4.8M2.7 9.7h6M15.3 9.7h6"
        opacity={0.28}
      />
      <rect
        {...ARMS[direction]}
        rx=".8"
        fill={paint.off ? 'currentColor' : 'url(#glyph-lit)'}
      />
      {!paint.off && (
        <circle cx="12" cy="12" r="1.5" fill="#101214" fillOpacity=".6" />
      )}
    </svg>
  );
}

function SystemButton({
  button,
  paint,
  size,
}: {
  button: 'view' | 'menu' | 'guide';
  paint: Paint;
  size: number;
}) {
  const guide = button === 'guide';
  const ink = guide ? paint.dark : 'currentColor';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle
        cx="12"
        cy="12"
        r="10"
        {...paint.shape(guide ? 'dome' : 'body')}
      />
      <Shine
        paint={paint}
        d="M5.4 7.6a8.6 8.6 0 0 1 13.2 0"
        opacity={guide ? 0.8 : 0.3}
      />
      {button === 'view' && (
        <>
          <rect
            x="7"
            y="7.8"
            width="7"
            height="5.8"
            fill="none"
            stroke={ink}
            strokeWidth="1.4"
          />
          <rect
            x="10"
            y="10.6"
            width="7"
            height="5.8"
            fill={paint.off ? 'none' : '#33373e'}
            stroke={ink}
            strokeWidth="1.4"
          />
        </>
      )}
      {button === 'menu' && (
        <path
          d="M7.5 8.8h9M7.5 12.2h9M7.5 15.6h9"
          fill="none"
          stroke={ink}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {guide && (
        <path
          d="M6.8 12.2L12 7.6l5.2 4.6M8.4 11.4v5.2h7.2v-5.2"
          fill="none"
          stroke={ink}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function MidiIcon({
  icon,
  paint,
  size,
}: {
  icon: 'pad' | 'knob' | 'bend';
  paint: Paint;
  size: number;
}) {
  if (icon === 'pad') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24">
        <rect
          x="3"
          y="3"
          width="18"
          height="18"
          rx="4"
          {...paint.shape('body')}
        />
        <Shine paint={paint} d="M6.5 4.2h11" opacity={0.3} />
      </svg>
    );
  }
  if (icon === 'knob') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24">
        <circle
          cx="12"
          cy="12"
          r={paint.off ? 9.6 : 10.4}
          {...paint.shape('well')}
        />
        {!paint.off && (
          <circle cx="12" cy="11.6" r="7.6" fill="url(#glyph-dome)" />
        )}
        <Shine paint={paint} d="M6.8 8.2a6.6 6.6 0 0 1 10.4 0" opacity={0.75} />
        <path
          d="M12 11.6L8 6.8"
          stroke={paint.dark}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <rect
        x="7"
        y="1.8"
        width="10"
        height="20.4"
        rx="5"
        {...paint.shape('well')}
      />
      {!paint.off && (
        <rect
          x="8.8"
          y="7"
          width="6.4"
          height="10"
          rx="2.4"
          fill="url(#glyph-cap)"
        />
      )}
      <path
        d="M10.2 10h3.6M10.2 12h3.6M10.2 14h3.6"
        fill="none"
        stroke={paint.dark}
        strokeOpacity={paint.off ? 1 : 0.6}
        strokeWidth="1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function OscIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M2 12c2-7 4-7 6 0s4 7 6 0 4-7 6 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function drawn(glyph: Glyph, paint: Paint, size: number): ReactNode {
  if ('label' in glyph) return glyph.label;
  switch (glyph.kind) {
    case 'stick':
      return <Stick glyph={glyph} paint={paint} size={size} />;
    case 'stick-press':
      return <StickPress glyph={glyph} paint={paint} size={size} />;
    case 'dpad':
      return <Dpad direction={glyph.direction} paint={paint} size={size} />;
    case 'system':
      return <SystemButton button={glyph.button} paint={paint} size={size} />;
    case 'osc':
      return (
        <>
          <OscIcon size={size} />
          <span className="glyph-code">{glyph.code}</span>
        </>
      );
    default:
      return (
        <>
          <MidiIcon icon={glyph.icon} paint={paint} size={size} />
          <span className="glyph-code">{glyph.code}</span>
          <span className="glyph-channel">
            {text('glyph.channel', { channel: String(glyph.channel) })}
          </span>
        </>
      );
  }
}

export function ControlGlyph({
  control,
  standard = true,
  connected = true,
  size = 'row',
}: {
  control: Control;
  standard?: boolean;
  connected?: boolean;
  size?: GlyphSize | undefined;
}) {
  const glyph = glyphOf(control, standard);
  const name = controlName(control, standard);
  const face =
    glyph.kind === 'face' ? ` glyph-${glyph.label.toLowerCase()}` : '';
  return (
    <span
      role="img"
      aria-label={name}
      data-tip={
        connected ? name : text('glyph.disconnected', { control: name })
      }
      className={`glyph glyph-${glyph.kind}${face} glyph-size-${size}${connected ? '' : ' off'}`}
    >
      {drawn(glyph, paintOf(!connected), PIXELS[size])}
    </span>
  );
}
