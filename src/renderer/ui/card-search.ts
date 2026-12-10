export interface PickerCard {
  id: string;
  name: string;
  group: string;
  about: string;
  picture?: string;
  badge?: string;
  off?: boolean;
  also?: readonly string[];
}

export interface PickerGroup {
  id: string;
  name: string;
  apart?: boolean;
}

export const ALL_GROUPS = 'all';

export function holdsWords(text: string, query: string): boolean {
  const hay = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

export function matchingCards<Card extends PickerCard>(
  cards: readonly Card[],
  groups: readonly PickerGroup[],
  query: string,
): Card[] {
  const groupName = (id: string) =>
    groups.find((group) => group.id === id)?.name ?? '';
  return cards.filter((card) =>
    holdsWords(
      [card.name, groupName(card.group), card.about, ...(card.also ?? [])].join(
        ' ',
      ),
      query,
    ),
  );
}

export const apartGroups = (
  groups: readonly PickerGroup[],
  query: string,
): string[] =>
  query.trim() === ''
    ? groups.filter((group) => group.apart).map(({ id }) => id)
    : [];

const inAll = (card: PickerCard, apart: readonly string[]) =>
  !apart.includes(card.group);

export function cardsOfGroup<Card extends PickerCard>(
  cards: readonly Card[],
  group: string,
  apart: readonly string[] = [],
): Card[] {
  return cards.filter((card) =>
    group === ALL_GROUPS ? inAll(card, apart) : card.group === group,
  );
}

export function groupCounts(
  cards: readonly PickerCard[],
  groups: readonly PickerGroup[],
  apart: readonly string[] = [],
): { id: string; count: number }[] {
  return [
    {
      id: ALL_GROUPS,
      count: cards.filter((card) => inAll(card, apart)).length,
    },
    ...groups.map(({ id }) => ({
      id,
      count: cards.filter((card) => card.group === id).length,
    })),
  ];
}
