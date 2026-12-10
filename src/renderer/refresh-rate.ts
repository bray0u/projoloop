export const MEASURED_FRAMES = 31;

export function refreshRate(times: readonly number[]): number | undefined {
  const first = times[0];
  const last = times.at(-1);
  if (times.length < MEASURED_FRAMES || first === undefined) return undefined;
  if (last === undefined || last <= first) return undefined;
  return Math.round(((times.length - 1) * 1000) / (last - first));
}
