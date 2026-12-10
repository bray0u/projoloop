import { describe, expect, it } from 'vitest';
import {
  CARD_DESCRIPTION_MAX_WORDS,
  descriptionProblems,
} from './descriptions';
import { STRING_IDS, text, type StringId } from './strings';

describe('a description', () => {
  it('passes as a short fragment', () => {
    expect(descriptionProblems('On even bars across the frame', 8)).toEqual([]);
  });

  it.each(['The mask is in stripes', 'The effect tints'])(
    'is refused when it opens by naming its kind: %s',
    (description) => {
      expect(descriptionProblems(description)).toEqual([
        `Its description opens with "${description.split(' ').slice(0, 2).join(' ')}": the card already says what it is.`,
      ]);
    },
  );

  it.each([
    'White or black: use the Brightness mask',
    'Cuts where the mask is',
  ])('may name a mask anywhere but the opening: %s', (description) => {
    expect(descriptionProblems(description)).toEqual([]);
  });

  it('is refused when it ends with a period', () => {
    expect(descriptionProblems('In stripes.')).toEqual([
      'Its description ends with a period: write a fragment.',
    ]);
  });

  it('counts a placeholder as one word against the cap', () => {
    expect(descriptionProblems('Shows {name} in sync, a b c d', 8)).toEqual([]);
    expect(descriptionProblems('Shows {name} in sync, a b c d e', 8)).toEqual([
      'Its description has 9 words: 8 at most.',
    ]);
  });

  it('counts a number as a word', () => {
    expect(descriptionProblems('Steps of 1, 2, 3, 4, 5 or 10', 8)).toEqual([
      'Its description has 9 words: 8 at most.',
    ]);
  });

  it('counts no word for a separator', () => {
    expect(
      descriptionProblems('One BPM slower · Shift: 10 · Alt: 0.1 · x', 8),
    ).toEqual([]);
  });

  it('has no cap when none is given', () => {
    expect(
      descriptionProblems('one two three four five six seven eight nine'),
    ).toEqual([]);
  });
});

const SPOKEN_ONLY: readonly StringId[] = ['timeline.canvas.help'];
const PARAGRAPHS: readonly StringId[] = [
  'beat.about',
  'link.about',
  'start.stopped.about',
];
const DESCRIPTION = /\.(about|tip|hint|help|note)$/;

describe('every description in the app’s words', () => {
  const descriptions = STRING_IDS.filter(
    (id) => DESCRIPTION.test(id) && !SPOKEN_ONLY.includes(id),
  );

  it('covers the descriptions of every kind', () => {
    for (const kind of ['about', 'tip', 'hint', 'help', 'note']) {
      expect(descriptions.some((id) => id.endsWith(`.${kind}`))).toBe(true);
    }
    for (const id of [...SPOKEN_ONLY, ...PARAGRAPHS]) {
      expect(STRING_IDS).toContain(id);
    }
  });

  it.each(descriptions)('%s is a short fragment', (id) => {
    const cap =
      id.endsWith('.about') && !PARAGRAPHS.includes(id)
        ? CARD_DESCRIPTION_MAX_WORDS
        : undefined;
    expect(descriptionProblems(text(id), cap)).toEqual([]);
  });
});
