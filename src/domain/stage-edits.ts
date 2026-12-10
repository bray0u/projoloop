import type { Edit } from './edits';
import {
  STAGE_SIZE_RANGE,
  STAGE_TURN_RANGE,
  wrapTurn,
  type StagePlace,
} from './stage';

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, value));

export function tidyPlace(place: StagePlace): StagePlace {
  return {
    ...place,
    size: clamp(place.size, STAGE_SIZE_RANGE),
    turn: clamp(wrapTurn(place.turn), STAGE_TURN_RANGE),
  };
}

export function placeSurfaces(places: readonly StagePlace[]): Edit {
  return {
    label: 'stage.place',
    change(project) {
      for (const place of places) {
        const tidy = tidyPlace(place);
        const index = project.stagePlaces.findIndex(
          (entry) => entry.surface === place.surface,
        );
        if (index < 0) project.stagePlaces.push(tidy);
        else project.stagePlaces[index] = tidy;
      }
    },
  };
}

export function resetPlaces(surfaces: readonly string[]): Edit {
  return {
    label: 'stage.reset',
    change(project) {
      project.stagePlaces = project.stagePlaces.filter(
        (place) => !surfaces.includes(place.surface),
      );
    },
  };
}
