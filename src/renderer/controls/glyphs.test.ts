import { describe, expect, it } from 'vitest';
import type { Control } from '../../domain/definitions/controls';
import { glyphOf, keycapLabel, shortControlName } from './glyphs';

const button = (index: number): Control => ({ type: 'button', index });
const axis = (index: number): Control => ({ type: 'axis', index });

describe('glyphOf', () => {
  it('draws a key as a keycap with the key as printed', () => {
    expect(glyphOf({ type: 'key', code: 'KeyQ' })).toEqual({
      kind: 'key',
      label: 'Q',
    });
  });

  it.each([
    ['KeyQ', 'Q'],
    ['Digit1', '1'],
    ['Space', 'Space'],
    ['Numpad4', 'Num 4'],
    ['ArrowUp', '↑'],
    ['ArrowDown', '↓'],
    ['ArrowLeft', '←'],
    ['ArrowRight', '→'],
    ['ShiftLeft', 'Shift Left'],
    ['F5', 'F5'],
  ])('prints the key %s as %s', (code, label) => {
    expect(keycapLabel(code)).toBe(label);
  });

  it.each([
    [0, { kind: 'face', label: 'A' }],
    [1, { kind: 'face', label: 'B' }],
    [2, { kind: 'face', label: 'X' }],
    [3, { kind: 'face', label: 'Y' }],
    [4, { kind: 'bumper', label: 'LB' }],
    [5, { kind: 'bumper', label: 'RB' }],
    [6, { kind: 'trigger', label: 'LT' }],
    [7, { kind: 'trigger', label: 'RT' }],
    [8, { kind: 'system', button: 'view' }],
    [9, { kind: 'system', button: 'menu' }],
    [10, { kind: 'stick-press', side: 'L' }],
    [11, { kind: 'stick-press', side: 'R' }],
    [12, { kind: 'dpad', direction: 'up' }],
    [13, { kind: 'dpad', direction: 'down' }],
    [14, { kind: 'dpad', direction: 'left' }],
    [15, { kind: 'dpad', direction: 'right' }],
    [16, { kind: 'system', button: 'guide' }],
  ])('draws standard button %d', (index, glyph) => {
    expect(glyphOf(button(index))).toEqual(glyph);
  });

  it.each([
    [0, { kind: 'stick', side: 'L', axis: 'horizontal' }],
    [1, { kind: 'stick', side: 'L', axis: 'vertical' }],
    [2, { kind: 'stick', side: 'R', axis: 'horizontal' }],
    [3, { kind: 'stick', side: 'R', axis: 'vertical' }],
  ])('draws standard axis %d as a stick', (index, glyph) => {
    expect(glyphOf(axis(index))).toEqual(glyph);
  });

  it('numbers the buttons and axes the standard layout does not name', () => {
    expect(glyphOf(button(17))).toEqual({ kind: 'numbered', label: 'B18' });
    expect(glyphOf(axis(4))).toEqual({ kind: 'numbered', label: 'Ax 5' });
  });

  it('numbers every button and axis of a controller without the standard layout', () => {
    expect(glyphOf(button(0), false)).toEqual({
      kind: 'numbered',
      label: 'B1',
    });
    expect(glyphOf(axis(2), false)).toEqual({
      kind: 'numbered',
      label: 'Ax 3',
    });
  });

  it('draws MIDI controls as an icon, a short code, and the channel', () => {
    expect(glyphOf({ type: 'note', channel: 1, number: 48 })).toEqual({
      kind: 'midi',
      icon: 'pad',
      code: 'C3',
      channel: 1,
    });
    expect(glyphOf({ type: 'cc', channel: 2, number: 21 })).toEqual({
      kind: 'midi',
      icon: 'knob',
      code: 'CC 21',
      channel: 2,
    });
    expect(glyphOf({ type: 'pitch', channel: 16 })).toEqual({
      kind: 'midi',
      icon: 'bend',
      code: 'Bend',
      channel: 16,
    });
  });
});

describe('shortControlName', () => {
  it.each<[Control, string]>([
    [{ type: 'key', code: 'KeyQ' }, 'Q'],
    [button(0), 'A'],
    [button(4), 'LB'],
    [button(7), 'RT'],
    [button(8), 'View'],
    [button(10), 'Left stick press'],
    [axis(0), 'Left stick horizontal'],
    [{ type: 'note', channel: 1, number: 48 }, 'Note C3 ch 1'],
    [{ type: 'cc', channel: 1, number: 21 }, 'CC 21 ch 1'],
    [{ type: 'pitch', channel: 3 }, 'Bend ch 3'],
  ])('names %j as %s', (control, name) => {
    expect(shortControlName(control)).toBe(name);
  });

  it('keeps the numbered name of a non-standard controller', () => {
    expect(shortControlName(button(7), false)).toBe('Button 8');
    expect(shortControlName(axis(0), false)).toBe('Axis 1');
  });
});
