import { presetFileName } from '../../domain/presets';
import { text } from '../../domain/strings';

interface Named {
  name: string;
  mine: boolean;
}

export const sameName = (a: string, b: string): boolean =>
  presetFileName(a.trim()).toLowerCase() ===
  presetFileName(b.trim()).toLowerCase();

export function takenBy<Kept extends Named>(
  presets: readonly Kept[],
  name: string,
  from?: string,
): Kept | undefined {
  if (from !== undefined && sameName(name, from)) return undefined;
  return presets.find((preset) => preset.mine && sameName(preset.name, name));
}

export function newName(effectName: string, presets: readonly Named[]): string {
  const named = (count: number) =>
    text('preset.new', { effect: effectName, count: String(count) });
  let count = 1;
  while (takenBy(presets, named(count))) count += 1;
  return named(count);
}
