import { describe, expect, it } from 'vitest';
import { defaultInput } from './LearnPanel';

const fader = { type: 'osc', address: '/fader1' } as const;
const opacity = {
  target: { kind: 'setting', owner: 'a', key: 'opacity' },
} as const;
const visible = { target: { kind: 'visibility', layer: 'a' } } as const;

describe('how a touched OSC control reports by default', () => {
  it('follows what the sender says: a number is a position, a switch a press', () => {
    const sent = (reports: 'absolute' | 'momentary') => ({
      control: fader,
      trigger: false,
      reports,
    });
    expect(defaultInput(sent('absolute'), opacity)).toBe('absolute');
    expect(defaultInput(sent('momentary'), opacity)).toBe('momentary');
  });

  it('presses a switch even when the sender sent a number', () => {
    const number = {
      control: fader,
      trigger: false,
      reports: 'absolute',
    } as const;
    expect(defaultInput(number, visible)).toBe('momentary');
  });

  it('keeps a control that says nothing to its first way', () => {
    const silent = { control: fader, trigger: false } as const;
    expect(defaultInput(silent, opacity)).toBe('absolute');
  });
});
