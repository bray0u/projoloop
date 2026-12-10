import { useState } from 'react';
import { BLEND_MODES, type BlendMode } from '../../../domain/blend';
import { LAYER_DEFAULTS, setLayerSetting } from '../../../domain/edits';
import { FITS, type Layer } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { UNIT_RANGE } from '../../../domain/values';
import { BoundSwitch } from '../../bindings/Bindings';
import { useDeleteConfirmation } from '../../app/DeleteConfirmation';
import { layerFace } from '../LayersPanel';
import { MaskList } from './MaskSettings';
import { nameFormat } from '../../ui/field-formats';
import { isPicture } from './PictureSettings';
import { ReactionScopeProvider, ReactiveField } from './Reactions';
import { TimelineButton } from '../../timeline/TimelineLink';
import { LayerIcon, MaskIcon } from '../../ui/icons';
import { ListField, SelectField } from '../../ui/SelectField';
import { ValueField } from '../../ui/ValueField';
import type { Parts, Target } from './parts';
import { costTab, Section, Tabbed, timelineTab } from './InspectorFrame';
import { layerActions } from './head-actions';
import { layerDeletion } from './deletions';
import { SourcePart } from './SourcePart';
import { BlendPicker } from './BlendPicker';
import { BlendArt } from './BlendArt';
import { THUMB_SIZE } from './blend-pictures';
import { OrderedRows, type SettingFacts } from './row-order';

const layerFacts = (
  layer: Layer,
  key: keyof typeof LAYER_DEFAULTS,
  store: ProjectStore,
): SettingFacts => ({
  owner: layer.id,
  key,
  value: layer[key],
  fallback: LAYER_DEFAULTS[key],
  reset: () => {
    store.commit(setLayerSetting(layer.id, key, LAYER_DEFAULTS[key]));
  },
});

const blendChoice = (mode: BlendMode) => ({
  value: mode,
  name: text(`blend.${mode}`),
  picture: <BlendArt mode={mode} size={THUMB_SIZE} className="blend-thumb" />,
});

function BlendRow({ layer, store }: { layer: Layer; store: ProjectStore }) {
  const [picking, setPicking] = useState(false);
  const set = (picked: string) => {
    const mode = BLEND_MODES.find((entry) => entry === picked);
    if (mode !== undefined && mode !== layer.blend)
      store.commit(setLayerSetting(layer.id, 'blend', mode));
  };
  return (
    <>
      <ListField
        label={text('layer.blend')}
        value={layer.blend}
        choices={BLEND_MODES.map((mode) =>
          mode === layer.blend
            ? blendChoice(mode)
            : { value: mode, name: text(`blend.${mode}`) },
        )}
        onChange={set}
        picker={() => {
          setPicking(true);
        }}
        actions={
          <TimelineButton
            owner={layer.id}
            setting="blend"
            label={text('layer.blend')}
          />
        }
      />
      {picking && (
        <BlendPicker
          layer={layer.name}
          current={layer.blend}
          trialOf={(mode) => setLayerSetting(layer.id, 'blend', mode)}
          onChoose={(mode) => {
            setPicking(false);
            set(mode);
          }}
          onCancel={() => {
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

function LayerSettings({
  layer,
  store,
}: {
  layer: Layer;
  store: ProjectStore;
}) {
  const name = (
    <ValueField
      label={text('layer.name')}
      value={layer.name}
      format={nameFormat}
      problem={text('field.name')}
      onCommit={(typed) =>
        store.commit(setLayerSetting(layer.id, 'name', typed))
      }
    />
  );
  const opacity = (
    <ReactiveField
      setting="opacity"
      label={text('layer.opacity')}
      value={layer.opacity}
      range={UNIT_RANGE}
      scale={100}
      onCommit={(opacity, gesture) =>
        store.commit(setLayerSetting(layer.id, 'opacity', opacity), gesture)
      }
    />
  );
  const fit = (
    <SelectField
      label={text('layer.fit')}
      value={layer.fit}
      choices={FITS}
      name={(fit) => text(`fit.${fit}`)}
      onChange={(fit) => {
        store.commit(setLayerSetting(layer.id, 'fit', fit));
      }}
      actions={
        <TimelineButton
          owner={layer.id}
          setting="fit"
          label={text('layer.fit')}
        />
      }
    />
  );
  const blend = <BlendRow layer={layer} store={store} />;
  const visible = (
    <BoundSwitch
      label={text('layer.visible')}
      checked={layer.visible}
      onChange={(checked) => {
        store.commit(setLayerSetting(layer.id, 'visible', checked));
      }}
      target={{ kind: 'visibility', layer: layer.id }}
      actions={
        <TimelineButton
          owner={layer.id}
          setting="visible"
          label={text('layer.visible')}
        />
      }
    />
  );
  return (
    <OrderedRows
      rows={[
        { id: 'name', node: name },
        {
          id: 'opacity',
          facts: layerFacts(layer, 'opacity', store),
          node: opacity,
        },
        ...(isPicture(layer.source)
          ? [{ id: 'fit', facts: layerFacts(layer, 'fit', store), node: fit }]
          : []),
        { id: 'blend', facts: layerFacts(layer, 'blend', store), node: blend },
        {
          id: 'visible',
          facts: layerFacts(layer, 'visible', store),
          node: visible,
        },
      ]}
    />
  );
}

export function LayerPart({
  target: { layer },
  parts,
}: {
  target: Target & { kind: 'layer' };
  parts: Parts;
}) {
  const { scene, store, newId, onDuplicateLayer, onDuplicateLinked } = parts;
  const confirmation = useDeleteConfirmation(store);
  const { Icon } = layerFace(scene.layers, layer);
  const masked = layer.masks.length > 0;
  const menu = {
    label: text('layer.actions'),
    items: layerActions(layer, {
      duplicate: () => {
        onDuplicateLayer(layer);
      },
      duplicateLinked: () => {
        onDuplicateLinked(layer);
      },
      remove: confirmation.deletion(layerDeletion(store, layer)),
    }),
  };
  const settings = () => (
    <Section>
      <ReactionScopeProvider
        value={{ store, holderId: layer.id, owner: layer.id, newId }}
      >
        <LayerSettings layer={layer} store={store} />
      </ReactionScopeProvider>
    </Section>
  );
  return (
    <>
      {confirmation.dialog}
      <Tabbed
        holder={layer}
        title={layer.name}
        menu={menu}
        parts={parts}
        tabs={[
          { id: 'layer', icon: <LayerIcon />, content: settings },
          {
            id: 'source',
            icon: <Icon />,
            title: text('scene.source', {
              name: text(`source.${layer.source.definitionId}`),
            }),
            content: () => (
              <Section legend={layer.source.definitionId !== 'generated.text'}>
                <SourcePart layer={layer} parts={parts} />
              </Section>
            ),
          },
          {
            id: 'mask',
            icon: <MaskIcon />,
            title: masked ? text('mask.masked') : undefined,
            set: masked,
            content: () => (
              <Section>
                <MaskList
                  owner={layer.id}
                  target={layer.name}
                  masks={layer.masks}
                  holderId={layer.id}
                  store={store}
                  newId={newId}
                  showMask={parts.maskView}
                />
              </Section>
            ),
          },
          ...timelineTab(parts, { kind: 'layer', id: layer.id }),
          ...costTab(parts, layer.id),
        ]}
      />
    </>
  );
}
