import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { columnWidthsSchema, stageHeight } from '../../domain/columns';
import { createColumnsStore } from '../app/columns-store';
import { StageBand } from './StageBand';

function setup(runStageHeight?: number) {
  const columns = createColumnsStore();
  if (runStageHeight !== undefined)
    columns.save({ runSide: 500, runStageHeight });
  render(
    <StageBand columns={columns}>
      <div className="arrange-stage" />
    </StageBand>,
  );
  const border = () => screen.getByRole('separator', { name: 'Stage height' });
  const shown = () =>
    document
      .querySelector<HTMLElement>('.stage-band')!
      .style.getPropertyValue('--stage-height');
  return { columns, border, shown };
}

describe('the stage band', () => {
  it('starts 240 px high, set by the saved height within its limits', () => {
    expect(setup().shown()).toBe('240px');
    expect(stageHeight(80)).toBe(120);
    expect(stageHeight(900)).toBe(640);
    expect(
      columnWidthsSchema.parse({ runStageHeight: -3 }).runStageHeight,
    ).toBeUndefined();
  });

  it('follows its border down while dragged, and saves on release only', () => {
    const { columns, border, shown } = setup(300);
    fireEvent.pointerDown(border(), { button: 0, pointerId: 1, clientY: 400 });
    fireEvent.pointerMove(border(), { pointerId: 1, clientY: 460 });
    expect(shown()).toBe('360px');
    expect(columns.getState().runStageHeight).toBe(300);
    fireEvent.pointerUp(border(), { pointerId: 1 });
    expect(columns.getState()).toEqual({ runSide: 500, runStageHeight: 360 });
    fireEvent.pointerDown(border(), { button: 2, pointerId: 2, clientY: 0 });
    fireEvent.pointerMove(border(), { pointerId: 2, clientY: 100 });
    expect(shown()).toBe('360px');
  });

  it('keeps a click with no move from saving', () => {
    const { columns, border, shown } = setup(300);
    fireEvent.pointerDown(border(), { button: 0, pointerId: 1, clientY: 400 });
    fireEvent.pointerUp(border(), { pointerId: 1 });
    expect(columns.getState().runStageHeight).toBe(300);
    expect(shown()).toBe('300px');
    expect(border()).toHaveAttribute('tabindex', '0');
  });

  it('moves with Up and Down, back to 240 with Home or a double-click', () => {
    const { columns, border, shown } = setup(300);
    fireEvent.keyDown(border(), { key: 'ArrowDown' });
    expect(shown()).toBe('316px');
    fireEvent.keyDown(border(), { key: 'ArrowUp' });
    fireEvent.keyDown(border(), { key: 'ArrowUp' });
    expect(columns.getState().runStageHeight).toBe(284);
    fireEvent.keyDown(border(), { key: 'x' });
    expect(columns.getState().runStageHeight).toBe(284);
    fireEvent.keyDown(border(), { key: 'Home' });
    expect(shown()).toBe('240px');
    fireEvent.keyDown(border(), { key: 'ArrowDown' });
    fireEvent.doubleClick(border());
    expect(columns.getState().runStageHeight).toBeUndefined();
    expect(border()).toHaveAttribute('aria-valuenow', '240');
  });
});
