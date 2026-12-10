export function settings(
  effect: { parameters: object } | undefined,
): Record<string, unknown> {
  return { ...effect?.parameters };
}
