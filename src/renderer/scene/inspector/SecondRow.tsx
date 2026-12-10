import { useStore } from 'zustand';
import { setEffectSecond } from '../../../domain/effect-edits';
import { setMaskSecond } from '../../../domain/mask-edits';
import type {
  Effect,
  Layer,
  LayerId,
  Mask,
  Project,
  Scene,
} from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { loopOf } from '../../../domain/second-pictures';
import { text } from '../../../domain/strings';
import { WarningIcon } from '../../ui/icons';
import type { SelectChoice } from '../../ui/Select';
import { ListField } from '../../ui/SelectField';

interface Place {
  scene: Scene;
  holder: LayerId | undefined;
}

function effectPlace(project: Project, id: Effect['id']): Place | undefined {
  for (const scene of project.scenes) {
    if (scene.effects.some((effect) => effect.id === id)) {
      return { scene, holder: undefined };
    }
    const layer = scene.layers.find((entry) =>
      entry.effects.some((effect) => effect.id === id),
    );
    if (layer) return { scene, holder: layer.id };
  }
  return undefined;
}

const hasMask = (masks: readonly Mask[], id: Mask['id']) =>
  masks.some((mask) => mask.id === id);

function maskPlace(project: Project, id: Mask['id']): Place | undefined {
  for (const scene of project.scenes) {
    if (scene.effects.some((effect) => hasMask(effect.masks, id))) {
      return { scene, holder: undefined };
    }
    const layer = scene.layers.find(
      (entry) =>
        hasMask(entry.masks, id) ||
        entry.effects.some((effect) => hasMask(effect.masks, id)),
    );
    if (layer) return { scene, holder: layer.id };
  }
  return undefined;
}

export function secondChoices(
  layers: readonly Layer[],
  holder: LayerId | undefined,
): SelectChoice[] {
  const name = (id: LayerId) =>
    layers.find((layer) => layer.id === id)?.name ?? '';
  return layers
    .toReversed()
    .filter((layer) => layer.id !== holder)
    .map((layer) => {
      const loop = loopOf(layers, holder, layer.id);
      return {
        value: layer.id,
        name: layer.name,
        disabled: loop !== undefined,
        tip: loop && text('second.loop', { path: loop.map(name).join(' → ') }),
      };
    });
}

type Words = 'second' | 'sprite' | 'mask.layer';

function usePlace(
  store: ProjectStore,
  find: (project: Project) => Place | undefined,
): Place | undefined {
  const scene = useStore(store, (state) => find(state.project)?.scene);
  const holder = useStore(store, (state) => find(state.project)?.holder);
  return scene && { scene, holder };
}

function LayerList({
  place,
  value,
  words,
  onChange,
}: {
  place: Place | undefined;
  value: LayerId | undefined;
  words: Words;
  onChange: (layer: LayerId | undefined) => void;
}) {
  if (!place) return null;
  const missing = text(`${words}.missing`);
  return (
    <ListField
      label={text(`${words}.label`)}
      value={value ?? ''}
      first={{ name: text('second.none') }}
      choices={secondChoices(place.scene.layers, place.holder)}
      onChange={(chosen) => {
        onChange(chosen === '' ? undefined : (chosen as LayerId));
      }}
      actions={
        value === undefined && (
          <span
            role="img"
            className="second-missing"
            aria-label={missing}
            data-tip={missing}
          >
            <WarningIcon />
          </span>
        )
      }
    />
  );
}

export function SecondRow({
  effect,
  store,
  words = 'second',
}: {
  effect: Effect;
  store: ProjectStore;
  words?: 'second' | 'sprite';
}) {
  const place = usePlace(store, (project) => effectPlace(project, effect.id));
  return (
    <LayerList
      place={place}
      value={effect.second}
      words={words}
      onChange={(layer) => {
        store.commit(setEffectSecond(effect, layer));
      }}
    />
  );
}

export function MaskLayerRow({
  mask,
  store,
}: {
  mask: Mask;
  store: ProjectStore;
}) {
  const place = usePlace(store, (project) => maskPlace(project, mask.id));
  return (
    <LayerList
      place={place}
      value={mask.second}
      words="mask.layer"
      onChange={(layer) => {
        store.commit(setMaskSecond(mask.id, layer));
      }}
    />
  );
}
