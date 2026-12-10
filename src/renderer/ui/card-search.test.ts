import { describe, expect, it } from 'vitest';
import {
  ALL_GROUPS,
  apartGroups,
  cardsOfGroup,
  groupCounts,
  holdsWords,
  matchingCards,
  type PickerCard,
} from './card-search';

const groups = [
  { id: 'color', name: 'Color' },
  { id: 'time', name: 'Time' },
];
const cards: PickerCard[] = [
  {
    id: 'adjust',
    name: 'Color adjustment',
    group: 'color',
    about: 'Brightness, contrast, saturation, gamma',
  },
  {
    id: 'trails',
    name: 'Trails',
    group: 'time',
    about: 'Moving things leave a fading tail',
  },
  {
    id: 'echo',
    name: 'Echo',
    group: 'time',
    about: 'Repeats the picture a few frames late',
  },
];
const ids = (found: PickerCard[]) => found.map((card) => card.id);

describe('matchingCards', () => {
  it.each([
    ['', ['adjust', 'trails', 'echo']],
    ['   ', ['adjust', 'trails', 'echo']],
    ['TRAIL', ['trails']],
    ['time', ['trails', 'echo']],
    ['gamma', ['adjust']],
    ['picture late', ['echo']],
    ['late  picture', ['echo']],
    ['time gamma', []],
    ['blur', []],
  ])('for %j finds %j', (query, found) => {
    expect(ids(matchingCards(cards, groups, query))).toEqual(found);
  });

  it('does not match a group the card is not in, nor an unknown group', () => {
    const stray = [{ ...cards[0]!, group: 'mix' }];
    expect(matchingCards(stray, groups, 'color adjustment')).toHaveLength(1);
    expect(matchingCards(stray, groups, 'time')).toEqual([]);
    expect(matchingCards(stray, groups, 'undefined')).toEqual([]);
  });
});

describe('cardsOfGroup', () => {
  it('keeps one group, or every card for All', () => {
    expect(ids(cardsOfGroup(cards, 'time'))).toEqual(['trails', 'echo']);
    expect(ids(cardsOfGroup(cards, ALL_GROUPS))).toEqual([
      'adjust',
      'trails',
      'echo',
    ]);
    expect(cardsOfGroup(cards, 'mask')).toEqual([]);
  });
});

describe('groupCounts', () => {
  it('counts the total first, then each group in order', () => {
    expect(groupCounts(cards, groups)).toEqual([
      { id: 'all', count: 3 },
      { id: 'color', count: 1 },
      { id: 'time', count: 2 },
    ]);
    expect(groupCounts([], groups)).toEqual([
      { id: 'all', count: 0 },
      { id: 'color', count: 0 },
      { id: 'time', count: 0 },
    ]);
  });
});

describe('a search by other names', () => {
  it('finds a card by one of its presets’ names, with words from both', () => {
    const glow: PickerCard = {
      id: 'glow',
      name: 'Glow',
      group: 'color',
      about: 'Bright parts shine',
      also: ['Soft Bloom', 'Bright Glow'],
    };
    expect(matchingCards([glow], groups, 'bloom')).toEqual([glow]);
    expect(matchingCards([glow], groups, 'soft glow')).toEqual([glow]);
    expect(matchingCards([glow], groups, 'tunnel')).toEqual([]);
  });

  it('holdsWords: every word, in any case, in any order', () => {
    expect(holdsWords('Soft Bloom', 'BLOOM soft')).toBe(true);
    expect(holdsWords('Soft Bloom', 'soft glow')).toBe(false);
    expect(holdsWords('Soft Bloom', '   ')).toBe(true);
  });
});

describe('a group kept apart from All', () => {
  const saved: PickerCard = {
    id: 'mine',
    name: 'Neon grid',
    group: 'saved',
    about: 'Shadertoy style',
  };
  const all = [...cards, saved];
  const withSaved = [...groups, { id: 'saved', name: 'Saved', apart: true }];

  it('leaves its cards out of All and of its count, and keeps them in its own', () => {
    expect(ids(cardsOfGroup(all, ALL_GROUPS, ['saved']))).toEqual([
      'adjust',
      'trails',
      'echo',
    ]);
    expect(ids(cardsOfGroup(all, 'saved', ['saved']))).toEqual(['mine']);
    expect(groupCounts(all, withSaved, ['saved'])).toEqual([
      { id: 'all', count: 3 },
      { id: 'color', count: 1 },
      { id: 'time', count: 2 },
      { id: 'saved', count: 1 },
    ]);
  });

  it('is apart until a search is typed', () => {
    expect(apartGroups(withSaved, '')).toEqual(['saved']);
    expect(apartGroups(withSaved, '  ')).toEqual(['saved']);
    expect(apartGroups(withSaved, 'neon')).toEqual([]);
  });

  it('keeps them in All when nothing is apart', () => {
    expect(ids(cardsOfGroup(all, ALL_GROUPS))).toContain('mine');
    expect(groupCounts(all, withSaved)[0]).toEqual({ id: 'all', count: 4 });
  });
});
