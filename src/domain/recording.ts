export const RECORD_FPS = 30;

const BITRATE_AT_1080P = 12_000_000;
const PIXELS_1080P = 1920 * 1080;
const MACROBLOCK = 16;
const LARGEST_SIDE = 4096;
const LEVELS = [
  { codec: 'avc1.640028', macroblocks: 8192 },
  { codec: 'avc1.640033', macroblocks: 36_864 },
] as const;

export interface RecordFormat {
  width: number;
  height: number;
  codec: string;
  bitrate: number;
}

const even = (size: number) => Math.floor(size / 2) * 2;

export function recordFormat(
  outputWidth: number,
  outputHeight: number,
): RecordFormat | undefined {
  const width = even(outputWidth);
  const height = even(outputHeight);
  if (width < 2 || height < 2) return undefined;
  if (width > LARGEST_SIDE || height > LARGEST_SIDE) return undefined;
  const macroblocks =
    Math.ceil(width / MACROBLOCK) * Math.ceil(height / MACROBLOCK);
  const level = LEVELS.find((entry) => macroblocks <= entry.macroblocks);
  if (!level) return undefined;
  return {
    width,
    height,
    codec: level.codec,
    bitrate: Math.round((BITRATE_AT_1080P * width * height) / PIXELS_1080P),
  };
}

export function frameSlot(sinceStartMs: number): number {
  return Math.floor((sinceStartMs * RECORD_FPS) / 1000);
}

function fileSafe(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]|\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const two = (value: number) => String(value).padStart(2, '0');

export function recordFileName(
  project: string,
  output: string,
  at: Date,
): string {
  const day = `${String(at.getFullYear())}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  const time = `${two(at.getHours())}-${two(at.getMinutes())}`;
  return `${fileSafe(project)} · ${fileSafe(output)} ${day} ${time}.mp4`;
}

function clockParts(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return {
    hours: Math.floor(seconds / 3600),
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}

export function runningTime(ms: number): string {
  const { hours, minutes, seconds } = clockParts(ms);
  return `${String(hours)}:${two(minutes)}:${two(seconds)}`;
}

export function keptTime(ms: number): string {
  const { hours, minutes, seconds } = clockParts(ms);
  return hours > 0 ? runningTime(ms) : `${String(minutes)}:${two(seconds)}`;
}
