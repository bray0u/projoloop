export const SIDE_WIDTH = 24;

const PICTURE_ROOM = 28;

const pixels = (beats: number, perBeat: number) =>
  Number.isFinite(perBeat) && perBeat > 0 ? beats * perBeat : 0;

export function partWidths(
  beats: { start: number; end?: number | undefined },
  perBeat: number,
  width: number,
): { start: number; end: number; bare: boolean } {
  const wanted = (value: number) =>
    Math.max(SIDE_WIDTH, pixels(value, perBeat));
  const asked = wanted(beats.start);
  const end =
    beats.end === undefined
      ? 0
      : Math.max(SIDE_WIDTH, Math.min(wanted(beats.end), width - asked));
  const start = Math.min(asked, width - end);
  return { start, end, bare: width - start - end < PICTURE_ROOM };
}
