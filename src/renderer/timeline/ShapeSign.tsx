import { eased, type Shape } from '../../domain/timeline';

const FROM = { x: 2.5, y: 13 };
const SIZE = 10;
const STEPS = 16;

function curve(shape: Shape): string {
  if (shape === 'step') return 'M2.5 13H12.5V3';
  return Array.from({ length: STEPS + 1 }, (_, index) => {
    const t = index / STEPS;
    const x = FROM.x + SIZE * t;
    const y = FROM.y - SIZE * eased(shape, t);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join('');
}

export function ShapeSign({ shape }: { shape: Shape }) {
  return (
    <svg
      aria-hidden
      width={20}
      height={20}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={curve(shape)} />
      <circle cx={2.5} cy={13} r={1.4} fill="currentColor" stroke="none" />
      <circle cx={12.5} cy={3} r={1.4} fill="currentColor" stroke="none" />
    </svg>
  );
}
