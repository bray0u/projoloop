export function declared(path: string, file: unknown): unknown {
  const found = (file as { default?: unknown }).default;
  if (!found) throw new Error(`${path} has no default export.`);
  return found;
}
