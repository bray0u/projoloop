export const CARD_DESCRIPTION_MAX_WORDS = 8;

const NAMES_ITS_KIND = /^The (mask|effect)/;

export function descriptionProblems(
  description: string,
  maxWords?: number,
): string[] {
  const kind = NAMES_ITS_KIND.exec(description);
  const words = description
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
  return [
    ...(kind
      ? [
          `Its description opens with "${kind[0]}": the card already says what it is.`,
        ]
      : []),
    ...(description.endsWith('.')
      ? ['Its description ends with a period: write a fragment.']
      : []),
    ...(maxWords !== undefined && words > maxWords
      ? [
          `Its description has ${String(words)} words: ${String(maxWords)} at most.`,
        ]
      : []),
  ];
}
