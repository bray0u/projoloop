import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type {
  ChooseMediaResult,
  MediaApi,
  MediaFamily,
} from '../../../domain/bridge';
import type { Media } from '../../../domain/definitions/media';
import type { Edit } from '../../../domain/edits';
import { SHADER_DEFINITION_ID } from '../../../domain/definitions/shader';
import { useShadersPerScene } from '../../app/shader-limit-store';
import {
  GENERATED_SOURCES,
  type GeneratedSourceId,
} from '../../../domain/sources';
import {
  shaderPresetLine,
  type ShaderPreset,
  type ShaderPresetBody,
} from '../../../domain/shader-presets';
import { text } from '../../../domain/strings';
import { usePresets } from '../../presets/presets-store';
import {
  CardLink,
  CardPicker,
  type CardPickerProps,
} from '../../ui/CardPicker';
import type { PickerCard } from '../../ui/card-search';
import { Dialog } from '../../ui/Dialog';
import { useTrialPreview } from '../trial-preview';
import { MediaReview } from './MediaReview';
import { shaderPresetKey } from './ShaderPresetRow';

export type SourceChoice =
  | { kind: 'generated'; definitionId: GeneratedSourceId }
  | { kind: 'media'; family: MediaFamily; media: Media[] }
  | { kind: 'camera' }
  | { kind: 'screen' }
  | { kind: 'shader-preset'; shader: ShaderPresetBody };

export interface SourcePickerProps {
  media: Pick<MediaApi, 'chooseMedia' | 'addMedia'>;
  changing?: string;
  shadersFull?: boolean;
  trialOf?: ((choice: SourceChoice) => Edit | undefined) | undefined;
  onChoose: (choice: SourceChoice) => void;
  onCancel: () => void;
}

const MEDIA_CARDS = {
  file: 'files',
  folder: 'folder',
  sequence: 'sequence',
} as const satisfies Record<string, MediaFamily>;
const MEDIA_FAMILIES = Object.keys(MEDIA_CARDS) as (keyof typeof MEDIA_CARDS)[];
const CAMERA = 'camera';
const SCREEN = 'screen';

const GROUPS = [
  { id: 'media', name: text('picker.media') },
  { id: 'capture', name: text('picker.capture') },
  { id: 'generated', name: text('picker.generated') },
];

export const SOURCE_CARDS: readonly PickerCard[] = [
  ...MEDIA_FAMILIES.map((family) => ({
    id: family,
    name: text(`picker.${family}`),
    group: 'media',
    about: text(`picker.${family}.about`),
  })),
  {
    id: CAMERA,
    name: text('picker.camera'),
    group: 'capture',
    about: text('picker.camera.about'),
  },
  {
    id: SCREEN,
    name: text('picker.screen'),
    group: 'capture',
    about: text('picker.screen.about'),
  },
  ...GENERATED_SOURCES.map((definitionId) => ({
    id: definitionId,
    name: text(`source.${definitionId}`),
    group: 'generated',
    about: text(`source.${definitionId}.about`),
  })),
];

const SAVED = 'saved';
const SAVED_GROUP = { id: SAVED, name: text('shader.saved'), apart: true };

const savedCard = (
  preset: ShaderPreset,
  still: string | undefined,
): PickerCard => ({
  id: shaderPresetKey(preset),
  name: preset.name,
  group: SAVED,
  about: shaderPresetLine(preset.shader),
  ...(still === undefined
    ? {}
    : { picture: `center / cover no-repeat url("${still}")` }),
});

function cardsFor(
  full: boolean,
  limit: number,
  saved: readonly PickerCard[],
): readonly PickerCard[] {
  const all = [...SOURCE_CARDS, ...saved];
  if (!full) return all;
  return all.map((card) =>
    card.id === SHADER_DEFINITION_ID || card.group === SAVED
      ? {
          ...card,
          off: true,
          about: text('shader.limit', { count: String(limit) }),
        }
      : card,
  );
}

function useSavedShaders() {
  const { shaders } = usePresets();
  const presets = useStore(shaders.all);
  const stills = useStore(shaders.stills);
  useEffect(() => {
    shaders.loadStills();
  }, [shaders]);
  const choiceOf = (id: string): SourceChoice | undefined => {
    const preset = presets.find((entry) => shaderPresetKey(entry) === id);
    return preset && { kind: 'shader-preset', shader: preset.shader };
  };
  return {
    cards: presets.map((preset) => savedCard(preset, stills.get(preset.name))),
    choiceOf,
  };
}

function useSavedPreview(
  trialOf: SourcePickerProps['trialOf'],
  choiceOf: (id: string) => SourceChoice | undefined,
  any: boolean,
) {
  const preview = useTrialPreview(
    trialOf && any
      ? (id) => {
          const choice = choiceOf(id);
          return choice && trialOf(choice);
        }
      : undefined,
  );
  return (
    preview && {
      ...preview,
      side: (card: PickerCard | undefined) =>
        card?.group === SAVED ? preview.side(card) : null,
    }
  );
}

function cardChoice(
  id: string,
):
  | { media: MediaFamily }
  | Extract<SourceChoice, { kind: 'camera' | 'screen' | 'generated' }> {
  const card = MEDIA_FAMILIES.find((entry) => entry === id);
  if (card) return { media: MEDIA_CARDS[card] };
  if (id === SCREEN) return { kind: 'screen' };
  const definitionId = GENERATED_SOURCES.find((entry) => entry === id);
  return definitionId
    ? { kind: 'generated', definitionId }
    : { kind: 'camera' };
}

type Chosen = Extract<ChooseMediaResult, { kind: 'chosen' }>;

export function addedFamily(chosen: MediaFamily, added: readonly Media[]) {
  const [only, ...rest] = added;
  return chosen === 'files' && only && rest.length === 0 ? only.kind : chosen;
}

function savedLink(count: number): CardPickerProps['below'] {
  if (count === 0) return undefined;
  return (card, room) =>
    card.id === SHADER_DEFINITION_ID && (
      <CardLink
        onClick={() => {
          room.open(SAVED);
        }}
      >
        {text('shader.saved.link', { count: String(count) })}
      </CardLink>
    );
}

export function SourcePicker({
  media,
  changing,
  shadersFull = false,
  trialOf,
  onChoose,
  onCancel,
}: SourcePickerProps) {
  const [chosen, setChosen] = useState<Chosen | undefined>();
  const limit = useShadersPerScene();
  const mode = changing === undefined ? 'picker' : 'picker.change';
  const saved = useSavedShaders();
  const any = saved.cards.length > 0;
  const preview = useSavedPreview(trialOf, saved.choiceOf, any);

  const choose = (id: string) => {
    const savedChoice = saved.choiceOf(id);
    if (savedChoice) {
      onChoose(savedChoice);
      return;
    }
    const choice = cardChoice(id);
    if (!('media' in choice)) {
      onChoose(choice);
      return;
    }
    void media.chooseMedia(choice.media).then((result) => {
      if (result.kind === 'chosen') setChosen(result);
    });
  };

  return (
    <Dialog
      title={text(`${mode}.title`)}
      className="source-picker"
      onClose={onCancel}
    >
      {chosen ? (
        <MediaReview
          inModal
          chosen={chosen}
          onAdd={async (candidates, ownership) => {
            const added = await media.addMedia(candidates, ownership);
            if (!added.ok) return added.reason;
            onChoose({
              kind: 'media',
              family: addedFamily(chosen.family, added.media),
              media: added.media,
            });
            return undefined;
          }}
        />
      ) : (
        <CardPicker
          cards={cardsFor(shadersFull, limit, saved.cards)}
          groups={any ? [...GROUPS, SAVED_GROUP] : GROUPS}
          text={{
            search: text('picker.search'),
            placeholder: text('picker.placeholder'),
            groups: text('picker.groups'),
            all: text('picker.all'),
            none: (query) => text('picker.none', { query }),
            clear: text('picker.clear'),
            foot: text(`${mode}.intro`, { layer: changing ?? '' }),
            enter: text(`${mode}.enter`),
            escape: text('picker.escape'),
          }}
          preview={preview}
          below={savedLink(saved.cards.length)}
          onChoose={choose}
        />
      )}
    </Dialog>
  );
}
