import { describe, expect, it } from 'vitest';
import type { MediaCandidate } from '../../../domain/bridge';
import { isFrame } from '../../../domain/definitions/media';
import { frameNumber, missingNumbers, sequenceLines } from './sequence-review';

const frame = (
  relative: string,
  pixels: { width: number; height: number } | null = {
    width: 1920,
    height: 1080,
  },
): MediaCandidate => ({
  id: relative,
  relative,
  byteSize: 10,
  kind: 'image',
  ...(pixels && { pixels }),
});

describe('the numbers of the frames', () => {
  it('reads the number at the end of a name', () => {
    expect(frameNumber('frame0012.png')).toBe(12);
    expect(frameNumber('shot 3 take 7.jpg')).toBe(7);
    expect(frameNumber('cover.png')).toBeUndefined();
  });

  it('names the numbers missing between the first and the last', () => {
    expect(missingNumbers(['f1.png', 'f2.png', 'f5.png', 'f7.png'])).toEqual([
      3, 4, 6,
    ]);
    expect(missingNumbers(['a.png', 'b.png'])).toEqual([]);
  });

  it('counts from the first frame’s number, whatever order the names come in', () => {
    expect(missingNumbers(['f5.png', 'f3.png'])).toEqual([4]);
  });
});

describe('a sequence’s review', () => {
  it('says the frames: how many, first and last, their size', () => {
    expect(
      sequenceLines([frame('f1.png'), frame('f2.png'), frame('f3.png')], []),
    ).toEqual(['3 frames: f1.png to f3.png · 1920 × 1080']);
    expect(sequenceLines([frame('f1.png', null)], [])).toEqual([
      '1 frame: f1.png · size unknown',
    ]);
  });

  it('names the missing numbers, the other sizes, and what is left out', () => {
    const candidates = [
      frame('f1.png'),
      frame('f2.png', { width: 1280, height: 720 }),
      frame('f4.png'),
      { ...frame('notes.txt'), kind: null },
      { ...frame('clip.mp4'), kind: 'video' as const },
      frame('old/f9.png'),
    ];
    expect(sequenceLines(candidates, ['locked.png'])).toEqual([
      '3 frames: f1.png to f4.png · 1920 × 1080',
      'Missing numbers: 3',
      'Of another size: f2.png',
      'Left out, not images: notes.txt, clip.mp4, locked.png',
      'Subfolders left out: old',
    ]);
    expect(candidates.filter(isFrame).map((entry) => entry.relative)).toEqual([
      'f1.png',
      'f2.png',
      'f4.png',
    ]);
  });

  it('lists five names whole', () => {
    const lines = sequenceLines([frame('f1.png'), frame('f7.png')], []);
    expect(lines).toContain('Missing numbers: 2, 3, 4, 5, 6');
  });

  it('takes the size most frames have, even when the first is another', () => {
    const odd = frame('f1.png', { width: 640, height: 480 });
    expect(sequenceLines([odd, frame('f2.png'), frame('f3.png')], [])).toEqual([
      '3 frames: f1.png to f3.png · 1920 × 1080',
      'Of another size: f1.png',
    ]);
  });

  it('cuts a long list after five names', () => {
    const frames = [1, 3, 5, 7, 9, 11, 13, 15].map((n) =>
      frame(`f${String(n)}.png`),
    );
    expect(sequenceLines(frames, [])[1]).toBe(
      'Missing numbers: 2, 4, 6, 8, 10, and 2 more',
    );
  });
});
