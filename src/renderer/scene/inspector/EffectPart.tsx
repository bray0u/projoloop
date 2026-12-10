import { resetEffect } from '../../../domain/effect-edits';
import { effectName } from '../../../domain/effects';
import { isScene } from '../../../domain/project';
import { text } from '../../../domain/strings';
import { useDeleteConfirmation } from '../../app/DeleteConfirmation';
import { EffectSettings } from './EffectSettings';
import { PresetRow } from '../../presets/PresetRow';
import { MaskList } from './MaskSettings';
import { ReactionScopeProvider } from './Reactions';
import { EffectIcon, MaskIcon } from '../../ui/icons';
import type { Parts, Target } from './parts';
import { costTab, Section, Tabbed, timelineTab } from './InspectorFrame';
import { effectActions } from './head-actions';
import { effectDeletion } from './deletions';

export function EffectPart({
  target: { holder, effect },
  parts,
}: {
  target: Target & { kind: 'effect' };
  parts: Parts;
}) {
  const { store, newId, renders, extent } = parts;
  const name = effectName(effect.definitionId);
  const inScene = isScene(holder);
  const confirmation = useDeleteConfirmation(store);
  const menu = {
    label: text('effect.actions'),
    items: effectActions(holder.effects, effect, {
      duplicate: () => {
        parts.onDuplicate(effect);
      },
      reset: () => store.commit(resetEffect(effect.id)),
      resetHistory: () => {
        parts.onResetHistory(effect.id);
      },
      remove: confirmation.deletion(effectDeletion(store, effect)),
    }),
  };
  const settings = () => (
    <Section>
      <ReactionScopeProvider
        value={{ store, holderId: holder.id, owner: effect.id, newId }}
      >
        <PresetRow effect={effect} store={store} />
        <EffectSettings
          effect={effect}
          store={store}
          history={{ extent, renders }}
        />
      </ReactionScopeProvider>
    </Section>
  );
  const masked = effect.masks.length > 0;
  const mask = () => (
    <Section>
      <MaskList
        owner={effect.id}
        target={effectName(effect.definitionId)}
        masks={effect.masks}
        holderId={holder.id}
        store={store}
        newId={newId}
        showMask={parts.maskView}
      />
    </Section>
  );
  return (
    <>
      {confirmation.dialog}
      <Tabbed
        holder={holder}
        title={
          inScene ? text('inspector.scene.effect', { effect: name }) : name
        }
        menu={menu}
        parts={parts}
        tabs={[
          { id: 'effect', icon: <EffectIcon />, content: settings },
          {
            id: 'mask',
            icon: <MaskIcon />,
            title: masked ? text('mask.masked') : undefined,
            set: masked,
            content: mask,
          },
          ...timelineTab(
            parts,
            inScene
              ? { kind: 'scene-effect', id: effect.id, sceneId: holder.id }
              : { kind: 'effect', id: effect.id, layerId: holder.id },
          ),
          ...costTab(parts, effect.id),
        ]}
      />
    </>
  );
}
