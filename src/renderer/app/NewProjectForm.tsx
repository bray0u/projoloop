import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type {
  PlaceCheck,
  PlaceProblem,
  ProjectPlace,
} from '../../domain/bridge';
import { placeProblemText } from '../../domain/place-text';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { pressed } from '../ui/binds';
import { Dialog } from '../ui/Dialog';
import type { PlaceApi } from './app-controller';

const LOCATION_PROBLEMS: readonly PlaceProblem['kind'][] = [
  'location',
  'unreachable',
];

interface Answer {
  place: ProjectPlace;
  check: PlaceCheck;
}

function useCheck(
  places: PlaceApi,
  place: ProjectPlace | undefined,
): Answer | undefined {
  const [answer, setAnswer] = useState<Answer>();
  useEffect(() => {
    if (!place) return undefined;
    let current = true;
    void places.checkPlace(place).then((check) => {
      if (current) setAnswer({ place, check });
    });
    return () => {
      current = false;
    };
  }, [places, place]);
  return answer;
}

function PlaceLine({ check }: { check: PlaceCheck | undefined }) {
  if (!check) return null;
  if (!check.ok)
    return (
      <p className="field-problem" role="alert">
        {placeProblemText(check.problem)}
      </p>
    );
  return (
    <>
      <p className="place-line">
        {text('dialog.new.creates')} <b>{check.folder}</b>
      </p>
      {check.makesLocation && (
        <p className="place-line">{text('dialog.new.makes')}</p>
      )}
    </>
  );
}

function useFirstPlace(places: PlaceApi) {
  const [place, setPlace] = useState<ProjectPlace>();
  useEffect(() => {
    let current = true;
    void places.placeStart().then((first) => {
      if (current) setPlace(first);
    });
    return () => {
      current = false;
    };
  }, [places]);
  return { place, setPlace };
}

function selectName(field: HTMLInputElement | null): void {
  field?.focus();
  field?.select();
}

function problemField(
  answer: Answer | undefined,
): 'name' | 'location' | undefined {
  if (!answer || answer.check.ok) return undefined;
  return LOCATION_PROBLEMS.includes(answer.check.problem.kind)
    ? 'location'
    : 'name';
}

function PlaceFields({
  place,
  wrong,
  onChange,
  onEnter,
  onChoose,
}: {
  place: ProjectPlace;
  wrong: 'name' | 'location' | undefined;
  onChange: (part: Partial<ProjectPlace>) => void;
  onEnter: () => void;
  onChoose: () => void;
}) {
  const nameId = useId();
  const locationId = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!pressed(event, 'standard.confirm')) return;
    event.preventDefault();
    onEnter();
  };
  return (
    <>
      <div className="field">
        <label htmlFor={nameId}>{text('dialog.new.name')}</label>
        <input
          id={nameId}
          ref={selectName}
          type="text"
          value={place.name}
          aria-invalid={wrong === 'name'}
          onChange={(event) => {
            onChange({ name: event.target.value });
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="field">
        <label htmlFor={locationId}>{text('dialog.new.location')}</label>
        <span className="place-location">
          <input
            id={locationId}
            type="text"
            value={place.location}
            aria-invalid={wrong === 'location'}
            onChange={(event) => {
              onChange({ location: event.target.value });
            }}
            onKeyDown={onKeyDown}
          />
          <Button onClick={onChoose}>{text('dialog.new.choose')}</Button>
        </span>
      </div>
    </>
  );
}

export function NewProjectForm({
  places,
  onCreate,
  onClose,
}: {
  places: PlaceApi;
  onCreate: (place: ProjectPlace) => void;
  onClose: () => void;
}) {
  const { place, setPlace } = useFirstPlace(places);
  const answer = useCheck(places, place);
  if (!place) return null;

  const ready = answer?.place === place && answer.check.ok;
  const create = () => {
    if (ready) onCreate(place);
  };
  const choose = async () => {
    const chosen = await places.chooseLocation(place.location);
    if (chosen !== null) setPlace((now) => now && { ...now, location: chosen });
  };
  return (
    <Dialog
      title={text('dialog.new.title')}
      className="new-project"
      small
      closeOnOutside={false}
      onClose={onClose}
    >
      <PlaceFields
        place={place}
        wrong={problemField(answer)}
        onChange={(part) => {
          setPlace({ ...place, ...part });
        }}
        onEnter={create}
        onChoose={() => void choose()}
      />
      <PlaceLine check={answer?.check} />
      <div className="dialog-actions">
        <Button onClick={onClose}>{text('dialog.new.cancel')}</Button>
        <Button tone="primary" disabled={!ready} onClick={create}>
          {text('dialog.new.button')}
        </Button>
      </div>
    </Dialog>
  );
}
