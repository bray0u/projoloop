export interface Frozen<Drivers> {
  key: string;
  drivers: Drivers;
}

export function nextFreeze<Drivers>(
  was: Frozen<Drivers> | undefined,
  held: string | undefined,
  now: () => Drivers,
): Frozen<Drivers> | undefined {
  if (held === undefined) return undefined;
  return was?.key === held ? was : { key: held, drivers: now() };
}
