export function withEntry<Value>(
  record: Readonly<Record<string, Value>>,
  key: string,
  value: Value | null | undefined,
): Record<string, Value> {
  const others = Object.entries(record).filter(([id]) => id !== key);
  return Object.fromEntries(
    value === null || value === undefined ? others : [...others, [key, value]],
  );
}
