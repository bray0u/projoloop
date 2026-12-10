import { describe, expect, it } from 'vitest';
import { editText } from './edit-text';
import { labeledSetting, settingLabel } from './edits';

describe('the name of an edit', () => {
  it('is its text in the string catalog', () => {
    expect(editText('layer.add')).toBe('Add layer');
    expect(editText('effect.bypass.on')).toBe('Bypass effect');
  });

  it("is the Undo name of an effect file's setting", () => {
    expect(editText(settingLabel('time.freeze', 'frozen'))).toBe(
      'Freeze or release',
    );
    expect(editText(settingLabel('color.adjustment', 'gamma'))).toBe(
      'Change gamma',
    );
  });

  it.each([
    settingLabel('color.plasma', 'gamma'),
    settingLabel('color.adjustment', 'hue'),
  ])(
    'is a plain name for %s, a setting this version does not have',
    (label) => {
      expect(editText(label)).toBe('Change effect setting');
    },
  );
});

describe('the label of an effect setting change', () => {
  it('names the definition and the setting', () => {
    expect(settingLabel('time.echo', 'drift-x')).toBe(
      'effect.setting/time.echo/drift-x',
    );
    expect(labeledSetting('effect.setting/time.echo/drift-x')).toEqual({
      definitionId: 'time.echo',
      key: 'drift-x',
    });
  });

  it('is not the label of any other edit', () => {
    expect(labeledSetting('effect.add')).toBeUndefined();
    expect(labeledSetting('layer.effect.setting/x/y')).toBeUndefined();
  });

  it('names nothing when it is cut short', () => {
    expect(labeledSetting('effect.setting/')).toEqual({
      definitionId: '',
      key: '',
    });
  });
});
