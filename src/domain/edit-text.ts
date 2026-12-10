import { settingsOf } from '../effects';
import { undoName } from '../effects/format';
import { labeledSetting, type EditLabel, type FixedLabel } from './edits';
import { labeledMaskSetting } from './mask-edits';
import { maskSettingsOf } from '../masks/format/registry';
import { text } from './strings';

export function editText(label: EditLabel): string {
  const masked = labeledMaskSetting(label);
  if (masked) {
    const setting = maskSettingsOf(masked.definitionId).find(
      (candidate) => candidate.key === masked.key,
    );
    return setting ? undoName(setting) : text('edit.mask.setting');
  }
  const named = labeledSetting(label);
  if (!named) return text(`edit.${label as FixedLabel}`);
  const setting = settingsOf(named.definitionId).find(
    (candidate) => candidate.key === named.key,
  );
  return setting ? undoName(setting) : text('edit.effect.setting');
}
