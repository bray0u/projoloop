import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CodeBox } from './CodeBox';

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox');

describe('CodeBox', () => {
  it('numbers the lines from 1, with one more row than lines', () => {
    const { container } = render(
      <CodeBox label="Code" value={'a\nb\nc'} bad={new Set()} maxLength={10} />,
    );
    expect(
      [...container.querySelectorAll('.code-nums span')].map(
        (line) => line.textContent,
      ),
    ).toEqual(['1', '2', '3']);
    expect(box()).toHaveAttribute('rows', '4');
    expect(box().maxLength).toBe(10);
    expect(box()).toHaveAccessibleName('Code');
    expect(box()).toHaveAttribute('spellcheck', 'false');
    expect(box()).toHaveAttribute('wrap', 'off');
  });

  it('marks the bad lines only, and draws no marks without one', () => {
    const { container, rerender } = render(
      <CodeBox label="Code" value={'a\nb'} bad={new Set()} maxLength={10} />,
    );
    expect(container.querySelector('.code-marks')).toBeNull();
    expect(container.querySelector('.bad')).toBeNull();
    rerender(
      <CodeBox label="Code" value={'a\nb'} bad={new Set([2])} maxLength={10} />,
    );
    const marked = (list: string) =>
      [...container.querySelectorAll(`${list} span`)].map((line) =>
        line.classList.contains('bad'),
      );
    expect(marked('.code-nums')).toEqual([false, true]);
    expect(marked('.code-marks')).toEqual([false, true]);
  });

  it('is saved text that can be typed in, unless told otherwise', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CodeBox
        label="Code"
        value="a"
        bad={new Set()}
        maxLength={10}
        onChange={onChange}
      />,
    );
    expect(box()).not.toHaveAttribute('data-uncommitted');
    expect(box()).not.toHaveAttribute('readonly');
    fireEvent.change(box(), { target: { value: 'ab' } });
    expect(onChange).toHaveBeenCalledWith('ab');
    rerender(
      <CodeBox
        label="Code"
        value="a"
        bad={new Set()}
        maxLength={10}
        uncommitted
        readOnly
      />,
    );
    expect(box()).toHaveAttribute('data-uncommitted');
    expect(box()).toHaveAttribute('readonly');
    fireEvent.change(box(), { target: { value: 'abc' } });
  });
});
