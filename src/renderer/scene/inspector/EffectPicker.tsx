import { useStore } from 'zustand';
import type { Edit } from '../../../domain/edits';
import { presetsOf, presetTarget, type Preset } from '../../../domain/presets';
import type { Effect, Layer } from '../../../domain/project';
import { text } from '../../../domain/strings';
import { EFFECT_FAMILIES, effectName } from '../../../effects';
import { POOL } from '../../../effects/emitter';
import type { EffectFile } from '../../../effects/format';
import { keptBytes } from '../../../runtime/history-plan';
import { memoryText } from './EffectSettings';
import { CardPicker } from '../../ui/CardPicker';
import type { PickerCard } from '../../ui/card-search';
import { Dialog } from '../../ui/Dialog';
import { useTrialPreview } from '../trial-preview';
import { usePresets } from '../../presets/presets-store';
import { PresetSlabs, presetKey } from '../../presets/PresetSlabs';
import { ShowPresets } from '../../presets/ShowPresets';

export interface EffectPickerProps {
  layer: Pick<Layer, 'name' | 'effects'>;
  extent: { width: number; height: number };
  trialOf?:
    ((definitionId: string, values?: Effect['parameters']) => Edit) | undefined;
  onChoose: (definitionId: string, values?: Effect['parameters']) => void;
  onCancel: () => void;
}

export function landingText(layer: Pick<Layer, 'name' | 'effects'>): string {
  const last = layer.effects.at(-1);
  return last
    ? text('effect.picker.after', {
        layer: layer.name,
        effect: effectName(last.definitionId),
      })
    : text('effect.picker.first', { layer: layer.name });
}

export function effectCard(
  effect: EffectFile,
  extent: { width: number; height: number },
): PickerCard {
  return {
    id: effect.id,
    name: effect.name,
    group: effect.family,
    about: effect.about,
    picture: effect.picture,
    ...(effect.kind !== 'plain' && {
      badge: text(
        effect.kind === 'emitter'
          ? 'effect.picker.pool'
          : 'effect.picker.memory',
        {
          count: POOL.toLocaleString('en-US'),
          memory: memoryText(keptBytes(effect.id, extent)),
        },
      ),
    }),
  };
}

function choicesOf(presets: readonly Preset[]) {
  const byKey = new Map(presets.map((preset) => [presetKey(preset), preset]));
  return (id: string): { effect: string; values?: Effect['parameters'] } => {
    const preset = byKey.get(id);
    return preset
      ? { effect: presetTarget(preset), values: preset.values }
      : { effect: id };
  };
}

export function EffectPicker({
  layer,
  extent,
  trialOf,
  onChoose,
  onCancel,
}: EffectPickerProps) {
  const services = usePresets();
  const presets = useStore(services.all);
  const shown = useStore(services.shown);
  const choice = choicesOf(presets);
  const preview = useTrialPreview(
    trialOf &&
      ((id) => {
        const { effect, values } = choice(id);
        return trialOf(effect, values);
      }),
  );
  return (
    <Dialog
      title={text('effect.picker.title')}
      className="effect-picker"
      onClose={onCancel}
      subtitle={landingText(layer)}
    >
      <CardPicker
        cards={EFFECT_FAMILIES.flatMap(({ effects }) =>
          effects.map((effect) => ({
            ...effectCard(effect, extent),
            also: presetsOf(effect.id, presets).map(({ name }) => name),
          })),
        )}
        groups={EFFECT_FAMILIES.map(({ family, name }) => ({
          id: family,
          name,
        }))}
        text={{
          search: text('effect.picker.search'),
          placeholder: text('effect.picker.placeholder'),
          groups: text('effect.picker.groups'),
          all: text('picker.all'),
          none: (query) => text('effect.picker.none', { query }),
          clear: text('picker.clear'),
          foot: text('effect.picker.intro'),
          enter: text('effect.picker.enter'),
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
            onChoose={(id) => {
              const { effect, values } = choice(id);
              onChoose(effect, values);
            }}
          />
        )}
        onChoose={(id) => {
          const { effect, values } = choice(id);
          onChoose(effect, values);
        }}
      />
    </Dialog>
  );
}
