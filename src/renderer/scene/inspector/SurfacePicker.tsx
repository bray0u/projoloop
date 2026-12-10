import { useEffect, useState } from 'react';
import type {
  MediaApi,
  ScreenSurface,
  ScreenSurfaceCard,
} from '../../../domain/bridge';
import { text } from '../../../domain/strings';
import { Button } from '../../ui/Button';
import { CardPicker } from '../../ui/CardPicker';
import type { PickerCard } from '../../ui/card-search';
import { Dialog } from '../../ui/Dialog';

type Listing =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'listed'; surfaces: ScreenSurfaceCard[] };

const GROUPS = [
  { id: 'screen', name: text('surface.screens') },
  { id: 'window', name: text('surface.windows') },
];

export function surfaceCard(
  surface: ScreenSurfaceCard,
  armed: string | undefined,
): PickerCard {
  return {
    id: surface.id,
    name: surface.name,
    group: surface.kind,
    about: surface.own
      ? text('surface.own')
      : text(surface.kind === 'screen' ? 'surface.screen' : 'surface.window'),
    ...(surface.thumbnail === ''
      ? {}
      : { picture: `center / contain no-repeat url("${surface.thumbnail}")` }),
    ...(armed === surface.id ? { badge: text('delete.armed.word') } : {}),
  };
}

export function cardClick(
  surface: ScreenSurfaceCard | undefined,
  armed: string | undefined,
): 'choose' | 'arm' | 'none' {
  if (!surface) return 'none';
  return surface.own && armed !== surface.id ? 'arm' : 'choose';
}

function useSurfaces(media: Pick<MediaApi, 'screenSurfaces'>, round: number) {
  const [listing, setListing] = useState<Listing>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    setListing({ state: 'loading' });
    media.screenSurfaces().then(
      (surfaces) => {
        if (live) setListing({ state: 'listed', surfaces });
      },
      () => {
        if (live) setListing({ state: 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [media, round]);
  return listing;
}

function listingNote(listing: Listing): string | undefined {
  if (listing.state === 'loading') return text('surface.loading');
  if (listing.state === 'failed') return text('surface.failed');
  return listing.surfaces.length === 0 ? text('surface.none') : undefined;
}

export function SurfacePicker({
  media,
  current,
  onChoose,
  onCancel,
}: {
  media: Pick<MediaApi, 'screenSurfaces'>;
  current: string | undefined;
  onChoose: (surface: ScreenSurface) => void;
  onCancel: () => void;
}) {
  const [round, setRound] = useState(0);
  const [armed, setArmed] = useState<string | undefined>();
  const listing = useSurfaces(media, round);
  const surfaces = listing.state === 'listed' ? listing.surfaces : [];
  const note = listingNote(listing);
  const choose = (id: string) => {
    const surface = surfaces.find((entry) => entry.id === id);
    const does = cardClick(surface, armed);
    if (does === 'arm') setArmed(id);
    if (does === 'choose' && surface) {
      onChoose({ id: surface.id, name: surface.name, kind: surface.kind });
    }
  };
  return (
    <Dialog
      title={text('surface.title')}
      className="source-picker"
      onClose={onCancel}
    >
      {note !== undefined && (
        <p className="media-status" role="status">
          {note}
        </p>
      )}
      <CardPicker
        cards={surfaces.map((surface) => surfaceCard(surface, armed))}
        groups={GROUPS}
        current={current}
        text={{
          search: text('surface.search'),
          placeholder: text('surface.placeholder'),
          groups: text('surface.groups'),
          all: text('picker.all'),
          none: (query) => text('surface.no-match', { query }),
          clear: text('picker.clear'),
          foot: text('surface.intro'),
          enter: text('surface.enter'),
          escape: text('picker.escape'),
        }}
        tools={
          <Button
            onClick={() => {
              setArmed(undefined);
              setRound(round + 1);
            }}
          >
            {text('surface.refresh')}
          </Button>
        }
        onChoose={choose}
      />
    </Dialog>
  );
}
