import { text } from '../../domain/strings';
import { markClasses, markProps, tipText, type Marks } from './control-marks';
import { controlKey, type ViewControl } from './controller-view';
import type { ZonedControl } from '../../domain/dead-zones';

interface Props {
  controls: readonly ViewControl[];
  marks: Marks;
  zone: (control: ZonedControl) => number;
}

const BODY =
  'M120 52 C150 44 250 44 280 52 C330 64 360 96 378 150 C396 204 392 250 360 262 C330 272 306 250 288 222 C276 204 262 196 240 196 L160 196 C138 196 124 204 112 222 C94 250 70 272 40 262 C8 250 4 204 22 150 C40 96 70 64 120 52 Z';

type Shape =
  | { circle: [x: number, y: number, r: number]; label?: string }
  | { rect: [x: number, y: number, w: number, h: number]; label?: string };

const SHAPES: Record<number, Shape> = {
  0: { circle: [300, 148, 13], label: 'A' },
  1: { circle: [326, 122, 13], label: 'B' },
  2: { circle: [274, 122, 13], label: 'X' },
  3: { circle: [300, 96, 13], label: 'Y' },
  4: { rect: [70, 30, 84, 14], label: 'LB' },
  5: { rect: [246, 30, 84, 14], label: 'RB' },
  8: { rect: [168, 108, 22, 12] },
  9: { rect: [210, 108, 22, 12] },
  12: { rect: [140, 150, 18, 20] },
  13: { rect: [140, 186, 18, 20] },
  14: { rect: [120, 170, 20, 16] },
  15: { rect: [158, 170, 20, 16] },
  16: { circle: [200, 82, 12] },
};

const TRIGGERS: Record<number, [x: number, y: number]> = {
  6: [86, 2],
  7: [262, 2],
};

const STICKS = [
  { at: [100, 122], axes: [0, 1], press: 10 },
  { at: [246, 176], axes: [2, 3], press: 11 },
] as const;

const STICK_RADIUS = 26;
const STICK_TRAVEL = 14;

const classes = (entry: ViewControl | undefined, ...more: string[]) =>
  markClasses(entry, 'pad-control', ...more);

type Find = (type: 'button' | 'axis', index: number) => ViewControl | undefined;

function tip(entry: ViewControl | undefined, marks: Marks) {
  return entry ? { 'data-tip': tipText(entry, marks.boundText) } : {};
}

function centerOf(shape: Shape): [number, number] {
  if ('circle' in shape) return [shape.circle[0], shape.circle[1]];
  const [x, y, w, h] = shape.rect;
  return [x + w / 2, y + h / 2];
}

function ShapeOf({ shape }: { shape: Shape }) {
  if ('circle' in shape) {
    const [cx, cy, r] = shape.circle;
    return <circle cx={cx} cy={cy} r={r} />;
  }
  const [x, y, width, height] = shape.rect;
  return <rect x={x} y={y} width={width} height={height} rx={4} />;
}

function PadButton({
  entry,
  shape,
  marks,
}: {
  entry: ViewControl | undefined;
  shape: Shape;
  marks: Marks;
}) {
  const [x, y] = centerOf(shape);
  return (
    <g
      className={classes(entry)}
      {...markProps(entry, marks)}
      {...tip(entry, marks)}
    >
      <ShapeOf shape={shape} />
      {shape.label && (
        <text x={x} y={y + 4}>
          {shape.label}
        </text>
      )}
    </g>
  );
}

const TRIGGER_HEIGHT = 22;

function PadTrigger({
  entry,
  at: [x, y],
  label,
  marks,
  zone,
}: {
  entry: ViewControl | undefined;
  at: [number, number];
  label: string;
  marks: Marks;
  zone: number;
}) {
  const amount = Math.max(0, Math.min(1, entry?.raw ?? 0));
  const shown = entry && { ...entry, pressed: amount > zone };
  return (
    <g
      className={classes(shown)}
      {...markProps(entry, marks)}
      {...tip(entry, marks)}
    >
      <rect x={x} y={y} width={52} height={TRIGGER_HEIGHT} rx={6} />
      <rect
        className="fill"
        x={x}
        y={y + TRIGGER_HEIGHT * (1 - amount)}
        width={52}
        height={TRIGGER_HEIGHT * amount}
        rx={6}
      />
      <text x={x + 26} y={y + 15}>
        {label}
      </text>
    </g>
  );
}

const rawOf = (entry: ViewControl | undefined) => entry?.raw ?? 0;

function PadStick({
  stick: { at, axes, press },
  find,
  marks,
  zone,
}: {
  stick: (typeof STICKS)[number];
  find: Find;
  marks: Marks;
  zone: Props['zone'];
}) {
  const pressed = find('button', press);
  const horizontal = find('axis', axes[0]);
  const vertical = find('axis', axes[1]);
  const dx = rawOf(horizontal);
  const dy = rawOf(vertical);
  const shown = horizontal?.bindings.length ? horizontal : vertical;
  const state = [
    (Math.abs(dx) > zone({ type: 'axis', index: axes[0] }) ||
      Math.abs(dy) > zone({ type: 'axis', index: axes[1] })) &&
      'on',
    shown?.bindings.length && 'bound',
  ];
  return (
    <g>
      <g
        className={classes(pressed)}
        {...markProps(pressed, marks)}
        {...tip(pressed, marks)}
      >
        <circle cx={at[0]} cy={at[1]} r={STICK_RADIUS} />
      </g>
      <g
        className={['pad-control', 'stick', ...state].filter(Boolean).join(' ')}
        {...markProps(shown, marks)}
        {...tip(shown, marks)}
      >
        <circle
          cx={at[0] + dx * STICK_TRAVEL}
          cy={at[1] + dy * STICK_TRAVEL}
          r={12}
        />
      </g>
    </g>
  );
}

export function GamepadView({ controls, marks, zone }: Props) {
  const find: Find = (type, index) =>
    controls.find((entry) => entry.key === controlKey({ type, index }));
  return (
    <svg
      className="gamepad-view"
      viewBox="0 0 400 280"
      role="group"
      aria-label={text('controllers.picture.gamepad')}
    >
      <path className="pad-body" d={BODY} />
      {Object.entries(TRIGGERS).map(([index, at]) => (
        <PadTrigger
          key={index}
          entry={find('button', Number(index))}
          at={at}
          label={index === '6' ? 'LT' : 'RT'}
          marks={marks}
          zone={zone({ type: 'button', index: Number(index) })}
        />
      ))}
      {Object.entries(SHAPES).map(([index, shape]) => (
        <PadButton
          key={index}
          entry={find('button', Number(index))}
          shape={shape}
          marks={marks}
        />
      ))}
      {STICKS.map((stick) => (
        <PadStick
          key={stick.press}
          stick={stick}
          find={find}
          marks={marks}
          zone={zone}
        />
      ))}
    </svg>
  );
}
