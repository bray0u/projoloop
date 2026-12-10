import { describe, expect, it } from 'vitest';
import { addArrangement, dropClips } from '../../src/domain/arrangement-edits';
import type { ArrangementId, ClipId } from '../../src/domain/arrangements';
import { createNewProject } from '../../src/domain/new-project';
import { parseProject } from '../../src/domain/project';
import { createProjectStore } from '../../src/domain/project-store';
import { sequentialIds } from '../../src/domain/test-ids';
import { converted } from './convert.mjs';

type Json = Record<string, unknown>;

const ARRANGEMENT = '00000000-0000-4000-8000-0000000000e1' as ArrangementId;
const CLIP = '00000000-0000-4000-8000-0000000000c1' as ClipId;

function old(transition: { kind: string; beats: number }): Json {
  const store = createProjectStore(createNewProject(sequentialIds()));
  store.commit(addArrangement(ARRANGEMENT));
  const { project } = store.getState();
  store.commit(
    dropClips(
      ARRANGEMENT,
      {
        surfaces: [project.projectionArrangement.mappingSurfaces[0]!.id],
        scene: project.scenes[0]!.id,
        start: 0,
      },
      () => CLIP,
    ),
  );
  const saved = JSON.parse(JSON.stringify(store.getState().project)) as Json & {
    arrangements: { clips: Json[] }[];
  };
  delete saved['transitions'];
  saved['transition'] = transition;
  for (const clip of saved.arrangements[0]!.clips) {
    delete clip['transitions'];
    clip['transition'] = { kind: 'crossfade', beats: 2 };
  }
  return saved;
}

const opened = (project: Json) => {
  const result = parseProject(project);
  if (!result.ok) throw new Error(result.reasons.join(' '));
  return result.project;
};

describe('the one-time conversion of saved transitions', () => {
  it('an old project no longer opens as it is', () => {
    expect(parseProject(old({ kind: 'instant', beats: 1 })).ok).toBe(false);
  });

  it('Instant becomes Cut and Cut', () => {
    const project = opened(converted(old({ kind: 'instant', beats: 3 })));
    expect(project.transitions).toEqual({
      start: { kind: 'cut', beats: 3, seconds: 1 },
      end: { kind: 'cut', beats: 3, seconds: 1 },
    });
  });

  it('Crossfade becomes a start Crossfade of the same length, and an end Cut', () => {
    const project = opened(converted(old({ kind: 'crossfade', beats: 2.5 })));
    expect(project.transitions).toEqual({
      start: { kind: 'crossfade', beats: 2.5, seconds: 1 },
      end: { kind: 'cut', beats: 2.5, seconds: 1 },
    });
  });

  it('Fade through black becomes an end Fade and a start Fade, half its length each', () => {
    const project = opened(converted(old({ kind: 'black', beats: 4 })));
    expect(project.transitions).toEqual({
      start: { kind: 'fade', beats: 2, seconds: 1 },
      end: { kind: 'fade', beats: 2, seconds: 1 },
    });
    const short = opened(converted(old({ kind: 'black', beats: 0.25 })));
    expect(short.transitions.start.beats).toBe(0.25);
    expect(short.transitions.end.beats).toBe(0.25);
  });

  it('every clip loses its stored transition: it follows the show', () => {
    const project = opened(converted(old({ kind: 'instant', beats: 1 })));
    expect(project.arrangements[0]!.clips).toHaveLength(1);
    expect(project.arrangements[0]!.clips[0]!.transitions).toEqual({});
  });

  it('a clip’s own sides in beats become lengths in its arrangement’s unit', () => {
    const saved = converted(old({ kind: 'instant', beats: 1 })) as Json & {
      arrangements: (Json & { clips: Json[] })[];
    };
    const own = {
      start: { kind: 'fade', beats: 4 },
      end: { kind: 'fade', beats: 16 },
    };
    saved.arrangements[0]!.clips[0]!['transitions'] = own;
    const bars = opened(converted(saved));
    expect(bars.arrangements[0]!.clips[0]!.transitions).toEqual({
      start: { kind: 'fade', length: 4 },
      end: { kind: 'fade', length: 16 },
    });
    expect(converted(converted(saved))).toEqual(converted(saved));
  });

  it('in a seconds arrangement the beats are read as seconds, 30 at most', () => {
    const saved = converted(old({ kind: 'instant', beats: 1 })) as Json & {
      arrangements: (Json & { clips: Json[] })[];
    };
    saved.arrangements[0]!['unit'] = 'seconds';
    saved.arrangements[0]!.clips[0]!['transitions'] = {
      start: { kind: 'fade', beats: 4 },
    };
    const short = opened(converted(saved));
    expect(short.arrangements[0]!.clips[0]!.transitions).toEqual({
      start: { kind: 'fade', length: 4 },
    });
    saved.arrangements[0]!.clips[0]!['transitions'] = {
      end: { kind: 'fade', beats: 64 },
    };
    expect(
      opened(converted(saved)).arrangements[0]!.clips[0]!.transitions,
    ).toEqual({ end: { kind: 'fade', length: 30 } });
  });

  it('keeps the keys in their order, and a converted project as it is', () => {
    const before = old({ kind: 'crossfade', beats: 2 });
    const once = converted(before);
    expect(Object.keys(once)).toEqual(
      Object.keys(before).map((key) =>
        key === 'transition' ? 'transitions' : key,
      ),
    );
    expect(converted(once)).toEqual(once);
    expect(JSON.stringify(converted(once))).toBe(JSON.stringify(once));
  });
});
