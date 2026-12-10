import {
  BLEND_KINDS,
  BLEND_MODES,
  type BlendMode,
} from '../../../domain/blend';
import type { Edit } from '../../../domain/edits';
import { text } from '../../../domain/strings';
import { CardPicker } from '../../ui/CardPicker';
import type { PickerCard } from '../../ui/card-search';
import { Dialog } from '../../ui/Dialog';
import { useTrialPreview } from '../trial-preview';
import { BlendArt } from './BlendArt';
import { CARD_SIZE } from './blend-pictures';

const blendCard = (mode: BlendMode, kind: string): PickerCard => ({
  id: mode,
  name: text(`blend.${mode}`),
  group: kind,
  about: text(`blend.${mode}.about`),
});

const modeOf = (id: string) => BLEND_MODES.find((mode) => mode === id);

export interface BlendPickerProps {
  layer: string;
  current: BlendMode;
  trialOf?: ((mode: BlendMode) => Edit) | undefined;
  onChoose: (mode: BlendMode) => void;
  onCancel: () => void;
}

export function BlendPicker({
  layer,
  current,
  trialOf,
  onChoose,
  onCancel,
}: BlendPickerProps) {
  const preview = useTrialPreview(
    trialOf &&
      ((id) => {
        const mode = modeOf(id);
        return mode && trialOf(mode);
      }),
  );
  return (
    <Dialog
      title={text('blend.picker.title', { name: layer })}
      className="blend-picker"
      onClose={onCancel}
    >
      <CardPicker
        cards={BLEND_KINDS.flatMap(({ id, modes }) =>
          modes.map((mode) => blendCard(mode, id)),
        )}
        groups={BLEND_KINDS.map(({ id }) => ({
          id,
          name: text(`blend.kind.${id}`),
        }))}
        text={{
          search: text('blend.picker.search'),
          placeholder: text('blend.picker.placeholder'),
          groups: text('blend.picker.groups'),
          all: text('picker.all'),
          none: (query) => text('blend.picker.none', { query }),
          clear: text('picker.clear'),
          foot: text('blend.picker.intro', { name: layer }),
          enter: text('blend.picker.enter'),
          escape: text('picker.escape'),
        }}
        current={current}
        artOf={({ id }) => {
          const mode = modeOf(id);
          return (
            mode && (
              <BlendArt mode={mode} size={CARD_SIZE} className="blend-art" />
            )
          );
        }}
        preview={preview}
        onChoose={(id) => {
          const mode = modeOf(id);
          if (mode !== undefined) onChoose(mode);
        }}
      />
    </Dialog>
  );
}
