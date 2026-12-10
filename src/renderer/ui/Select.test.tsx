import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { placeOf, Select, type SelectProps } from './Select';

const UNITS = [
  { value: 'seconds', name: 'Seconds' },
  { value: 'frames', name: 'Frames' },
  { value: 'beats', name: 'Beats' },
];

function setup(props: Partial<SelectProps> = {}) {
  const chosen: string[] = [];
  render(
    <>
      <Select
        label="Unit"
        value="frames"
        choices={UNITS}
        onChange={(value) => chosen.push(value)}
        {...props}
      />
      <button type="button">Elsewhere</button>
    </>,
  );
  const box = screen.getByRole('combobox');
  const list = () => screen.queryByRole('listbox');
  const option = (name: string) =>
    within(list()!).getByRole('option', { name });
  const lines = () =>
    within(list()!)
      .getAllByRole('option')
      .map((line) => line.textContent);
  const press = (key: string) =>
    fireEvent.keyDown(document.activeElement!, { key });
  return { chosen, box, list, option, lines, press };
}

describe('where the list opens', () => {
  const side = { position: 'fixed', left: 10, width: 200 };
  const box = (top: number) => ({
    top,
    bottom: top + 30,
    left: 10,
    width: 200,
  });

  it('opens under its box, down to 8 px from the window’s edge', () => {
    expect(placeOf(box(100), 800)).toEqual({
      ...side,
      top: 130,
      maxHeight: 662,
    });
  });

  it('opens above when under it is short and above is roomier', () => {
    expect(placeOf(box(600), 700)).toEqual({
      ...side,
      bottom: 100,
      maxHeight: 592,
    });
  });

  it('stays under with 160 px or more below, however roomy above is', () => {
    expect(placeOf(box(500), 698)).toMatchObject({ top: 530, maxHeight: 160 });
    expect(placeOf(box(500), 800)).toMatchObject({ top: 530 });
  });

  it('stays under when above is no roomier', () => {
    expect(placeOf(box(108), 246)).toMatchObject({ top: 138, maxHeight: 100 });
  });
});

describe('Select', () => {
  it('has its class, then the caller’s own', () => {
    const { box } = setup();
    expect(box.parentElement).toHaveAttribute('class', 'select');
  });

  it('keeps the caller’s class after its own', () => {
    const { box } = setup({ className: 'wide' });
    expect(box.parentElement).toHaveAttribute('class', 'select wide');
  });

  it('opens only on the Up and Down arrows, not on a letter', () => {
    const { box, list } = setup();
    fireEvent.keyDown(box, { key: 'b' });
    expect(list()).toBeNull();
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(list()).not.toBeNull();
  });

  it('keeps its lines out of the Tab order', () => {
    const { box, option } = setup();
    fireEvent.click(box);
    expect(option('Seconds')).toHaveAttribute('tabindex', '-1');
  });

  it('stops watching scrolls once closed', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const { box } = setup();
    fireEvent.click(box);
    const watch = added.mock.calls.find(([type]) => type === 'scroll');
    expect(watch).toBeDefined();
    fireEvent.click(box);
    expect(removed).toHaveBeenCalledWith('scroll', watch![1], true);
    added.mockRestore();
    removed.mockRestore();
  });

  it('jumps to a letter typed alone, not with Ctrl or Cmd', () => {
    const { box, option, press } = setup();
    fireEvent.click(box);
    expect(option('Frames')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'b', ctrlKey: true });
    expect(option('Frames')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'b', metaKey: true });
    expect(option('Frames')).toHaveFocus();
    press('b');
    expect(option('Beats')).toHaveFocus();
  });

  it('shows the chosen one in its box, with an arrow, named by its label', () => {
    const { box } = setup();
    expect(screen.getByRole('combobox', { name: 'Unit' })).toBe(box);
    expect(box).toHaveTextContent('Frames');
    expect(box).toHaveValue('frames');
    expect(box.querySelector('svg')).not.toBeNull();
    expect(box).toHaveAttribute('aria-haspopup', 'listbox');
    expect(box).toBeEnabled();
  });

  it('is closed until its box is pressed, then focuses the chosen one', () => {
    const { box, list, option, lines } = setup();
    expect(list()).toBeNull();
    expect(box).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(box);
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox', { name: 'Unit' })).toBe(list());
    expect(lines()).toEqual(['Seconds', 'Frames', 'Beats']);
    expect(option('Frames')).toHaveFocus();
    fireEvent.click(box);
    expect(list()).toBeNull();
  });

  it('opens with the down and up arrows too', () => {
    const { box, list } = setup();
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(list()).not.toBeNull();
    fireEvent.click(box);
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(list()).not.toBeNull();
  });

  it('marks the chosen one, and only it', () => {
    const { box, list, option } = setup();
    fireEvent.click(box);
    expect(
      within(list()!)
        .getAllByRole('option')
        .map((line) => line.getAttribute('aria-selected')),
    ).toEqual(['false', 'true', 'false']);
    expect(option('Frames').querySelector('svg')).not.toBeNull();
    expect(option('Seconds').querySelector('svg')).toBeNull();
  });

  it('hears the value chosen, closes, and gives the focus back', () => {
    const { chosen, box, list, option } = setup();
    fireEvent.click(box);
    fireEvent.click(option('Seconds'));
    expect(chosen).toEqual(['seconds']);
    expect(list()).toBeNull();
    expect(box).toHaveFocus();
  });

  it('closes without a word when the chosen one is chosen again', () => {
    const { chosen, box, list, option } = setup();
    fireEvent.click(box);
    fireEvent.click(option('Frames'));
    expect(chosen).toEqual([]);
    expect(list()).toBeNull();
  });

  it('tells a pick of the chosen one when told to repick', () => {
    const { chosen, box, list, option } = setup({ repick: true });
    fireEvent.click(box);
    fireEvent.click(option('Frames'));
    expect(chosen).toEqual(['frames']);
    expect(list()).toBeNull();
  });

  it('puts a first line before the choices, worth nothing', () => {
    const { chosen, box, option, lines } = setup({ first: { name: 'None' } });
    fireEvent.click(box);
    expect(lines()).toEqual(['None', 'Seconds', 'Frames', 'Beats']);
    fireEvent.click(option('None'));
    expect(chosen).toEqual(['']);
  });

  it('shows a first line that asks, which can’t be chosen', () => {
    const { chosen, box, option } = setup({
      value: '',
      first: { name: 'Choose…', disabled: true },
    });
    expect(box).toHaveTextContent('Choose…');
    expect(box).toHaveValue('');
    fireEvent.click(box);
    expect(option('Choose…')).toHaveAttribute('aria-disabled', 'true');
    expect(option('Seconds')).toHaveFocus();
    fireEvent.click(option('Choose…'));
    expect(chosen).toEqual([]);
  });

  it('shows a choice that can’t be chosen, and the arrows skip it', () => {
    const { chosen, box, option, press } = setup({
      value: 'seconds',
      choices: [UNITS[0]!, { ...UNITS[1]!, disabled: true }, UNITS[2]!],
    });
    fireEvent.click(box);
    expect(option('Seconds')).toHaveAttribute('aria-disabled', 'false');
    expect(option('Frames')).toHaveAttribute('aria-disabled', 'true');
    press('ArrowDown');
    expect(option('Beats')).toHaveFocus();
    fireEvent.click(option('Frames'));
    expect(chosen).toEqual([]);
    expect(option('Frames')).toBeVisible();
  });

  it('shows nothing in its box for a value no line is worth', () => {
    const { box, option } = setup({ value: 'gone' });
    expect(box).toHaveTextContent('');
    fireEvent.click(box);
    expect(option('Seconds')).toHaveFocus();
  });

  it('moves between its choices with the arrows, Home, and End', () => {
    const { box, option, press } = setup();
    fireEvent.click(box);
    press('ArrowDown');
    expect(option('Beats')).toHaveFocus();
    press('Home');
    expect(option('Seconds')).toHaveFocus();
    press('End');
    expect(option('Beats')).toHaveFocus();
    press('ArrowUp');
    expect(option('Frames')).toHaveFocus();
  });

  it('jumps to the next choice that starts with a typed letter', () => {
    const { box, option, press } = setup({
      choices: [...UNITS, { value: 'bars', name: 'Bars' }],
    });
    fireEvent.click(box);
    press('b');
    expect(option('Beats')).toHaveFocus();
    press('B');
    expect(option('Bars')).toHaveFocus();
    press('b');
    expect(option('Beats')).toHaveFocus();
    press('x');
    expect(option('Beats')).toHaveFocus();
  });

  it('closes on Escape without closing what is around it', () => {
    const { box, list, press } = setup();
    const outer = vi.fn();
    document.body.addEventListener('keydown', outer);
    fireEvent.click(box);
    press('Escape');
    expect(list()).toBeNull();
    expect(box).toHaveFocus();
    expect(outer).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(outer).toHaveBeenCalledTimes(1);
    document.body.removeEventListener('keydown', outer);
  });

  it('closes when the focus leaves it, without taking the focus back', () => {
    const { box, list, option } = setup();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    fireEvent.click(box);
    fireEvent.blur(option('Frames'), { relatedTarget: option('Seconds') });
    expect(list()).not.toBeNull();
    elsewhere.focus();
    fireEvent.blur(option('Frames'), { relatedTarget: elsewhere });
    expect(list()).toBeNull();
    expect(elsewhere).toHaveFocus();
  });

  it('closes when what holds it scrolls: not its own list, nor a panel elsewhere', () => {
    const { box, list } = setup();
    const elsewhere = document.body.appendChild(document.createElement('div'));
    let top = 100;
    box.getBoundingClientRect = () => ({ top, left: 20 }) as DOMRect;
    fireEvent.click(box);
    top = 60;
    fireEvent.scroll(list()!);
    fireEvent.scroll(elsewhere);
    expect(list()).not.toBeNull();
    fireEvent.scroll(document.body);
    expect(list()).toBeNull();
    fireEvent.click(box);
    top = 30;
    fireEvent.scroll(document);
    expect(list()).toBeNull();
    elsewhere.remove();
  });

  it('stays open when a scroll lands with its box where it opened', () => {
    const { box, list } = setup();
    box.getBoundingClientRect = () => ({ top: 100, left: 20 }) as DOMRect;
    fireEvent.click(box);
    fireEvent.scroll(document.body);
    expect(list()).not.toBeNull();
  });

  it('closes when the window changes size', () => {
    const { box, list } = setup();
    fireEvent.click(box);
    fireEvent(window, new Event('resize'));
    expect(list()).toBeNull();
  });

  it('is named by a label beside it, through its id', () => {
    render(
      <>
        <label htmlFor="display">Display</label>
        <Select id="display" value="" choices={[]} onChange={() => undefined} />
      </>,
    );
    const box = screen.getByRole('combobox', { name: 'Display' });
    expect(box).not.toHaveAttribute('aria-label');
    fireEvent.click(box);
    expect(screen.getByRole('listbox', { name: 'Display' })).toBeVisible();
  });

  it('can be off as a whole', () => {
    const { box, list } = setup({ disabled: true });
    expect(box).toBeDisabled();
    fireEvent.click(box);
    expect(list()).toBeNull();
  });

  it('shows a picture before each name, and the chosen one’s in its box', () => {
    const picture = (name: string) => <img alt="" src={`${name}.webp`} />;
    const { box, option } = setup({
      value: 'b',
      choices: [
        { value: 'a', name: 'Scene 1', picture: picture('a') },
        { value: 'b', name: 'Scene 2', picture: picture('b') },
      ],
    });
    expect(box.querySelector('img')).toHaveAttribute('src', 'b.webp');
    fireEvent.click(box);
    expect(option('Scene 1').querySelector('img')).toHaveAttribute(
      'src',
      'a.webp',
    );
  });
});

describe('a box that opens a picker', () => {
  it('opens the picker in place of its list, by a click or an arrow', () => {
    const picker = vi.fn();
    const { box, list, press } = setup({ picker });
    expect(box).toHaveAttribute('aria-haspopup', 'dialog');
    expect(box).toHaveTextContent('Frames');
    fireEvent.click(box);
    expect(list()).toBeNull();
    expect(picker).toHaveBeenCalledTimes(1);
    box.focus();
    press('ArrowDown');
    expect(list()).toBeNull();
    expect(picker).toHaveBeenCalledTimes(2);
  });
});

describe('a list that previews its lines', () => {
  it('tells each line the pointer or the keyboard reaches, then none once it closes', () => {
    const onShow = vi.fn();
    const { box, option, press } = setup({ onShow });
    onShow.mockClear();
    fireEvent.click(box);
    expect(onShow).toHaveBeenLastCalledWith('frames');
    fireEvent.mouseEnter(option('Beats'));
    expect(onShow).toHaveBeenLastCalledWith('beats');
    press('Escape');
    expect(onShow).toHaveBeenLastCalledWith(undefined);
  });

  it('sets a line apart from the ones above it', () => {
    const { box, option } = setup({
      choices: [...UNITS, { value: 'bars', name: 'Bars', apart: true }],
    });
    fireEvent.click(box);
    expect(option('Bars').parentElement).toHaveClass('select-apart');
    expect(option('Beats').parentElement).not.toHaveClass('select-apart');
  });
});
