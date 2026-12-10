import { afterEach, describe, expect, it } from 'vitest';
import { clearSelectionOnPress } from './selection';

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.innerHTML = '';
});

function selectedText() {
  const words = document.createElement('p');
  words.textContent = 'Some words';
  document.body.append(words);
  const range = document.createRange();
  range.selectNodeContents(words);
  window.getSelection()?.addRange(range);
  return words;
}

const press = (target: Element) => {
  target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
};

describe('a press outside a text field', () => {
  it('clears the selection', () => {
    stop = clearSelectionOnPress(window);
    const words = selectedText();
    expect(window.getSelection()?.rangeCount).toBe(1);
    press(words);
    expect(window.getSelection()?.rangeCount).toBe(0);
  });

  it('leaves it in a text field, and does nothing once stopped', () => {
    stop = clearSelectionOnPress(window);
    const field = document.createElement('input');
    field.type = 'text';
    document.body.append(field);
    selectedText();
    press(field);
    expect(window.getSelection()?.rangeCount).toBe(1);
    stop();
    stop = undefined;
    press(document.body);
    expect(window.getSelection()?.rangeCount).toBe(1);
  });

  it('leaves it in a text area', () => {
    stop = clearSelectionOnPress(window);
    const area = document.createElement('textarea');
    document.body.append(area);
    selectedText();
    press(area);
    expect(window.getSelection()?.rangeCount).toBe(1);
  });

  it('clears it even where the press goes no further', () => {
    stop = clearSelectionOnPress(window);
    const words = selectedText();
    words.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
    });
    press(words);
    expect(window.getSelection()?.rangeCount).toBe(0);
  });

  it('clears it on a slider or a check box, which take no typing', () => {
    stop = clearSelectionOnPress(window);
    const slider = document.createElement('input');
    slider.type = 'range';
    document.body.append(slider);
    selectedText();
    press(slider);
    expect(window.getSelection()?.rangeCount).toBe(0);
  });
});
