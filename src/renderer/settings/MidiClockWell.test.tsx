import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setBeatSource } from '../../domain/audio-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createAudioRuntime } from '../audio/audio-runtime';
import { createGlobalClock } from '../audio/global-clock';
import {
  createControlsRuntime,
  MIDI_CLOCK_KEY,
} from '../controls/controls-runtime';
import { fakeDevices } from '../controls/test-devices';
import {
  chooseIn,
  fakeCapturer,
  lineNames,
  quietPairingApi,
} from '../test-kit';
import { BeatClockSection } from './BeatClockSection';
import { deviceChoices } from './MidiClockWell';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup(options: { midi?: 'grant' | 'deny' | 'none' } = {}) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const clock = createGlobalClock({ store });
  const api = quietPairingApi();
  const fake = fakeDevices({ midi: options.midi ?? 'grant' });
  const controls = createControlsRuntime({
    store,
    api,
    devices: fake.devices,
    client: { live: () => undefined },
  });
  const audio = createAudioRuntime({
    store,
    api,
    capture: fakeCapturer().capture,
  });
  render(
    <BeatClockSection
      store={store}
      clock={clock}
      audio={audio}
      onAir={false}
      controls={controls}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  const beat = () => store.getState().project.beatClock;
  return { store, clock, api, fake, controls, beat };
}

describe('Settings, Beat clock, MIDI clock', () => {
  it('is a fourth tempo source, with no input, that asks for MIDI before listing devices', async () => {
    const { beat, fake, controls } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'MIDI clock' }));
    expect(beat()).toMatchObject({ source: 'midi', input: null });
    expect(screen.getByRole('button', { name: 'MIDI clock' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('textbox', { name: 'BPM' })).toBeNull();
    expect(
      screen.getByText('Projoloop asks to use MIDI to list the devices.'),
    ).toBeVisible();
    fake.plugInput('in-1', 'Launchpad X');
    const allow = () => screen.getByRole('button', { name: 'Allow MIDI' });
    expect(allow()).not.toHaveAttribute('aria-disabled', 'true');
    const { midi } = controls.state.getState();
    act(() => {
      controls.state.setState({ midi: { ...midi, permission: 'pending' } });
    });
    expect(allow()).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      controls.state.setState({ midi });
    });
    await act(async () => {
      fireEvent.click(allow());
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(controls.state.getState().midi.permission).toBe('granted');
    const device = screen.getByRole('combobox', { name: 'Device' });
    expect(lineNames(device)).toEqual(['None chosen', 'Launchpad X']);
  });

  it('keeps the chosen device for this computer', async () => {
    const { store, api, fake, controls } = await setup();
    fake.plugInput('in-1', 'Launchpad X');
    await act(async () => {
      await controls.connectMidi();
      store.commit(setBeatSource('midi', null));
      await vi.advanceTimersByTimeAsync(1);
    });
    chooseIn(screen.getByRole('combobox', { name: 'Device' }), 'in-1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(await api.controllerPairings([MIDI_CLOCK_KEY])).toEqual({
      [MIDI_CLOCK_KEY]: {
        kind: 'midi',
        input: { id: 'in-1', name: 'Launchpad X' },
        output: null,
      },
    });
  });

  it('says what the clock hears: no MIDI clock and the tempo it keeps, then the ticks', async () => {
    const { store, clock } = await setup();
    act(() => {
      store.commit(setBeatSource('midi', null));
    });
    expect(screen.getByText('No MIDI clock · keeps 120.0 BPM')).toHaveClass(
      'warn',
    );
    act(() => {
      for (let index = 0; index <= 48; index++) {
        clock.saved.midi('tick', 1000 + index * (60_000 / 100 / 24));
      }
    });
    expect(screen.getByText('Receiving · 100.0 BPM')).not.toHaveClass('warn');
  });

  it('marks the line steady, hidden, once 4 beats of ticks are heard', async () => {
    const { store, clock } = await setup();
    act(() => {
      store.commit(setBeatSource('midi', null));
    });
    const tick = (index: number) => {
      clock.saved.midi('tick', 1000 + index * (60_000 / 100 / 24));
    };
    act(() => {
      for (let index = 0; index < 95; index++) tick(index);
    });
    const now = () => screen.getByText(/^Receiving · /);
    expect(now()).not.toHaveAttribute('data-steady');
    act(() => {
      tick(95);
    });
    expect(now()).toHaveAttribute('data-steady', 'true');
    expect(now()).toHaveTextContent('Receiving · 100.0 BPM');
  });

  it('says when MIDI is refused or missing', async () => {
    const { store } = await setup({ midi: 'none' });
    act(() => {
      store.commit(setBeatSource('midi', null));
    });
    expect(screen.queryByRole('combobox', { name: 'Device' })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Allow MIDI' }));
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByText('No MIDI on this computer.')).toBeVisible();
  });
});

describe('the device list', () => {
  const inputs = [
    { id: 'a', name: 'Pads', connected: true },
    { id: 'b', name: 'Clock box', connected: false },
  ];

  it('lists the connected inputs', () => {
    expect(
      deviceChoices({
        midi: { permission: 'granted', inputs, outputs: [] },
        pairings: {},
      }),
    ).toEqual([{ value: 'a', name: 'Pads' }]);
  });

  it('keeps the paired device listed while it is absent', () => {
    expect(
      deviceChoices({
        midi: { permission: 'granted', inputs, outputs: [] },
        pairings: {
          [MIDI_CLOCK_KEY]: {
            kind: 'midi',
            input: { id: 'b', name: 'Clock box' },
            output: null,
          },
        },
      }),
    ).toEqual([
      { value: 'b', name: 'Clock box (not connected now)' },
      { value: 'a', name: 'Pads' },
    ]);
  });
});
