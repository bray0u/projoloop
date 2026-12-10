export interface ShaderFrame {
  time: number;
  delta: number;
  frame: number;
  date: [number, number, number, number];
  width: number;
  height: number;
  mouse: [number, number, number, number];
}

export interface ShaderClock {
  time: number;
  frame: number;
  last: number | undefined;
}

export const newShaderClock = (): ShaderClock => ({
  time: 0,
  frame: 0,
  last: undefined,
});

const LONGEST_DELTA = 0.1;

export function tick(
  clock: ShaderClock,
  now: number,
  speed: number,
): Pick<ShaderFrame, 'time' | 'delta' | 'frame'> {
  const step =
    clock.last === undefined
      ? 0
      : (Math.max(0, now - clock.last) / 1000) * speed;
  const { frame } = clock;
  clock.time += step;
  clock.frame += 1;
  clock.last = now;
  return { time: clock.time, delta: Math.min(step, LONGEST_DELTA), frame };
}

export function pause(clock: ShaderClock): void {
  clock.last = undefined;
}

export function dateOf(now: Date): ShaderFrame['date'] {
  return [
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours() * 3600 +
      now.getMinutes() * 60 +
      now.getSeconds() +
      now.getMilliseconds() / 1000,
  ];
}

export interface MousePress {
  down: boolean;
  at: [number, number] | undefined;
}

export const newMousePress = (): MousePress => ({ down: false, at: undefined });

export function mouseFrame(
  press: MousePress,
  mouse: { x: number; y: number; down: boolean },
  { width, height }: { width: number; height: number },
): ShaderFrame['mouse'] {
  const pressed = mouse.down && !press.down;
  if (pressed) press.at = [mouse.x, mouse.y];
  press.down = mouse.down;
  const at = [mouse.x * width, mouse.y * height] as const;
  if (!press.at) return [...at, 0, 0];
  const [startX, startY] = press.at;
  return [
    ...at,
    startX * width * (mouse.down ? 1 : -1),
    startY * height * (pressed ? 1 : -1),
  ];
}

type Reader = (frame: ShaderFrame) => number[];

const time: Reader = (frame) => [frame.time];
const size: Reader = ({ width, height }) => [width, height, 1];
const mouse: Reader = (frame) => frame.mouse;

const INPUTS: Readonly<Record<string, Reader>> = {
  iTime: time,
  TIME: time,
  u_time: time,
  time,
  iTimeDelta: (frame) => [frame.delta],
  TIMEDELTA: (frame) => [frame.delta],
  iFrame: (frame) => [frame.frame],
  FRAMEINDEX: (frame) => [frame.frame],
  iFrameRate: (frame) => [frame.delta > 0 ? 1 / frame.delta : 60],
  iResolution: size,
  RENDERSIZE: size,
  u_resolution: size,
  resolution: size,
  iDate: (frame) => frame.date,
  DATE: (frame) => frame.date,
  iMouse: mouse,
  u_mouse: mouse,
  mouse,
  PASSINDEX: () => [0],
  iSampleRate: () => [44100],
};

export function shaderInput(
  name: string,
  frame: ShaderFrame,
): number[] | undefined {
  return Object.hasOwn(INPUTS, name) ? INPUTS[name]?.(frame) : undefined;
}

export function shaderSize(
  extent: { width: number; height: number },
  half: boolean,
): { width: number; height: number } {
  const scale = half ? 0.5 : 1;
  return {
    width: Math.max(1, Math.ceil(extent.width * scale)),
    height: Math.max(1, Math.ceil(extent.height * scale)),
  };
}
