import { createEvent, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderScene } from '../test-kit';

const inspector = () =>
  screen.getByRole('complementary', { name: 'Inspector' });
const settingRow = (name: string) =>
  within(inspector())
    .getByRole('slider', { name })
    .closest<HTMLElement>('.setting')!;
const gripOf = (meter: string) =>
  screen
    .getByRole('meter', { name: meter })
    .closest('.audio-reading')!
    .querySelector<HTMLElement>('.grip')!;
const beatGrip = () => gripOf('Beat');
const reactButton = (name: string) =>
  within(settingRow(name)).getByRole('button', { name: /^React: / });

function startBeat(grip = beatGrip()) {
  fireEvent.dragStart(grip, {
    dataTransfer: {
      setDragImage: vi.fn(),
      setData: vi.fn(),
      effectAllowed: '',
    },
  });
}

describe('dragging an audio reading onto a setting', () => {
  it('gives each reading of the Audio block a grip', () => {
    renderScene({ select: 'layer', clock: true });
    expect(beatGrip()).toHaveAttribute('draggable', 'true');
  });

  it('marks the number setting under the pointer, and makes its reaction on the drop, its panel open', () => {
    const { layer, store } = renderScene({ select: 'layer', clock: true });
    startBeat();
    const over = createEvent.dragOver(settingRow('Opacity (%)'), {
      dataTransfer: { dropEffect: '' },
    });
    fireEvent(settingRow('Opacity (%)'), over);
    expect(over.defaultPrevented).toBe(true);
    expect(settingRow('Opacity (%)')).toHaveClass('reading-over');
    fireEvent.drop(settingRow('Opacity (%)'), {
      dataTransfer: { dropEffect: '' },
    });
    expect(layer().reactions).toEqual([
      expect.objectContaining({
        target: { owner: layer().id, key: 'opacity' },
        signal: 'beat',
        input: null,
      }),
    ]);
    expect(reactButton('Opacity (%)')).toHaveAttribute('aria-expanded', 'true');
    expect(settingRow('Opacity (%)')).not.toHaveClass('reading-over');
    store.undo();
    expect(layer().reactions).toEqual([]);
  });

  it('makes a Bar ramp from the Bar line: Depth 100%, 1 bar', () => {
    const { layer } = renderScene({ select: 'layer', clock: true });
    startBeat(gripOf('Bar'));
    fireEvent.dragOver(settingRow('Opacity (%)'), {
      dataTransfer: { dropEffect: '' },
    });
    fireEvent.drop(settingRow('Opacity (%)'), {
      dataTransfer: { dropEffect: '' },
    });
    expect(layer().reactions).toEqual([
      expect.objectContaining({
        target: { owner: layer().id, key: 'opacity' },
        signal: 'bar-ramp',
        input: null,
        depth: 1,
        bars: 1,
      }),
    ]);
  });

  it('drops on the last setting marked when released anywhere,', () => {
    const { layer } = renderScene({ select: 'layer', clock: true });
    startBeat();
    fireEvent.dragOver(settingRow('Opacity (%)'), {
      dataTransfer: { dropEffect: '' },
    });
    const away = screen.getByRole('img', { name: 'Preview of Scene 1' });
    fireEvent.dragOver(away, { dataTransfer: { dropEffect: '' } });
    expect(settingRow('Opacity (%)')).toHaveClass('reading-over');
    fireEvent.drop(away, { dataTransfer: { dropEffect: '' } });
    expect(layer().reactions).toHaveLength(1);
  });

  it('drops nothing before a setting was marked', () => {
    const { layer } = renderScene({ select: 'layer', clock: true });
    startBeat();
    const away = screen.getByRole('img', { name: 'Preview of Scene 1' });
    fireEvent.drop(away, { dataTransfer: { dropEffect: '' } });
    expect(layer().reactions).toEqual([]);
  });
});
