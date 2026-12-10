import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setGradientParameter, setLayerSetting } from '../../domain/edits';
import { renderScene } from '../test-kit';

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
const panel = () => within(inspector()).getByRole('tabpanel');
const toggle = () =>
  within(within(inspector()).getByRole('group', { name: 'Order' })).getByRole(
    'button',
    { name: 'Driven first' },
  );
const tab = (name: string) => within(inspector()).getByRole('tab', { name });

const rows = () =>
  [
    ...panel().querySelectorAll(
      '.setting-label, .field > label, .field > span:first-child',
    ),
  ].map((label) => label.textContent);

function layerView() {
  const view = renderScene({ select: 'layer' });
  const layer = view.layer();
  return { ...view, layerId: layer.id, sourceId: layer.source.id };
}

describe('driven first', () => {
  it('is a pressed-in switch at the right of the tabs, off at first', () => {
    layerView();
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    expect(toggle()).toHaveAttribute('data-tip', 'Driven first');
    const tabs = within(inspector()).getByRole('tablist').parentElement!;
    expect(tabs).toContainElement(toggle());
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
  });

  it('puts driven settings first, then changed ones, then untouched ones', () => {
    const { store, layerId } = layerView();
    expect(rows()).toEqual(['Name', 'Opacity', 'Blend', 'Visible']);
    act(() => {
      store.commit(setLayerSetting(layerId, 'blend', 'add'));
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Visible to the timeline' }),
    );
    expect(rows()).toEqual(['Name', 'Opacity', 'Blend', 'Visible']);
    fireEvent.click(toggle());
    expect(rows()).toEqual(['Name', 'Visible', 'Blend', 'Opacity']);
    fireEvent.click(toggle());
    expect(rows()).toEqual(['Name', 'Opacity', 'Blend', 'Visible']);
  });

  it('never moves a row during an edit; another tab or selection orders again', () => {
    const { store, layerId } = layerView();
    fireEvent.click(toggle());
    expect(rows()).toEqual(['Name', 'Opacity', 'Blend', 'Visible']);
    act(() => {
      store.commit(setLayerSetting(layerId, 'visible', false));
    });
    expect(rows()).toEqual(['Name', 'Opacity', 'Blend', 'Visible']);
    fireEvent.click(tab('Source'));
    fireEvent.click(tab('Layer'));
    expect(rows()).toEqual(['Name', 'Visible', 'Opacity', 'Blend']);
  });

  it('is one switch for every tab, kept as the tab changes, and absent from Timeline', () => {
    const { store, sourceId } = layerView();
    act(() => {
      store.commit(setGradientParameter(sourceId as never, 'repeat', 'mirror'));
    });
    fireEvent.click(toggle());
    fireEvent.click(tab('Source'));
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(rows().slice(0, 2)).toEqual(['Repeat', 'Type']);
    fireEvent.click(tab('Timeline'));
    expect(
      within(inspector()).queryByRole('group', { name: 'Order' }),
    ).toBeNull();
  });

  it('leaves out an emitter’s headings while on: a heading would split a group', () => {
    renderScene();
    fireEvent.click(
      screen.getByRole('button', { name: 'Add effect to Layer 1' }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Add effect' })).getByRole(
        'button',
        { name: /^Particles/ },
      ),
    );
    const headings = () =>
      within(panel())
        .queryAllByRole('heading')
        .map((heading) => heading.textContent);
    expect(headings()).toEqual(['Birth', 'Motion', 'Look', 'Life']);
    fireEvent.click(toggle());
    expect(headings()).toEqual([]);
  });
});
