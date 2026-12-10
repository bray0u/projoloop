export type Ask = <Made>(make: () => Promise<Made>) => Made;

export async function builtTogether<Built>(
  build: (ask: Ask) => Built,
): Promise<Built> {
  const asked: Promise<unknown>[] = [];
  build((make) => {
    asked.push(make());
    return undefined as never;
  });
  const made = await Promise.all(asked);
  let next = 0;
  const built = build(() => made[next++] as never);
  if (next !== made.length) {
    throw new Error(
      `build asked ${String(made.length)} parts, then ${String(next)}: it must ask the same both times.`,
    );
  }
  return built;
}
