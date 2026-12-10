import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shown } from '../app/session-store';
import { SOLID_COLOR_DEFINITION_ID } from '../../domain/definitions/solid-color';
import { addLayer, setLayerSetting } from '../../domain/edits';
import { addEffect } from '../../domain/effect-edits';
import { addMask } from '../../domain/mask-edits';
import type { EffectId, LayerId, MaskId, SourceId } from '../../domain/project';
import { newGeneratedSource } from '../../domain/sources';
import type { PointId, TimelineValue } from '../../domain/timeline';
import { addPoint } from '../../domain/timeline-edits';
import { handFrames, liveLineOf, renderScene, settingRow } from '../test-kit';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const lineOf = liveLineOf;
const markOf = (name: string) =>
  settingRow(name).querySelector<HTMLElement>('.live-mark');

const ids = (n: number) =>
  `00000000-0000-4000-8000-0000000ff${String(n).padStart(3, '0')}`;

function driven() {
  const view = renderScene({ select: 'layer' });
  const layer = view.layer();
  const sceneId = view.store.getState().project.scenes[0]!.id;
  let points = 0;
  const lane = (key: string, value: TimelineValue) => {
    points += 1;
    act(() => {
      view.store.commit(
        addPoint(
          sceneId,
          { owner: layer.id, key },
          {
            id: `00000000-0000-4000-8000-0000000ff${String(points).padStart(3, '0')}` as PointId,
            beat: 0,
            value,
          },
        ),
      );
    });
  };
  const pause = () => {
    act(() => {
      view.session.inspect({ sceneId, beat: 0 });
    });
  };
  const play = () => {
    act(() => {
      view.session.inspect(undefined);
    });
  };
  return { ...view, lane, pause, play };
}

describe('live values on the rows', () => {
  it('paused: the value at the row’s end, after its icons, with no icon of its own', () => {
    const { lane, pause } = driven();
    lane('opacity', 0.3);
    expect(lineOf('Opacity')).toBeNull();
    pause();
    const line = lineOf('Opacity')!;
    expect(line).toHaveTextContent('30 %');
    expect(line).toHaveAttribute('data-tip', 'Timeline');
    expect(line.querySelector('svg')).toBeNull();
    const row = line.parentElement!;
    expect(row).toHaveClass('setting-row');
    expect(row.lastElementChild).toBe(line);
    expect(line.previousElementSibling).toHaveClass('row-icon');
    expect(
      within(inspector()).getByRole('textbox', { name: 'Opacity (%)' }),
    ).toHaveValue('100');
    const mark = markOf('Opacity')!;
    expect(mark).toBeVisible();
    expect(mark.style.left).toBe('calc(9px + 0.3 * (100% - 18px))');
  });

  it('paused: reads the audio of the press, through new audio and edits', () => {
    const { lane, pause, client, store, layer } = driven();
    lane('opacity', 0.3);
    const opacity = `${layer().id}/opacity`;
    act(() => {
      client.offsets({ [opacity]: 0.2 });
    });
    pause();
    expect(lineOf('Opacity')).toHaveTextContent('50 %');
    act(() => {
      client.offsets({ [opacity]: 0.4 });
      store.commit(setLayerSetting(layer().id, 'opacity', 0.9));
    });
    expect(lineOf('Opacity')).toHaveTextContent('50 %');
  });

  it('paused: a list says its live choice, at its row’s end', () => {
    const { lane, pause } = driven();
    lane('blend', 'add');
    pause();
    expect(lineOf('Blend')).toHaveTextContent('Add');
    expect(lineOf('Blend')!.parentElement).toHaveClass('field');
    expect(lineOf('Blend')!.parentElement!.lastElementChild).toBe(
      lineOf('Blend'),
    );
  });

  it('paused: a switch says on or off; a hidden layer’s other settings say nothing', () => {
    const { lane, pause } = driven();
    lane('blend', 'add');
    lane('visible', false);
    pause();
    expect(lineOf('Visible')).toHaveTextContent('Off');
    expect(lineOf('Visible')!.parentElement).toHaveClass('setting-row');
    expect(lineOf('Blend')).toBeNull();
  });

  it('a set icon is lit; its glyph turns live only while it drives the value', () => {
    const frames = handFrames();
    const { lane, pause } = driven();
    lane('opacity', 0.3);
    const timeline = () =>
      within(settingRow('Opacity')).getByRole('button', {
        name: 'Timeline drives Opacity (%): open it there',
      });
    expect(timeline()).toHaveClass('on');
    expect(timeline()).not.toHaveClass('driving');
    frames.tick();
    expect(timeline()).toHaveClass('driving');
    pause();
    expect(timeline()).toHaveClass('driving');
    const blend = within(settingRow('Blend')).getByRole('button', {
      name: /^Add Blend/,
    });
    expect(blend).not.toHaveClass('on');
    expect(blend).not.toHaveClass('driving');
  });

  it('shows nothing more for a live value equal to the saved one', () => {
    const { lane, pause } = driven();
    lane('opacity', 1);
    pause();
    expect(lineOf('Opacity')).toBeNull();
    expect(markOf('Opacity')).not.toBeVisible();
  });

  it('playing again: the line goes; the mark is the frames’ to move', () => {
    const { lane, pause, play } = driven();
    lane('opacity', 0.3);
    pause();
    play();
    expect(lineOf('Opacity')).toBeNull();
    expect(markOf('Opacity')).not.toBeVisible();
  });

  it('playing: the mark goes when nothing moves the setting any more', () => {
    const frames = handFrames();
    const { lane, store } = driven();
    lane('opacity', 0.3);
    frames.tick();
    expect(markOf('Opacity')).toBeVisible();
    act(() => {
      store.undo();
    });
    frames.tick();
    expect(markOf('Opacity')).not.toBeVisible();
  });

  it('paused where the live value is the saved one: no mark left from playing', () => {
    const frames = handFrames();
    const { lane, pause, store, layer } = driven();
    lane('opacity', 0.3);
    frames.tick();
    expect(markOf('Opacity')).toBeVisible();
    act(() => {
      store.commit(setLayerSetting(layer().id, 'opacity', 0.3));
    });
    pause();
    expect(markOf('Opacity')).not.toBeVisible();
    expect(lineOf('Opacity')).toBeNull();
  });

  it('paused then playing again on the same live value: the mark follows the frames', () => {
    const frames = handFrames();
    const { lane, pause, play } = driven();
    lane('opacity', 0.3);
    pause();
    play();
    frames.tick();
    const mark = markOf('Opacity')!;
    expect(mark).toBeVisible();
    pause();
    expect(mark).toBeVisible();
    expect(mark.style.left).toBe('calc(9px + 0.3 * (100% - 18px))');
  });

  it('has no mark or line outside the Inspector’s rows', () => {
    driven();
    expect(document.querySelectorAll('.live-mark')).toHaveLength(1);
  });
});

describe('no false live values', () => {
  it('paused with nothing driving: no row of any tab says a live value', () => {
    const view = renderScene({ select: 'layer' });
    const layer = view.layer().id;
    const sceneId = view.store.getState().project.scenes[0]!.id;
    const fx = ids(301) as EffectId;
    const solid = ids(304) as LayerId;
    act(() => {
      view.store.commit(addEffect(layer, 'color.adjustment', fx));
      view.store.commit(addMask(fx, 'color-range', ids(302) as MaskId));
      view.store.commit(addMask(layer, 'color-range', ids(303) as MaskId));
      view.store.commit(
        addLayer(
          sceneId,
          solid,
          newGeneratedSource(SOLID_COLOR_DEFINITION_ID, ids(305) as SourceId),
        ),
      );
      view.session.inspect({ sceneId, beat: 0 });
    });
    const shown: Shown[] = [
      { kind: 'layer', id: layer, tab: 'layer' },
      { kind: 'layer', id: layer, tab: 'source' },
      { kind: 'layer', id: layer, tab: 'mask' },
      { kind: 'effect', id: fx, layerId: layer, tab: 'effect' },
      { kind: 'effect', id: fx, layerId: layer, tab: 'mask' },
      { kind: 'layer', id: solid, tab: 'layer' },
      { kind: 'layer', id: solid, tab: 'source' },
    ];
    for (const one of shown) {
      act(() => {
        view.session.select(one);
      });
      const rows = inspector().querySelectorAll('.setting, .field');
      expect(rows.length, `${one.kind} ${String(one.tab)}`).toBeGreaterThan(1);
      expect(
        [...inspector().querySelectorAll('.live-reading')].map(
          (line) => line.closest('.setting, .field')?.textContent,
        ),
        `${one.kind} ${String(one.tab)}`,
      ).toEqual([]);
      expect(
        [...inspector().querySelectorAll<HTMLElement>('.live-mark')].filter(
          (mark) => !mark.hidden,
        ),
      ).toHaveLength(0);
    }
  });
});
