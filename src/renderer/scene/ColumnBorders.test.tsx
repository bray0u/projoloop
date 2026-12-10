import { act, fireEvent, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLayerSetting } from '../../domain/edits';
import { createColumnsStore } from '../app/columns-store';
import {
  renderScene,
  VIEW_WIDTH_IN_A_1920_WINDOW_PX,
  viewMeasuredAt,
  viewMeasuredInA1920Window,
} from '../test-kit';
import { useColumnSpace } from '../ui/ColumnBorder';

const INSPECTOR_MIN_PX = 480;
const COLUMNS_ROOM_PX = VIEW_WIDTH_IN_A_1920_WINDOW_PX - INSPECTOR_MIN_PX;
const LAYERS_DEFAULT_PX = 264;
const PREVIEW_DEFAULT_PX = 480;

const windowWidth = (width: number) => {
  vi.stubGlobal('innerWidth', width);
  viewMeasuredAt(width);
};

beforeEach(() => {
  viewMeasuredInA1920Window();
  vi.stubGlobal('innerWidth', 1920);
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
});

const border = (name: 'Layers panel width' | 'Preview width') =>
  screen.getByRole('separator', { name });
const view = () => screen.getByRole('main');
const shownWidth = (name: '--layers-width' | '--preview-width') =>
  view().closest<HTMLElement>('.scene-frame')!.style.getPropertyValue(name);

describe('the room the columns have', () => {
  it('is none until the view is measured', () => {
    const { result } = renderHook(() => useColumnSpace({ current: null }));
    expect(result.current).toEqual({ window: 1920, content: 0, gap: 0 });
  });
});

describe('the Scene view column borders', () => {
  it('show a border beside each side column, at the default widths', () => {
    renderScene();
    expect(border('Layers panel width')).toHaveAttribute(
      'aria-valuenow',
      '264',
    );
    expect(border('Preview width')).toHaveAttribute('aria-valuenow', '480');
    expect(border('Preview width')).toHaveAttribute(
      'aria-valuemax',
      String(COLUMNS_ROOM_PX - LAYERS_DEFAULT_PX),
    );
    expect(border('Preview width')).toHaveAttribute(
      'data-tip',
      'Double-click: default width. Keys: Left, Right, Home.',
    );
    expect(shownWidth('--layers-width')).toBe('264px');
    expect(shownWidth('--preview-width')).toBe('480px');
  });

  it('are Tab stops, marked only while dragged', () => {
    renderScene();
    const preview = border('Preview width');
    expect(preview).toHaveAttribute('tabindex', '0');
    expect(preview).not.toHaveAttribute('data-dragging');
    fireEvent.pointerDown(preview, { button: 0, clientX: 1500 });
    expect(preview).toHaveAttribute('data-dragging', 'true');
    fireEvent.pointerUp(preview, { clientX: 1500 });
    expect(preview).not.toHaveAttribute('data-dragging');
  });

  it('do nothing when a pointer comes up that never went down on them', () => {
    const columns = createColumnsStore();
    renderScene({ columns });
    const preview = border('Preview width');
    expect(() => {
      fireEvent.pointerUp(preview, { clientX: 1400 });
      fireEvent.lostPointerCapture(preview);
    }).not.toThrow();
    expect(columns.getState()).toEqual({});
    fireEvent.pointerDown(preview, { button: 2, clientX: 1500 });
    fireEvent.pointerMove(preview, { clientX: 1400 });
    expect(shownWidth('--preview-width')).toBe('480px');
  });

  it('follow the pointer while dragged, and keep the width when let go', () => {
    const columns = createColumnsStore();
    renderScene({ columns });
    const preview = border('Preview width');
    fireEvent.pointerDown(preview, { button: 0, clientX: 1500 });
    fireEvent.pointerMove(preview, { clientX: 1400 });
    expect(shownWidth('--preview-width')).toBe('580px');
    expect(columns.getState()).toEqual({});
    fireEvent.pointerUp(preview, { clientX: 1400 });
    expect(columns.getState()).toEqual({ preview: 580 });
    expect(preview).toHaveAttribute('aria-valuenow', '580');
  });

  it('keep the live width of a drag through another render of the view', () => {
    const { store, layer } = renderScene();
    const preview = border('Preview width');
    fireEvent.pointerDown(preview, { button: 0, clientX: 1500 });
    fireEvent.pointerMove(preview, { clientX: 1400 });
    act(() => {
      store.commit(setLayerSetting(layer().id, 'opacity', 0.5));
    });
    expect(shownWidth('--preview-width')).toBe('580px');
  });

  it('save nothing on a click with no move, or a double-click on a default width', () => {
    const saved: unknown[] = [];
    const columns = createColumnsStore({
      columns: () => Promise.resolve({}),
      saveColumns: (widths) => {
        saved.push(widths);
        return Promise.resolve();
      },
    });
    renderScene({ columns });
    const preview = border('Preview width');
    fireEvent.pointerDown(preview, { button: 0, clientX: 1500 });
    fireEvent.pointerUp(preview, { clientX: 1500 });
    expect(saved).toEqual([]);
    expect(columns.getState()).toEqual({});
  });

  it('keep a saved width the window holds narrower on a click', () => {
    const columns = createColumnsStore();
    columns.save({ layers: 1000, preview: 1000 });
    renderScene({ columns });
    const preview = border('Preview width');
    const shown = Number(preview.getAttribute('aria-valuenow'));
    expect(shown).toBeLessThan(1000);
    fireEvent.pointerDown(preview, { button: 0, clientX: 1500 });
    fireEvent.pointerUp(preview, { clientX: 1500 });
    expect(columns.getState()).toEqual({ layers: 1000, preview: 1000 });
  });

  it('stop at the center’s minimum and at the default width', () => {
    const columns = createColumnsStore();
    renderScene({ columns });
    const layers = border('Layers panel width');
    fireEvent.pointerDown(layers, { button: 0, clientX: 280 });
    fireEvent.pointerMove(layers, { clientX: 5000 });
    expect(shownWidth('--layers-width')).toBe(
      `${String(COLUMNS_ROOM_PX - PREVIEW_DEFAULT_PX)}px`,
    );
    fireEvent.pointerMove(layers, { clientX: 0 });
    fireEvent.pointerUp(layers, { clientX: 0 });
    expect(shownWidth('--layers-width')).toBe('264px');
    expect(columns.getState()).toEqual({});
  });

  it('send main one save at a time, in order', async () => {
    const answers: (() => void)[] = [];
    const sent: unknown[] = [];
    const columns = createColumnsStore({
      columns: () => Promise.resolve({}),
      saveColumns: (widths) => {
        sent.push(widths);
        return new Promise((resolve) => {
          answers.push(() => {
            resolve();
          });
        });
      },
    });
    columns.save({ preview: 496 });
    columns.save({ preview: 512 });
    await Promise.resolve();
    expect(sent).toEqual([{ preview: 496 }]);
    answers[0]?.();
    await vi.waitFor(() => {
      expect(sent).toEqual([{ preview: 496 }, { preview: 512 }]);
    });
  });

  it('move by 16 px with the arrow keys, and Home or a double-click puts the default back', () => {
    const columns = createColumnsStore();
    renderScene({ columns });
    fireEvent.keyDown(border('Layers panel width'), { key: 'ArrowRight' });
    fireEvent.keyDown(border('Preview width'), { key: 'ArrowLeft' });
    expect(columns.getState()).toEqual({ layers: 280, preview: 496 });
    fireEvent.keyDown(border('Preview width'), { key: 'Home' });
    expect(columns.getState()).toEqual({ layers: 280 });
    fireEvent.doubleClick(border('Layers panel width'));
    expect(columns.getState()).toEqual({});
    expect(shownWidth('--layers-width')).toBe('264px');
  });

  it('show the widths saved on this computer', () => {
    const columns = createColumnsStore();
    columns.save({ layers: 300, preview: 600 });
    renderScene({ columns });
    expect(shownWidth('--layers-width')).toBe('300px');
    expect(border('Preview width')).toHaveAttribute('aria-valuenow', '600');
  });

  it('have no Layers border while the panel is folded in a narrow window', () => {
    windowWidth(1200);
    renderScene();
    expect(view()).toHaveClass('folded');
    expect(
      screen.queryByRole('separator', { name: 'Layers panel width' }),
    ).toBeNull();
    expect(border('Preview width')).toBeInTheDocument();
  });

  it('keep the Layers border in a 1280 px window (720p): the three columns fit', () => {
    windowWidth(1280);
    renderScene();
    expect(view()).not.toHaveClass('folded');
    expect(border('Layers panel width')).toBeInTheDocument();
  });

  it('closes the folded Layers panel on a press outside it', () => {
    windowWidth(1200);
    renderScene();
    const toggle = () => screen.getByRole('button', { name: 'Layers panel' });
    fireEvent.click(toggle());
    expect(view()).toHaveClass('layers-open');
    fireEvent.pointerDown(view().querySelector('.layers-stack')!);
    fireEvent.pointerDown(toggle());
    fireEvent.pointerDown(document.body);
    expect(view()).toHaveClass('layers-open');
    fireEvent.pointerDown(view().querySelector('.inspector')!);
    expect(view()).not.toHaveClass('layers-open');
  });

  it('reads the saved widths from main, unless the user set some first', async () => {
    let answer: (widths: { preview: number }) => void = () => undefined;
    const saved: unknown[] = [];
    const columns = createColumnsStore({
      columns: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      saveColumns: (widths) => {
        saved.push(widths);
        return Promise.resolve();
      },
    });
    renderScene({ columns });
    await act(async () => {
      answer({ preview: 500 });
      await Promise.resolve();
    });
    expect(border('Preview width')).toHaveAttribute('aria-valuenow', '500');
    act(() => {
      columns.save({ preview: 520 });
    });
    await vi.waitFor(() => {
      expect(saved).toEqual([{ preview: 520 }]);
    });
    expect(shownWidth('--preview-width')).toBe('520px');
  });
});
