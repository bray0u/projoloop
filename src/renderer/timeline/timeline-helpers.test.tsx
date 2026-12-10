import { describe, expect, it } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import type { PointId } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import { drawMarkers, keepMarker } from './markers';
import { NOTHING } from './timeline-selection';
import { inkClass } from './TimelineLanes';
import { zoomFocus } from './TimelineView';

const pid = (n: number) =>
  `00000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}` as PointId;

function scene() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const shown = () => store.getState().project.scenes[0]!;
  const layer = shown().layers[0]!;
  for (const [n, beat] of [
    [1, 6],
    [2, 2],
  ] as const) {
    store.commit(
      addPoint(
        shown().id,
        { owner: layer.id, key: 'opacity' },
        { id: pid(n), beat, value: 0 },
      ),
    );
  }
  return shown();
}

describe('zoomFocus', () => {
  it('centers on the first selected point in the lanes', () => {
    const selection = {
      kind: 'points' as const,
      ids: new Set([pid(2), pid(1)]),
      anchor: pid(2),
    };
    expect(zoomFocus(scene(), selection, 9)).toBe(2);
  });

  it('falls back to the cursor', () => {
    expect(zoomFocus(scene(), NOTHING, 9)).toBe(9);
    expect(zoomFocus(scene(), NOTHING, undefined)).toBeUndefined();
    const gone = {
      kind: 'points' as const,
      ids: new Set([pid(7)]),
      anchor: pid(7),
    };
    expect(zoomFocus(scene(), gone, 3)).toBe(3);
  });
});

describe('inkClass', () => {
  it('gives six colors in order, then the first again', () => {
    expect([0, 1, 5, 6, 13].map(inkClass)).toEqual([
      'ink-1',
      'ink-2',
      'ink-6',
      'ink-1',
      'ink-2',
    ]);
  });
});

describe('the markers', () => {
  const marker = () => {
    const element = document.createElement('span');
    document.body.append(element);
    return element;
  };
  const view = { ppb: 10, scroll: 0 };

  it('puts the playhead at its beat in the cycle', () => {
    const playhead = marker();
    drawMarkers({ playheads: new Set([playhead]) }, 18, { cycle: 16, view });
    expect(playhead.style.transform).toBe('translateX(180.0px)');
  });

  it('keeps attached markers and drops the ones that left the page', () => {
    const set = new Set<HTMLElement>();
    const stays = marker();
    const goes = marker();
    keepMarker(set, stays);
    keepMarker(set, goes);
    goes.remove();
    keepMarker(set, null);
    expect([...set]).toEqual([stays]);
  });
});
