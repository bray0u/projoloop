import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CommitResult } from '../../domain/project-store';
import { handlerErrorsOf } from '../test-kit';
import { numberFormat } from './field-formats';
import { labelUnit, NumberField, shownUnit, ValueBox } from './ValueField';

const ok: CommitResult = { ok: true };

describe('labelUnit', () => {
  it('takes the unit written at the end of a label, in parentheses', () => {
    expect(labelUnit('Depth (%)')).toEqual({ name: 'Depth', unit: '%' });
    expect(labelUnit('Transition length (beats)')).toEqual({
      name: 'Transition length',
      unit: 'beats',
    });
  });

  it('leaves a label without one as it is', () => {
    expect(labelUnit('Position')).toEqual({ name: 'Position' });
    expect(labelUnit('Low (bass) band')).toEqual({ name: 'Low (bass) band' });
    expect(labelUnit('()')).toEqual({ name: '()' });
  });

  it('takes one short word only: a note is not a unit', () => {
    expect(labelUnit('Offset (frames)')).toEqual({
      name: 'Offset',
      unit: 'frames',
    });
    expect(labelUnit('Angle (degrees)')).toEqual({ name: 'Angle (degrees)' });
    expect(labelUnit('Level (no feedback)')).toEqual({
      name: 'Level (no feedback)',
    });
  });
});

describe('shownUnit', () => {
  it('is the unit asked for, else the label’s, else percent for a shown fraction', () => {
    expect(shownUnit('Change after', 1, 'bars')).toEqual({
      name: 'Change after',
      unit: 'bars',
      full: 'Change after (bars)',
    });
    expect(shownUnit('Delay (ms)', 1, undefined)).toEqual({
      name: 'Delay',
      unit: 'ms',
      full: 'Delay (ms)',
    });
    expect(shownUnit('Minimum', 100, undefined)).toEqual({
      name: 'Minimum',
      unit: '%',
      full: 'Minimum (%)',
    });
    expect(shownUnit('Position', 1, undefined)).toEqual({
      name: 'Position',
      unit: undefined,
      full: 'Position',
    });
  });
});

describe('Escape in a value field', () => {
  function setup() {
    const above = vi.fn();
    render(
      <div onKeyDown={above}>
        <NumberField
          label="Depth"
          value={0.4}
          range={{ min: 0, max: 1 }}
          onCommit={vi.fn(() => ok)}
        />
      </div>,
    );
    return { above, box: screen.getByRole('textbox', { name: 'Depth' }) };
  }

  it('restores typed text and stops there', () => {
    const { above, box } = setup();
    const errors = handlerErrorsOf(() => {
      fireEvent.change(box, { target: { value: '0.9' } });
      fireEvent.keyDown(box, { key: 'Escape' });
    });
    expect(box).toHaveValue('0.4');
    expect(above).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it('goes on to what is around it with nothing typed', () => {
    const { above, box } = setup();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(above).toHaveBeenCalledTimes(1);
    fireEvent.change(box, { target: { value: '0.9' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(above).toHaveBeenCalledTimes(2);
  });

  it('lets every other key through while text is typed', () => {
    const { above, box } = setup();
    fireEvent.change(box, { target: { value: '0.9' } });
    fireEvent.keyDown(box, { key: 'a' });
    expect(above).toHaveBeenCalledTimes(1);
  });
});

describe('Escape in a box shown only while typing', () => {
  it('ends it and stops there, with or without typed text', () => {
    const above = vi.fn();
    const onCancel = vi.fn();
    render(
      <div onKeyDown={above}>
        <ValueBox
          name="Name"
          value={1}
          format={numberFormat(1)}
          problem="A number."
          onCommit={vi.fn(() => ok)}
          onCancel={onCancel}
        />
      </div>,
    );
    const box = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.change(box, { target: { value: '2' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(box).toHaveValue('1');
    fireEvent.keyDown(box, { key: 'a' });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(above).toHaveBeenCalledTimes(1);
  });
});

describe('a refused value', () => {
  it('says the On Air reason instead of the field’s own problem', () => {
    render(
      <NumberField
        label="Depth"
        value={0.4}
        range={{ min: 0, max: 1 }}
        problem="Type 0 to 1."
        onCommit={() => ({ ok: false, blocked: true, reasons: ['On Air…'] })}
      />,
    );
    const box = screen.getByRole('textbox', { name: 'Depth' });
    fireEvent.change(box, { target: { value: '0.5' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('On Air…');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Type 0 to 1.');
  });
});

describe('NumberField', () => {
  const field = (label: string, scale = 1, unit?: string) =>
    render(
      <NumberField
        label={label}
        value={0.4}
        range={{ min: 0, max: 1 }}
        scale={scale}
        unit={unit}
        onCommit={vi.fn(() => ok)}
      />,
    );

  it('shows its unit inside the field, after the number, and not in its label', () => {
    field('Depth (%)', 100);
    const box = screen.getByRole('textbox', { name: 'Depth (%)' });
    expect(box).toHaveValue('40');
    const unit = screen.getByText('%');
    expect(unit).toHaveClass('unit');
    expect(unit).toHaveAttribute('aria-hidden', 'true');
    expect(unit.parentElement).toHaveClass('unit-box');
    expect(unit.parentElement).toContainElement(box);
    expect(unit.parentElement).toHaveStyle({ '--unit-chars': '1' });
    expect(screen.getByText('Depth')).toBeVisible();
    expect(screen.queryByText('Depth (%)')).toBeNull();
  });

  it('is a plain box without a unit', () => {
    field('Position');
    const box = screen.getByRole('textbox', { name: 'Position' });
    expect(box.parentElement).not.toHaveClass('unit-box');
    expect(document.querySelector('.unit')).toBeNull();
  });

  it('shows a unit it is given', () => {
    field('Seconds', 1, 's');
    expect(screen.getByRole('textbox', { name: 'Seconds (s)' })).toHaveValue(
      '0.4',
    );
    expect(screen.getByText('s')).toHaveClass('unit');
  });
});
