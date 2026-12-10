import type { MediaCandidate } from '../../../domain/bridge';
import { isFrame } from '../../../domain/definitions/media';
import { text } from '../../../domain/strings';

const LISTED = 5;

function listed(names: readonly string[]): string {
  const shown = names.slice(0, LISTED).join(', ');
  return names.length > LISTED
    ? text('review.sequence.more', {
        list: shown,
        count: String(names.length - LISTED),
      })
    : shown;
}

export function frameNumber(name: string): number | undefined {
  const match = /(\d+)(?:\.[^.]*)?$/.exec(name);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

export function missingNumbers(names: readonly string[]): number[] {
  const numbers = [
    ...new Set(names.map(frameNumber).filter((n) => n !== undefined)),
  ].sort((a, b) => a - b);
  const missing: number[] = [];
  for (let at = 1; at < numbers.length; at++) {
    const from = numbers[at - 1] ?? 0;
    const to = numbers[at] ?? 0;
    for (let n = from + 1; n < to; n++) missing.push(n);
  }
  return missing;
}

const pixelsKey = (entry: MediaCandidate) =>
  entry.pixels === undefined
    ? ''
    : `${String(entry.pixels.width)}x${String(entry.pixels.height)}`;

function sizes(frames: readonly MediaCandidate[]) {
  const counts = new Map<string, number>();
  for (const frame of frames) {
    const key = pixelsKey(frame);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [common = ''] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  return {
    size: frames.find((frame) => pixelsKey(frame) === common)?.pixels,
    others: frames.filter((frame) => pixelsKey(frame) !== common),
  };
}

function namesLine(
  id: 'review.sequence.missing' | 'review.sequence.others',
  key: 'numbers' | 'names',
  names: readonly string[],
): string[] {
  return names.length > 0 ? [text(id, { [key]: listed(names) })] : [];
}

function frameLines(frames: readonly MediaCandidate[]): string[] {
  const [first] = frames;
  const last = frames.at(-1);
  if (!first || !last) return [];
  const { size, others } = sizes(frames);
  const shownSize = size
    ? text('review.sequence.pixels', {
        width: String(size.width),
        height: String(size.height),
      })
    : text('review.sequence.pixels.unknown');
  const count = frames.length;
  return [
    count === 1
      ? text('review.sequence.frames.one', {
          first: first.relative,
          size: shownSize,
        })
      : text('review.sequence.frames', {
          count: String(count),
          first: first.relative,
          last: last.relative,
          size: shownSize,
        }),
    ...namesLine(
      'review.sequence.missing',
      'numbers',
      missingNumbers(frames.map((frame) => frame.relative)).map(String),
    ),
    ...namesLine(
      'review.sequence.others',
      'names',
      others.map((frame) => frame.relative),
    ),
  ];
}

function leftOutLines(
  candidates: readonly MediaCandidate[],
  unreadable: readonly string[],
): string[] {
  const left = [
    ...candidates
      .filter(
        (entry) => entry.kind !== 'image' && !entry.relative.includes('/'),
      )
      .map((entry) => entry.relative),
    ...unreadable,
  ];
  const subfolders = [
    ...new Set(
      candidates.flatMap((entry) => {
        const [folder, ...rest] = entry.relative.split('/');
        return rest.length > 0 && folder ? [folder] : [];
      }),
    ),
  ];
  return [
    ...(left.length > 0
      ? [text('review.sequence.left', { names: listed(left) })]
      : []),
    ...(subfolders.length > 0
      ? [text('review.sequence.subfolders', { names: listed(subfolders) })]
      : []),
  ];
}

export function sequenceLines(
  candidates: readonly MediaCandidate[],
  unreadable: readonly string[],
): string[] {
  return [
    ...frameLines(candidates.filter(isFrame)),
    ...leftOutLines(candidates, unreadable),
  ];
}
