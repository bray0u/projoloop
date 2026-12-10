import { describe, expect, it } from 'vitest';
import type { Binding } from '../../domain/definitions/controls';
import {
  bindableKey,
  controlName,
  feedbackUnit,
  isTrigger,
  keyName,
  midiFeedback,
  midiReading,
  noteName,
  oscReading,
  padReadings,
} from './readings';
import { mapped } from './engine';
import { moved, pad } from './test-devices';

describe('OSC messages', () => {
  it('reads a number as a position, held between 0 and 1', () => {
    expect(
      oscReading({ address: '/fader1', value: 0.25, button: false }),
    ).toEqual({
      control: { type: 'osc', address: '/fader1' },
      raw: 0.25,
      reports: 'absolute',
    });
    expect(oscReading({ address: '/a', value: 3, button: false }).raw).toBe(1);
    expect(oscReading({ address: '/a', value: -2, button: false }).raw).toBe(0);
  });

  it('reads a press or a release as a button', () => {
    expect(oscReading({ address: '/go', value: 1, button: true })).toEqual({
      control: { type: 'osc', address: '/go' },
      raw: 1,
      reports: 'momentary',
    });
    expect(oscReading({ address: '/go', value: 0, button: true }).raw).toBe(0);
  });

  it('is named by its address', () => {
    expect(controlName({ type: 'osc', address: '/fader1' })).toBe('/fader1');
  });
});

describe('MIDI messages', () => {
  it('reads Note On, Note Off, Control Change, and pitch bend', () => {
    expect(midiReading([0x90, 60, 100])).toEqual({
      control: { type: 'note', channel: 1, number: 60 },
      raw: 100,
    });
    expect(midiReading([0x9f, 60, 0])).toEqual({
      control: { type: 'note', channel: 16, number: 60 },
      raw: 0,
    });
    expect(midiReading([0x82, 61, 64])).toEqual({
      control: { type: 'note', channel: 3, number: 61 },
      raw: 0,
    });
    expect(midiReading([0xb0, 7, 127])).toEqual({
      control: { type: 'cc', channel: 1, number: 7 },
      raw: 127,
    });
    expect(midiReading([0xe1, 0x7f, 0x7f])).toEqual({
      control: { type: 'pitch', channel: 2 },
      raw: 16383,
    });
    expect(midiReading([0xe0, 0, 0x40])?.raw).toBe(8192);
  });

  it('ignores clock, start, stop, sensing, system-exclusive, and other kinds', () => {
    expect(midiReading([0xf8])).toBeUndefined();
    expect(midiReading([0xfa])).toBeUndefined();
    expect(midiReading([0xf0, 1, 2, 0xf7])).toBeUndefined();
    expect(midiReading([0xc0, 5])).toBeUndefined();
    expect(midiReading([0xa0, 60, 10])).toBeUndefined();
    expect(midiReading([0x90])).toBeUndefined();
  });

  it('reads a message cut short of its last byte as 0', () => {
    expect(midiReading([0x90, 60])).toEqual({
      control: { type: 'note', channel: 1, number: 60 },
      raw: 0,
    });
  });

  it('writes feedback for a Note, a Control Change, or pitch bend, clamped', () => {
    expect(midiFeedback({ type: 'note', channel: 2, number: 36 }, 1)).toEqual([
      0x91, 36, 127,
    ]);
    expect(midiFeedback({ type: 'cc', channel: 1, number: 7 }, 0.5)).toEqual([
      0xb0, 7, 64,
    ]);
    expect(midiFeedback({ type: 'cc', channel: 1, number: 7 }, 2)).toEqual([
      0xb0, 7, 127,
    ]);
    expect(midiFeedback({ type: 'cc', channel: 1, number: 7 }, -1)).toEqual([
      0xb0, 7, 0,
    ]);
    expect(midiFeedback({ type: 'pitch', channel: 1 }, 1)).toEqual([
      0xe0, 0x7f, 0x7f,
    ]);
    expect(midiFeedback({ type: 'key', code: 'KeyA' }, 1)).toBeUndefined();
  });

  it('places a value along the binding range, inverted when asked', () => {
    const binding = { min: 0.2, max: 0.6, invert: false } as Binding;
    expect(feedbackUnit(binding, 0.4)).toBeCloseTo(0.5);
    expect(feedbackUnit({ ...binding, invert: true }, 0.6)).toBeCloseTo(0);
    expect(feedbackUnit({ ...binding, max: 0.2 }, 0.2)).toBe(0);
  });
});

describe('game controller readings', () => {
  it('reports every control off rest the first time, then only changes', () => {
    const first = moved(pad(0), { button: [0, 1] });
    expect(padReadings(undefined, first)).toEqual([
      { control: { type: 'button', index: 0 }, raw: 1 },
    ]);
    expect(padReadings(first, first)).toEqual([]);
    const stick = moved(first, { axis: [1, 0.5] });
    expect(padReadings(first, stick)).toEqual([
      { control: { type: 'axis', index: 1 }, raw: 0.5 },
    ]);
    expect(padReadings(stick, moved(stick, { axis: [1, 0.505] }))).toEqual([]);
    const low = moved(stick, { axis: [1, 0.02] });
    expect(padReadings(low, moved(low, { axis: [1, 0.01] }))).toEqual([
      { control: { type: 'axis', index: 1 }, raw: 0.01 },
    ]);
    const near = moved(stick, { axis: [1, 0.005] });
    const rest = moved(stick, { axis: [1, 0] });
    expect(padReadings(near, rest)).toEqual([
      { control: { type: 'axis', index: 1 }, raw: 0 },
    ]);
  });

  it('reads a button the last poll did not have as new', () => {
    const now = moved(pad(0), { button: [0, 1] });
    expect(padReadings({ ...now, buttons: [] }, now)).toEqual([
      { control: { type: 'button', index: 0 }, raw: 1 },
    ]);
  });

  it('names standard controls, and numbers the others', () => {
    expect(controlName({ type: 'button', index: 0 })).toBe('A');
    expect(controlName({ type: 'button', index: 7 })).toBe('Right trigger');
    expect(controlName({ type: 'button', index: 20 })).toBe('Button 21');
    expect(controlName({ type: 'button', index: 0 }, false)).toBe('Button 1');
    expect(controlName({ type: 'axis', index: 0 })).toBe(
      'Left stick horizontal',
    );
    expect(controlName({ type: 'axis', index: 5 })).toBe('Axis 6');
    expect(controlName({ type: 'axis', index: 0 }, false)).toBe('Axis 1');
    expect(isTrigger({ type: 'button', index: 6 }, true)).toBe(true);
    expect(isTrigger({ type: 'button', index: 7 }, false)).toBe(false);
    expect(isTrigger({ type: 'button', index: 0 }, true)).toBe(false);
    expect(isTrigger({ type: 'axis', index: 6 }, true)).toBe(false);
  });
});

describe('names', () => {
  it('names notes with middle C as C4', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(61)).toBe('C#4');
    expect(noteName(0)).toBe('C-1');
    expect(noteName(127)).toBe('G9');
  });

  it('names keys by what is printed on them', () => {
    expect(keyName('KeyA')).toBe('A');
    expect(keyName('Digit1')).toBe('1');
    expect(keyName('Numpad7')).toBe('Numpad 7');
    expect(keyName('Space')).toBe('Space');
    expect(keyName('ArrowLeft')).toBe('Arrow Left');
  });

  it('names MIDI controls with their channel', () => {
    expect(controlName({ type: 'key', code: 'KeyQ' })).toBe('Q');
    expect(controlName({ type: 'note', channel: 1, number: 36 })).toBe(
      'Note C2 (36), channel 1',
    );
    expect(controlName({ type: 'cc', channel: 10, number: 7 })).toBe(
      'CC 7, channel 10',
    );
    expect(controlName({ type: 'pitch', channel: 2 })).toBe(
      'Pitch bend, channel 2',
    );
  });

  it('binds plain keys only: no repeat, no Ctrl, Alt, or Meta', () => {
    const key = {
      code: 'KeyA',
      repeat: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
    };
    expect(bindableKey(key)).toBe(true);
    expect(bindableKey({ ...key, code: '' })).toBe(false);
    expect(bindableKey({ ...key, repeat: true })).toBe(false);
    expect(bindableKey({ ...key, ctrlKey: true })).toBe(false);
    expect(bindableKey({ ...key, altKey: true })).toBe(false);
    expect(bindableKey({ ...key, metaKey: true })).toBe(false);
  });
});

describe('bug fixes', () => {
  it('feedback on a Log setting stands where the control would', () => {
    const binding = { min: 0, max: 100, invert: false } as Binding;
    const spec = { range: { min: 0, max: 100 }, curve: 'log' as const };
    const value = mapped(binding, 0.5, spec);
    expect(feedbackUnit(binding, value, spec)).toBeCloseTo(0.5);
    expect(feedbackUnit(binding, 100, spec)).toBe(1);
  });
});
