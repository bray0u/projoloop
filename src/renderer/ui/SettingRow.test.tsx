import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CommitResult } from '../../domain/project-store';
import {
  markLeft,
  NumberRow,
  RowPanels,
  sliderStep,
  SwitchRow,
  useRowPanel,
} from './SettingRow';

describe('sliderStep', () => {
  it.each([
    [100, false, 1],
    [360, false, 1],
    [99.9, false, 0.1],
    [10, false, 0.1],
    [9.9, false, 0.01],
    [1, false, 0.01],
    [4, true, 1],
  ])('over %d units (whole: %s) is %d', (span, whole, step) => {
    expect(sliderStep(span, whole)).toBe(step);
  });
});

const ok: CommitResult = { ok: true };

function row(
  props: Partial<Parameters<typeof NumberRow>[0]> = {},
  onCommit = vi.fn<(value: number, gesture?: object) => CommitResult>(() => ok),
) {
  render(
    <NumberRow
      label="Amount (%)"
      value={0.5}
      range={{ min: 0, max: 1 }}
      scale={100}
      onCommit={onCommit}
      {...props}
    />,
  );
  return {
    onCommit,
    slider: screen.getByRole('slider', { name: 'Amount (%)' }),
    box: screen.getByRole('textbox', { name: 'Amount (%)' }),
  };
}

describe('the live mark’s place on the track', () => {
  const at = (along: number) => `calc(9px + ${String(along)} * (100% - 18px))`;
  it('is the share of the range, from its minimum', () => {
    expect(markLeft(0.5, { min: -1, max: 3 }, false)).toBe(at(0.375));
  });

  it('is the start of a range with no span', () => {
    expect(markLeft(1, { min: 1, max: 1 }, false)).toBe(at(0));
  });
});

describe('NumberRow', () => {
  it('runs a Log slider over a thousand steps of one', () => {
    const { slider } = row({
      range: { min: 0.01, max: 10 },
      value: 1,
      scale: 1,
      curve: { curve: 'log' },
    });
    expect(slider).toHaveAttribute('max', '1000');
    expect(slider).toHaveAttribute('step', '1');
  });

  it('scales a range that does not start at 0, and steps over its span', () => {
    const { slider } = row({ range: { min: -0.25, max: 0.25 }, value: 0 });
    expect(slider).toHaveAttribute('min', '-25');
    expect(slider).toHaveAttribute('max', '25');
    expect(slider).toHaveAttribute('step', '0.1');
  });

  it('shows the value on a slider and in a box, in the shown unit', () => {
    const { slider, box } = row();
    expect(slider).toHaveValue('50');
    expect(slider).toHaveAttribute('min', '0');
    expect(slider).toHaveAttribute('max', '100');
    expect(slider).toHaveAttribute('step', '1');
    expect(box).toHaveValue('50');
    expect(screen.getByText('Amount')).toHaveAttribute(
      'data-tip',
      'Amount (%)',
    );
  });

  it('shows its unit once: inside the field, after the number', () => {
    const { box } = row();
    const unit = screen.getByText('%');
    expect(unit).toHaveClass('unit');
    expect(unit.parentElement).toContainElement(box);
    expect(screen.queryByText('Amount (%)')).toBeNull();
  });

  it('shows the unit it is given, and none for a plain number', () => {
    render(
      <NumberRow
        label="Change after"
        unit="bars"
        value={4}
        range={{ min: 1, max: 64 }}
        whole
        onCommit={vi.fn(() => ok)}
      />,
    );
    expect(screen.getByRole('slider', { name: 'Change after (bars)' })).toBe(
      document.querySelector('input[type=range]'),
    );
    expect(screen.getByText('bars')).toHaveClass('unit');
    render(
      <NumberRow
        label="Position"
        value={0.5}
        range={{ min: 0, max: 1 }}
        onCommit={vi.fn(() => ok)}
      />,
    );
    const plain = screen.getByRole('textbox', { name: 'Position' });
    expect(plain.parentElement).not.toHaveClass('unit-box');
  });

  it('moves by the step it is given', () => {
    render(
      <NumberRow
        label="Transition length (beats)"
        value={2}
        range={{ min: 0.25, max: 16 }}
        step={0.25}
        onCommit={vi.fn(() => ok)}
      />,
    );
    expect(
      screen.getByRole('slider', { name: 'Transition length (beats)' }),
    ).toHaveAttribute('step', '0.25');
  });

  it('steps by hundredths on a narrow range, by ones for whole numbers', () => {
    const narrow = row({ scale: 1, value: 0.25 });
    expect(narrow.slider).toHaveAttribute('step', '0.01');
    expect(narrow.slider).toHaveAttribute('max', '1');
    expect(narrow.slider).toHaveValue('0.25');
    const whole = row({
      label: 'Frames',
      scale: 1,
      value: 2,
      range: { min: 1, max: 8 },
      whole: true,
    });
    expect(screen.getByRole('slider', { name: 'Frames' })).toHaveAttribute(
      'step',
      '1',
    );
    expect(whole.onCommit).not.toHaveBeenCalled();
  });

  it('commits each move of a drag with the same gesture, and a new one after the release', () => {
    const { slider, onCommit } = row();
    fireEvent.change(slider, { target: { value: '40' } });
    fireEvent.change(slider, { target: { value: '30' } });
    expect(onCommit.mock.calls.map(([value]) => value)).toEqual([0.4, 0.3]);
    const gestures = () => onCommit.mock.calls.map(([, gesture]) => gesture);
    expect(gestures()[0]).toBeTypeOf('object');
    expect(gestures()[1]).toBe(gestures()[0]);
    for (const release of [
      () => fireEvent.pointerUp(slider),
      () => fireEvent.keyUp(slider, { key: 'ArrowLeft' }),
      () => fireEvent.blur(slider),
    ]) {
      const before = gestures().at(-1);
      release();
      fireEvent.change(slider, { target: { value: '20' } });
      expect(gestures().at(-1)).toBeTypeOf('object');
      expect(gestures().at(-1)).not.toBe(before);
    }
  });

  it('commits a typed value without a gesture, and says why one is refused', () => {
    const { box, onCommit } = row();
    fireEvent.change(box, { target: { value: '25' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onCommit).toHaveBeenLastCalledWith(0.25);
    onCommit.mockReturnValueOnce({ ok: false, reasons: ['Too much'] });
    fireEvent.change(box, { target: { value: '250' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a number from 0 to 100.',
    );
    expect(box).toHaveAttribute('aria-invalid', 'true');
  });

  it('says why a drag is refused, until the slider is left', () => {
    const { slider, onCommit } = row();
    onCommit.mockReturnValue({
      ok: false,
      reasons: ['On Air: go Off Air to edit.'],
      blocked: true,
    });
    fireEvent.change(slider, { target: { value: '40' } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'On Air: go Off Air to edit.',
    );
    fireEvent.pointerUp(slider);
    expect(screen.getByRole('alert')).toBeVisible();
    fireEvent.blur(slider);
    expect(screen.queryByRole('alert')).toBeNull();
    onCommit.mockReturnValue(ok);
    fireEvent.change(slider, { target: { value: '40' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows its buttons after the value, and its notes under the row', () => {
    row({
      actions: <button type="button">React</button>,
      children: <p>Timeline drives this setting.</p>,
    });
    const line = screen.getByRole('slider').parentElement!;
    expect(line).toHaveClass('setting-row');
    expect([...line.children].at(-1)).toHaveTextContent('React');
    const note = screen.getByText('Timeline drives this setting.');
    expect(note.parentElement).toBe(line.parentElement);
    expect(note.parentElement).toHaveClass('setting');
  });

  it('says why a typed value is refused under the row, its buttons staying on it', () => {
    const { box, onCommit } = row({
      actions: <button type="button">React</button>,
    });
    onCommit.mockReturnValue({ ok: false, reasons: ['Out of range'] });
    fireEvent.change(box, { target: { value: '999' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    const line = screen.getByRole('slider').parentElement!;
    expect([...line.children].at(-1)).toHaveTextContent('React');
    expect(screen.getByRole('alert').parentElement).toBe(line.parentElement);
  });
});

describe('SwitchRow', () => {
  it('is a labeled switch with its buttons and its notes', () => {
    const onChange = vi.fn();
    render(
      <SwitchRow
        label="Visible"
        checked
        onChange={onChange}
        actions={<button type="button">Bind</button>}
      >
        <p>A note</p>
      </SwitchRow>,
    );
    const box = screen.getByRole('checkbox', { name: 'Visible' });
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(false);
    expect(box.parentElement).toHaveClass('setting-row', 'setting-switch');
    expect([...box.parentElement!.children].at(-1)).toHaveTextContent('Bind');
    expect(screen.getByText('A note').parentElement).toHaveClass('setting');
  });
});

function Panel({ id }: { id: string }) {
  const panel = useRowPanel(id);
  return (
    <div>
      <button type="button" onClick={panel.toggle}>
        Toggle {id}
      </button>
      <button type="button" onClick={panel.show}>
        Show {id}
      </button>
      <button type="button" onClick={panel.close}>
        Close {id}
      </button>
      {panel.open && <p>Panel {id}</p>}
    </div>
  );
}
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const shown = () =>
  screen.queryAllByText(/^Panel /).map((panel) => panel.textContent);

describe('row panels', () => {
  it('share one open panel inside RowPanels: opening one closes the other', () => {
    render(
      <RowPanels>
        <Panel id="a" />
        <Panel id="b" />
      </RowPanels>,
    );
    expect(shown()).toEqual([]);
    press('Toggle a');
    expect(shown()).toEqual(['Panel a']);
    press('Show b');
    expect(shown()).toEqual(['Panel b']);
    press('Show b');
    expect(shown()).toEqual(['Panel b']);
    press('Toggle b');
    expect(shown()).toEqual([]);
    press('Show a');
    press('Close b');
    expect(shown()).toEqual([]);
  });

  it('each keep their own outside RowPanels', () => {
    render(
      <>
        <Panel id="a" />
        <Panel id="b" />
      </>,
    );
    press('Toggle a');
    press('Toggle b');
    expect(shown()).toEqual(['Panel a', 'Panel b']);
    press('Close a');
    expect(shown()).toEqual(['Panel b']);
  });
});
