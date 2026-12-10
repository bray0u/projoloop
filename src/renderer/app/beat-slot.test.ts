import { describe, expect, it } from 'vitest';
import { beatSlot, pairedState } from './beat-slot';

describe('the slot after the beat readout', () => {
  it('waits while the pairings are not known yet', () => {
    expect(
      beatSlot({
        source: 'manual',
        paired: undefined,
        listening: false,
        health: 'manual',
      }),
    ).toEqual({ kind: 'wait' });
  });

  it.each(['manual', 'audio'] as const)(
    'asks for the setup with no input paired (tempo %s)',
    (source) => {
      expect(
        beatSlot({ source, paired: false, listening: false, health: 'manual' }),
      ).toEqual({ kind: 'setup' });
    },
  );

  it('offers Start audio while an input is paired and none listens', () => {
    expect(
      beatSlot({
        source: 'manual',
        paired: true,
        listening: false,
        health: 'manual',
      }),
    ).toEqual({ kind: 'start' });
  });

  it('says Manual while audio listens and the tempo is set by hand', () => {
    expect(
      beatSlot({
        source: 'manual',
        paired: true,
        listening: true,
        health: 'manual',
      }),
    ).toEqual({ kind: 'label', health: 'manual', tone: '' });
  });

  it.each([
    ['listening', ''],
    ['locked', 'ok'],
    ['holding', 'warn'],
  ] as const)(
    'says the audio state %s while it follows the music',
    (health, tone) => {
      expect(
        beatSlot({ source: 'audio', paired: true, listening: true, health }),
      ).toEqual({ kind: 'label', health, tone });
    },
  );
});

describe('the slot with MIDI clock', () => {
  it('says the clock state with no input paired: the clock counts as set', () => {
    for (const paired of [undefined, false]) {
      expect(
        beatSlot({ source: 'midi', paired, listening: false, health: 'clock' }),
      ).toEqual({ kind: 'label', health: 'clock', tone: '' });
    }
  });

  it('says No MIDI clock in orange', () => {
    expect(
      beatSlot({
        source: 'midi',
        paired: true,
        listening: true,
        health: 'no-clock',
      }),
    ).toEqual({ kind: 'label', health: 'no-clock', tone: 'warn' });
  });

  it('still offers Start audio while an input is paired and none listens', () => {
    expect(
      beatSlot({
        source: 'midi',
        paired: true,
        listening: false,
        health: 'clock',
      }),
    ).toEqual({ kind: 'start' });
  });
});

describe('the slot with Ableton Link', () => {
  it('says the Link state with no input paired: the clock counts as set', () => {
    for (const paired of [undefined, false]) {
      expect(
        beatSlot({ source: 'link', paired, listening: false, health: 'link' }),
      ).toEqual({ kind: 'label', health: 'link', tone: '' });
    }
  });

  it('says No Link session and no Link here in orange', () => {
    for (const health of ['no-link', 'link-off'] as const) {
      expect(
        beatSlot({ source: 'link', paired: false, listening: false, health }),
      ).toEqual({ kind: 'label', health, tone: 'warn' });
    }
  });

  it('still offers Start audio while an input is paired and none listens', () => {
    expect(
      beatSlot({
        source: 'link',
        paired: true,
        listening: false,
        health: 'link',
      }),
    ).toEqual({ kind: 'start' });
  });
});

describe('whether an input of the project is paired here', () => {
  const ids = ['a', 'b'];

  it('is unknown until every input is looked up, unless one is paired', () => {
    expect(pairedState(ids, {})).toBeUndefined();
    expect(pairedState(ids, { a: { state: 'unpaired' } })).toBeUndefined();
    expect(pairedState(ids, { b: { state: 'stopped' } })).toBe(true);
  });

  it('is false when every input is looked up and none is paired', () => {
    expect(
      pairedState(ids, { a: { state: 'unpaired' }, b: { state: 'unpaired' } }),
    ).toBe(false);
    expect(pairedState([], {})).toBe(false);
  });

  it('counts a failed or capturing input as paired', () => {
    expect(
      pairedState(ids, {
        a: { state: 'failed', problem: 'disconnected' },
        b: { state: 'unpaired' },
      }),
    ).toBe(true);
    expect(pairedState(['a'], { a: { state: 'capturing', label: 'x' } })).toBe(
      true,
    );
  });
});
