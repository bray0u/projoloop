import { useState } from 'react';
import {
  fittedOffset,
  OFFSET_RANGES,
  OFFSET_UNITS,
} from '../../../domain/definitions/link';
import {
  isLink,
  linkedLayers,
  type Layer,
  type LinkSource,
} from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import {
  linkOriginal,
  setLinkOffset,
  unlinkLayer,
} from '../../../domain/link-edits';
import { changeSourceEdit } from '../add-layer';
import { shadersFull } from '../shader-limit';
import { useShadersPerScene } from '../../app/shader-limit-store';
import { useDeleteConfirmation } from '../../app/DeleteConfirmation';
import { PictureSettings } from './PictureSettings';
import { ReactionScopeProvider } from './Reactions';
import type { Selection } from '../../app/session-store';
import { SourcePicker } from './SourcePicker';
import { SourceSettings } from './SourceSettings';
import { LinkIcon } from '../../ui/icons';
import { Button } from '../../ui/Button';
import { Select } from '../../ui/Select';
import { NumberField } from '../../ui/ValueField';
import type { Parts } from './parts';
import { Hint } from '../../ui/Hint';
import { useFirstFocus } from '../../app/first-focus';

function TimeOffset({
  source,
  name,
  store,
}: {
  source: LinkSource;
  name: string;
  store: ProjectStore;
}) {
  const { offset } = source.parameters;
  const range = OFFSET_RANGES[offset.unit];
  return (
    <>
      <div className="offset-row" data-tip={text('link.offset.hint', { name })}>
        <NumberField
          label={text('link.offset')}
          value={offset.value}
          range={range}
          problem={
            offset.unit === 'frames'
              ? text('link.offset.whole', {
                  min: String(range.min),
                  max: String(range.max),
                })
              : undefined
          }
          onCommit={(value) =>
            store.commit(setLinkOffset(source.id, { ...offset, value }))
          }
        />
        <Select
          label={text('link.offset.unit')}
          value={offset.unit}
          choices={OFFSET_UNITS.map((unit) => ({
            value: unit,
            name: text(`link.offset.unit.${unit}`),
          }))}
          onChange={(chosen) => {
            const unit = OFFSET_UNITS.find((entry) => entry === chosen);
            if (unit) {
              store.commit(
                setLinkOffset(source.id, fittedOffset(offset.value, unit)),
              );
            }
          }}
        />
      </div>
      {offset.value !== 0 && (
        <Hint className="note">{text('link.offset.cost')}</Hint>
      )}
    </>
  );
}

function LinkSettings({
  layer,
  original,
  store,
  onSelect,
}: {
  layer: Layer;
  original: Layer;
  store: ProjectStore;
  onSelect: (selection: Selection) => void;
}) {
  const { name } = original;
  return (
    <>
      <p className="sentence">{text('link.about', { name })}</p>
      <div className="link-actions">
        <Button
          onClick={() => {
            onSelect({ kind: 'layer', id: original.id });
          }}
        >
          {text('link.go', { name })}
        </Button>
        <Button onClick={() => store.commit(unlinkLayer(layer.id))}>
          {text('link.unlink')}
        </Button>
      </div>
      <Hint className="note">{text('link.unlink.hint')}</Hint>
      {isLink(layer.source) &&
        original.source.definitionId === 'media.video' && (
          <TimeOffset source={layer.source} name={name} store={store} />
        )}
    </>
  );
}

function LinkedNote({
  linked,
  onSelect,
}: {
  linked: readonly Layer[];
  onSelect: (selection: Selection) => void;
}) {
  if (linked.length === 0) return null;
  return (
    <p className="linked-note">
      <LinkIcon />
      <span>
        {linked.length === 1
          ? text('link.shown.one')
          : text('link.shown', { count: String(linked.length) })}
      </span>
      {linked.map((entry) => (
        <Button
          key={entry.id}
          tone="link"
          onClick={() => {
            onSelect({ kind: 'layer', id: entry.id });
          }}
        >
          {entry.name}
        </Button>
      ))}
    </p>
  );
}

function ChangeSource({
  layer,
  parts: { store, newId, media, scene },
}: {
  layer: Layer;
  parts: Parts;
}) {
  const [picking, setPicking] = useState(false);
  const confirmation = useDeleteConfirmation(store);
  const firstFocus = useFirstFocus('change-source');
  const limit = useShadersPerScene();
  return (
    <>
      {confirmation.dialog}
      <div className="tab-action">
        <Button
          ref={firstFocus}
          data-tip={text('source.change.about')}
          aria-expanded={picking}
          onClick={() => {
            setPicking(true);
          }}
        >
          {text('source.change')}
        </Button>
      </div>
      {picking && (
        <SourcePicker
          media={media}
          changing={layer.name}
          shadersFull={
            shadersFull(scene, limit) &&
            layer.source.definitionId !== 'generated.shader'
          }
          trialOf={(choice) => changeSourceEdit(choice, layer, newId)?.edit}
          onChoose={(choice) => {
            setPicking(false);
            const change = changeSourceEdit(choice, layer, newId);
            if (!change) return;
            confirmation.ask({
              doomed: change.doomed,
              title: text('delete.source.title'),
              confirm: text('delete.source.confirm'),
              run: () => store.commit(change.edit),
            });
          }}
          onCancel={() => {
            setPicking(false);
          }}
        />
      )}
    </>
  );
}

export function SourcePart({ layer, parts }: { layer: Layer; parts: Parts }) {
  const { scene, store, newId, project, media, runtime, onSelect } = parts;
  const { source } = layer;
  const original = linkOriginal(scene.layers, layer);
  return (
    <>
      <ChangeSource layer={layer} parts={parts} />
      <ReactionScopeProvider
        value={{ store, holderId: layer.id, owner: source.id, newId }}
      >
        <SourceSettings source={source} store={store} runtime={runtime} />
        <PictureSettings
          source={source}
          project={project}
          store={store}
          media={media}
          runtime={runtime}
        />
      </ReactionScopeProvider>
      {original && (
        <LinkSettings
          layer={layer}
          original={original}
          store={store}
          onSelect={onSelect}
        />
      )}
      <LinkedNote
        linked={linkedLayers(scene.layers, layer.id)}
        onSelect={onSelect}
      />
    </>
  );
}
