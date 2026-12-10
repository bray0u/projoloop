import { presetsOf, presetTarget, type Preset } from '../../domain/presets';
import { text } from '../../domain/strings';
import { ButtonGroup, type GroupAction } from '../ui/ButtonGroup';
import { holdsWords, type PickerCard } from '../ui/card-search';
import type { BelowRoom } from '../ui/CardPicker';
import { MineIcon } from '../ui/icons';
import { presetWords } from './preset-words';

export const presetKey = (preset: Preset): string =>
  `preset:${preset.mine ? 'mine' : 'built-in'}:${presetTarget(preset)}:${preset.name}`;

export function presetCard(preset: Preset, group: string): PickerCard {
  return {
    id: presetKey(preset),
    name: preset.name,
    group,
    about: presetWords(preset),
  };
}

export function listedPresets(
  presets: readonly Preset[],
  shown: boolean,
  query: string,
): Preset[] {
  if (shown) return [...presets];
  if (query.trim() === '') return [];
  return presets.filter((preset) => holdsWords(preset.name, query));
}

export function PresetSlabs({
  card,
  presets,
  shown,
  room,
  onChoose,
}: {
  card: PickerCard;
  presets: readonly Preset[];
  shown: boolean;
  room: BelowRoom;
  onChoose: (id: string) => void;
}) {
  const listed = listedPresets(presetsOf(card.id, presets), shown, room.query);
  if (listed.length === 0) return null;
  const item = (preset: Preset): GroupAction => ({
    id: presetKey(preset),
    label: preset.name,
    ...(preset.mine && {
      lead: { icon: <MineIcon />, tip: text('preset.mine') },
    }),
    onShow: () => {
      room.point(presetCard(preset, card.group));
    },
    onRun: () => {
      onChoose(presetKey(preset));
    },
  });
  const builtIn = listed.filter((preset) => !preset.mine).map(item);
  const mine = listed.filter((preset) => preset.mine).map(item);
  return (
    <div className="card-presets">
      {builtIn.length > 0 && (
        <ButtonGroup
          label={text('preset.slab', { effect: card.name })}
          items={builtIn}
          wraps
        />
      )}
      {mine.length > 0 && (
        <ButtonGroup
          label={text('preset.slab.mine', { effect: card.name })}
          items={mine}
          wraps
        />
      )}
    </div>
  );
}
