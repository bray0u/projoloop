import { timelineShown } from '../app/session-store';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { renderScene } from '../test-kit';
import type { PointId } from '../../domain/timeline';
import { findSetting } from './timeline-rows';
import {
  putOnTimeline,
  TimelineButton,
  TimelineLinkProvider,
} from './TimelineLink';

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

const button = (name: string) => screen.getByRole('button', { name });

const focusedLane = () =>
  [...document.querySelectorAll('.lane-name.focused .lane-setting')].map(
    (name) => name.textContent,
  );

function openLayer() {
  const kit = renderScene({ select: 'layer' });
  const lanes = () => kit.store.getState().project.scenes[0]!.timeline.lanes;
  return { ...kit, lanes };
}

describe('the Timeline button of a setting row', () => {
  it('puts the setting on the timeline with its value now, as one Undo step, and stays in Layers', () => {
    const { store, session, layer, lanes } = openLayer();
    const add = button('Add Opacity (%) to the timeline');
    expect(add).toHaveAttribute('data-tip', 'Add Opacity (%) to the timeline');
    expect(add).not.toHaveClass('on');
    expect(screen.queryByText(/added to the timeline/)).toBeNull();
    fireEvent.click(add);
    expect(lanes()).toHaveLength(1);
    expect(lanes()[0]).toMatchObject({
      target: { owner: layer().id, key: 'opacity' },
      points: [{ beat: 0, value: 1 }],
    });
    expect(store.getState().undoStack).toHaveLength(1);
    expect(timelineShown(session.getState())).toBe(false);
    expect(
      screen.getByText('Layer 1 · Opacity (%) added to the timeline.'),
    ).toHaveAttribute('role', 'status');
    store.undo();
    expect(lanes()).toHaveLength(0);
  });

  it('is lit for a setting on the timeline, and opens the Timeline on its lane', () => {
    const { session, layer, lanes } = openLayer();
    fireEvent.click(button('Add Opacity (%) to the timeline'));
    fireEvent.click(button('Add Visible to the timeline'));
    const open = button('Timeline drives Opacity (%): open it there');
    expect(open).toHaveClass('on');
    fireEvent.click(open);
    expect(lanes().map((lane) => lane.points.length)).toEqual([1, 1]);
    expect(session.getState()).toMatchObject({
      tab: 'timeline',
      lane: `${layer().id}/opacity`,
    });
    const canvas = screen.getByRole('group', { name: 'Timeline canvas' });
    expect(canvas).toHaveFocus();
    expect(focusedLane()).toEqual(['Opacity (%)']);
  });

  it('opens the Timeline on its first lane when asked the usual way', () => {
    const { session } = openLayer();
    fireEvent.click(button('Add Opacity (%) to the timeline'));
    fireEvent.click(button('Add Visible to the timeline'));
    fireEvent.click(screen.getByRole('tab', { name: 'Timeline' }));
    expect(session.getState().lane).toBeUndefined();
    expect(focusedLane()).toEqual(['Visible']);
    expect(
      screen.getByRole('group', { name: 'Timeline canvas' }),
    ).not.toHaveFocus();
  });

  it('forgets the asked lane once another tab is chosen', () => {
    const { session } = openLayer();
    fireEvent.click(button('Add Opacity (%) to the timeline'));
    fireEvent.click(button('Add Visible to the timeline'));
    fireEvent.click(button('Timeline drives Visible: open it there'));
    fireEvent.click(screen.getByRole('tab', { name: 'Layer' }));
    expect(timelineShown(session.getState())).toBe(false);
    expect(session.getState().lane).toBeUndefined();
  });

  it('sits on a list row too, outside its label', () => {
    const { layer, lanes } = openLayer();
    const add = button('Add Blend to the timeline');
    expect(add.closest('label')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Blend' })).toHaveValue(
      'normal',
    );
    fireEvent.click(add);
    expect(lanes()[0]).toMatchObject({
      target: { owner: layer().id, key: 'blend' },
      points: [{ beat: 0, value: 'normal' }],
    });
  });

  it('is on a source setting, and the legend names the icon', () => {
    renderScene({ select: 'source' });
    expect(button('Add Angle (°) to the timeline')).toBeDefined();
    expect(screen.getByText('Put on the timeline')).toBeDefined();
  });
});

describe('putOnTimeline', () => {
  const pid = (n: number) =>
    `00000000-0000-4000-8000-0000000000f${String(n)}` as PointId;

  it('says why when the point is refused, and changes nothing', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    const found = findSetting(store.getState().project, layer.id, 'opacity')!;
    expect(putOnTimeline(store, pid(1), found)).toBe(
      'Layer 1 · Opacity (%) added to the timeline.',
    );
    const refusing = {
      ...store,
      commit: () => ({ ok: false as const, reasons: ['Not now.'] }),
    };
    expect(putOnTimeline(refusing, pid(2), found)).toBe('Not now.');
    expect(
      putOnTimeline(
        { ...store, commit: () => ({ ok: false as const, reasons: [] }) },
        pid(2),
        found,
      ),
    ).toBe('');
    expect(store.getState().undoStack).toHaveLength(1);
  });

  it('does nothing for a setting with no value to hold', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const layer = store.getState().project.scenes[0]!.layers[0]!;
    const found = findSetting(store.getState().project, layer.id, 'opacity')!;
    const gone = {
      ...found,
      setting: {
        ...found.setting,
        target: { ...found.setting.target, key: 'nothing' },
      },
    };
    expect(putOnTimeline(store, pid(2), gone)).toBe('');
    expect(store.getState().revision).toBe(0);
  });
});

describe('TimelineButton alone', () => {
  const store = () => createProjectStore(createNewProject(sequentialIds()));

  it('shows nothing outside a link', () => {
    const { container } = render(
      <TimelineButton owner="x" setting="opacity" label="Opacity" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing for a setting the timeline cannot change', () => {
    const projectStore = store();
    const layer = projectStore.getState().project.scenes[0]!.layers[0]!;
    const { container } = render(
      <TimelineLinkProvider
        value={{
          store: projectStore,
          newId: sequentialIds(500),
          onOpen: vi.fn(),
        }}
      >
        <TimelineButton owner={layer.id} setting="name" label="Name" />
        <TimelineButton owner="nobody" setting="opacity" label="Opacity" />
      </TimelineLinkProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
