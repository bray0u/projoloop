import { useStore } from 'zustand';
import type { Edit } from '../../../domain/edits';
import type { MaskOwner } from '../../../domain/mask-edits';
import type { MaskLook } from '../../../domain/masks';
import { isMaskPreset, presetsOf, type Preset } from '../../../domain/presets';
import { text } from '../../../domain/strings';
import { MASK_FAMILIES, type MaskFile } from '../../../masks/format';
import { MASKS } from '../../../masks/format/registry';
import { usePresets } from '../../presets/presets-store';
import { PresetSlabs, presetKey } from '../../presets/PresetSlabs';
import { ShowPresets } from '../../presets/ShowPresets';
import { CardPicker } from '../../ui/CardPicker';
import type { PickerCard } from '../../ui/card-search';
import { Dialog } from '../../ui/Dialog';
import { useTrialPreview } from '../trial-preview';

export interface MaskPickerProps {
  target: string;
  trial?:
    | { of: (definitionId: string, look?: MaskLook) => Edit; owner: MaskOwner }
    | undefined;
  onChoose: (definitionId: string, look?: MaskLook) => void;
  onCancel: () => void;
}

export function maskCard(mask: MaskFile): PickerCard {
  return {
    id: mask.id,
    name: mask.name,
    group: mask.family,
    about: mask.about,
    picture: mask.picture,
  };
}

function choicesOf(presets: readonly Preset[]) {
  const byKey = new Map(presets.map((preset) => [presetKey(preset), preset]));
  return (id: string): { kind: string; look?: MaskLook } => {
    const preset = byKey.get(id);
    return preset && isMaskPreset(preset)
      ? { kind: preset.mask, look: preset }
      : { kind: id };
  };
}

export function MaskPicker({
  target,
  trial,
  onChoose,
  onCancel,
}: MaskPickerProps) {
  const services = usePresets();
  const presets = useStore(services.all);
  const shown = useStore(services.shown);
  const choice = choicesOf(presets);
  const choose = (id: string) => {
    const { kind, look } = choice(id);
    onChoose(kind, look);
  };
  const preview = useTrialPreview(
    trial &&
      ((id) => {
        const { kind, look } = choice(id);
        return trial.of(kind, look);
      }),
    trial?.owner,
  );
  const families = MASK_FAMILIES.map(({ id, name }) => ({
    id,
    name,
    masks: MASKS.filter((mask) => mask.family === id),
  })).filter(({ masks }) => masks.length > 0);
  return (
    <Dialog
      title={text('mask.add')}
      className="effect-picker"
      onClose={onCancel}
      subtitle={text('mask.picker.to', { name: target })}
    >
      <CardPicker
        cards={families.flatMap(({ masks }) =>
          masks.map((mask) => ({
            ...maskCard(mask),
            also: presetsOf(mask.id, presets).map(({ name }) => name),
          })),
        )}
        groups={families}
        text={{
          search: text('mask.picker.search'),
          placeholder: text('mask.picker.placeholder'),
          groups: text('mask.picker.groups'),
          all: text('picker.all'),
          none: (query) => text('mask.picker.none', { query }),
          clear: text('picker.clear'),
          foot: text('mask.picker.intro'),
          enter: text('mask.picker.enter'),
          escape: text('picker.escape'),
        }}
        preview={preview}
        tools={<ShowPresets />}
        below={(card, room) => (
          <PresetSlabs
            card={card}
            presets={presets}
            shown={shown}
            room={room}
            onChoose={choose}
          />
        )}
        onChoose={choose}
      />
    </Dialog>
  );
}
