export const testId = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function sequentialIds(after = 0): () => string {
  let count = after;
  return () => {
    count++;
    return testId(count);
  };
}
