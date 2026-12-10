import { current, type Draft } from 'immer';
import {
  clockOf,
  countsBeats,
  dropLength,
  lengthRoom,
  movedStart,
  newLength,
  nextArrangementName,
  nextStart,
  clipAt,
  type ArrangeUnit,
  type Arrangement,
  type ArrangementId,
  type AtEnd,
  type Clip,
  type ClipId,
} from './arrangements';
import {
  onEntry,
  removeEntry,
  uniqueName,
  type Edit,
  type EditLabel,
} from './edits';
import type { ClipsCopy, Placement } from './clip-group';
import type { SidePlan } from './clip-sides';
import {
  convertedSides,
  copiedSides,
  type OwnTransitions,
  type Side,
} from './transitions';

function onArrangement(
  label: EditLabel,
  id: string,
  change: (arrangement: Draft<Arrangement>) => void,
): Edit {
  return onEntry(label, 'arrangements', id, change);
}

function onClip(
  label: EditLabel,
  arrangementId: string,
  clipId: string,
  change: (clip: Draft<Clip>, arrangement: Draft<Arrangement>) => void,
): Edit {
  return onArrangement(label, arrangementId, (arrangement) => {
    const clip = arrangement.clips.find((entry) => entry.id === clipId);
    if (clip) change(clip, arrangement);
  });
}

export function addArrangement(id: ArrangementId): Edit {
  return {
    label: 'arrangement.add',
    change(project) {
      project.arrangements.push({
        id,
        name: nextArrangementName(project.arrangements),
        unit: 'bars',
        length: newLength('bars'),
        atEnd: 'loop',
        clips: [],
      });
    },
  };
}

export function renameArrangement(id: ArrangementId, name: string): Edit {
  return onArrangement('arrangement.name', id, (arrangement) => {
    arrangement.name = name;
  });
}

export function duplicateArrangement(
  id: ArrangementId,
  copyId: ArrangementId,
  newClipId: () => ClipId,
): Edit {
  return {
    label: 'arrangement.duplicate',
    change(project) {
      const index = project.arrangements.findIndex((entry) => entry.id === id);
      const original = project.arrangements[index];
      if (!original) return;
      const copy = current(original);
      project.arrangements.splice(index + 1, 0, {
        ...copy,
        id: copyId,
        name: uniqueName(
          `${original.name} copy`,
          project.arrangements.map((entry) => entry.name),
        ),
        clips: copy.clips.map((clip) => ({ ...clip, id: newClipId() })),
      });
    },
  };
}

export function deleteArrangement(id: ArrangementId): Edit {
  return removeEntry('arrangement.delete', 'arrangements', {
    kind: 'arrangement',
    id,
  });
}

const SECONDS_A_MINUTE = 60;

export function setArrangementUnit(
  id: ArrangementId,
  unit: ArrangeUnit,
  bpm: number,
): Edit {
  return onArrangement('arrangement.unit', id, (arrangement) => {
    const was = countsBeats(arrangement.unit);
    arrangement.unit = unit;
    if (was === countsBeats(unit)) return;
    const factor = was ? SECONDS_A_MINUTE / bpm : bpm / SECONDS_A_MINUTE;
    arrangement.length *= factor;
    for (const clip of arrangement.clips) {
      clip.start *= factor;
      clip.length *= factor;
      clip.transitions = convertedSides(
        clip.transitions,
        factor,
        clockOf(unit),
      );
    }
  });
}

export function setArrangementLength(id: ArrangementId, length: number): Edit {
  return onArrangement('arrangement.length', id, (arrangement) => {
    arrangement.length = length;
    arrangement.clips = arrangement.clips.filter((clip) => clip.start < length);
    for (const clip of arrangement.clips) {
      clip.length = Math.min(clip.length, length - clip.start);
    }
  });
}

export function setArrangementEnd(id: ArrangementId, atEnd: AtEnd): Edit {
  return onArrangement('arrangement.end', id, (arrangement) => {
    arrangement.atEnd = atEnd;
  });
}

function placeNew(
  arrangement: Draft<Arrangement>,
  clip: Omit<Clip, 'length'> & { length: number },
): void {
  const { surface, start } = clip;
  if (start < 0 || start >= arrangement.length) return;
  const playing = clipAt(arrangement, surface, start);
  if (playing) {
    playing.length = start - playing.start;
    if (playing.length <= 0) {
      arrangement.clips = arrangement.clips.filter(
        (entry) => entry.id !== playing.id,
      );
    }
  }
  const room =
    (nextStart(arrangement, surface, start) ?? arrangement.length) - start;
  arrangement.clips.push({ ...clip, length: Math.min(clip.length, room) });
}

export function dropClips(
  arrangementId: ArrangementId,
  drop: {
    surfaces: readonly string[];
    scene: string;
    start: number;
  },
  newClipId: () => ClipId,
): Edit {
  return onArrangement('clip.add', arrangementId, (arrangement) => {
    for (const surface of drop.surfaces) {
      placeNew(arrangement, {
        id: newClipId(),
        surface,
        scene: drop.scene,
        start: drop.start,
        length: dropLength(arrangement.unit),
        transitions: {},
      });
    }
  });
}

export function pasteClips(
  arrangementId: ArrangementId,
  copy: ClipsCopy,
  at: number,
  ids: readonly ClipId[],
): Edit {
  return {
    label: 'clip.add',
    change(project) {
      const arrangement = project.arrangements.find(
        (entry) => entry.id === arrangementId,
      );
      if (!arrangement) return;
      const surfaces = new Set<string>(
        project.projectionArrangement.mappingSurfaces.map((entry) => entry.id),
      );
      copy.clips.forEach((clip, index) => {
        const id = ids[index];
        if (!id || !surfaces.has(clip.surface)) return;
        placeNew(arrangement, {
          id,
          surface: clip.surface,
          scene: clip.scene,
          start: at + clip.offset,
          length: clip.length,
          transitions: copiedSides(clip.transitions),
        });
      });
    },
  };
}

export function setClipTransition<S extends Side>(
  arrangementId: ArrangementId,
  clipIds: ReadonlySet<string>,
  side: S,
  own: OwnTransitions[S],
): Edit {
  return onArrangement('clip.transition', arrangementId, (arrangement) => {
    for (const clip of arrangement.clips) {
      if (!clipIds.has(clip.id)) continue;
      clip.transitions = copiedSides({ ...clip.transitions, [side]: own });
    }
  });
}

export function setClipSides(
  arrangementId: ArrangementId,
  plans: readonly SidePlan[],
): Edit {
  return onArrangement('clip.transition', arrangementId, (arrangement) => {
    for (const plan of plans) {
      const clip = arrangement.clips.find((entry) => entry.id === plan.id);
      if (clip) clip.transitions = copiedSides(plan.transitions);
    }
  });
}

export function moveClip(
  arrangementId: ArrangementId,
  clipId: ClipId,
  start: number,
): Edit {
  return onClip('clip.move', arrangementId, clipId, (clip, arrangement) => {
    clip.start = movedStart(arrangement, current(clip), start);
  });
}

export function setClipLength(
  arrangementId: ArrangementId,
  clipId: ClipId,
  length: number,
): Edit {
  return onClip('clip.length', arrangementId, clipId, (clip, arrangement) => {
    clip.length = Math.min(length, lengthRoom(arrangement, current(clip)));
  });
}

export function placeClips(
  arrangementId: ArrangementId,
  placements: readonly Placement[],
  label: 'clip.move' | 'clip.length' = 'clip.move',
): Edit {
  return onArrangement(label, arrangementId, (arrangement) => {
    for (const place of placements) {
      const clip = arrangement.clips.find((entry) => entry.id === place.id);
      if (clip) Object.assign(clip, place);
    }
  });
}

export function copyClips(
  arrangementId: ArrangementId,
  placements: readonly Placement[],
  ids: readonly ClipId[],
): Edit {
  return onArrangement('clip.add', arrangementId, (arrangement) => {
    placements.forEach((place, index) => {
      const original = arrangement.clips.find((entry) => entry.id === place.id);
      const id = ids[index];
      if (!original || !id) return;
      arrangement.clips.push({ ...current(original), ...place, id });
    });
  });
}

export function duplicateClips(
  arrangementId: ArrangementId,
  clipIds: readonly ClipId[],
  copyIds: readonly ClipId[],
): Edit {
  return onArrangement('clip.duplicate', arrangementId, (arrangement) => {
    const group = arrangement.clips
      .filter((clip) => clipIds.includes(clip.id))
      .map((clip) => current(clip));
    const span =
      Math.max(...group.map((clip) => clip.start + clip.length)) -
      Math.min(...group.map((clip) => clip.start));
    group.forEach((clip, index) => {
      const id = copyIds[index];
      const start = clip.start + span;
      if (!id) return;
      if (clipAt(arrangement, clip.surface, start)) return;
      const room =
        (nextStart(arrangement, clip.surface, start) ?? arrangement.length) -
        start;
      if (room <= 0) return;
      arrangement.clips.push({
        ...clip,
        id,
        start,
        length: Math.min(clip.length, room),
      });
    });
  });
}

export function deleteClips(
  arrangementId: ArrangementId,
  clipIds: readonly ClipId[],
): Edit {
  return onArrangement('clip.delete', arrangementId, (arrangement) => {
    const kept = arrangement.clips.filter((clip) => !clipIds.includes(clip.id));
    if (kept.length < arrangement.clips.length) arrangement.clips = kept;
  });
}
