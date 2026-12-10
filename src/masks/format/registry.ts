import { declared } from '../../effects/declared';
import { FILES } from './files';
import type { MaskFile, MaskSetting } from './index';

export function masksIn(files: Readonly<Record<string, unknown>>): MaskFile[] {
  return Object.entries(files)
    .map(([path, file]) => declared(path, file) as MaskFile)
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
}

export const MASKS: readonly MaskFile[] = masksIn(FILES);

const BY_ID: ReadonlyMap<string, MaskFile> = new Map(
  MASKS.map((mask) => [mask.id, mask]),
);

export function maskFile(id: string): MaskFile | undefined {
  return BY_ID.get(id);
}

export function maskSettingsOf(id: string): readonly MaskSetting[] {
  return maskFile(id)?.settings ?? [];
}

export function maskName(id: string): string {
  return maskFile(id)?.name ?? id;
}
