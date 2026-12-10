import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  chooseIn,
  fakeCapturer,
  lineNames,
  quietPairingApi,
} from '../test-kit';
import { createAudioRuntime } from '../audio/audio-runtime';
import { describe, expect, it, vi } from 'vitest';
import {
  addAudioInput,
  deleteAudioInput,
  setBeatSource,
} from '../../domain/audio-edits';
import type { AudioInputId } from '../../domain/definitions/audio';
import { createNewProject } from '../../domain/new-project';
import { onAirGuard } from '../../domain/on-air';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createGlobalClock } from '../audio/global-clock';
import { BeatClockSection, shiftText, steppedBpm } from './BeatClockSection';

function setup(options: { follow?: boolean; inputs?: 0 | 1 | 2 } = {}) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const main = store.getState().project.audioInputs[0]!.id;
  const second = sequentialIds(50)() as AudioInputId;
  if (options.inputs === 2) store.commit(addAudioInput(second));
  if (options.inputs === 0) store.commit(deleteAudioInput(main));
  if (options.follow) store.commit(setBeatSource('audio', main));
  const clock = createGlobalClock({ store });
  const audio = createAudioRuntime({
    store,
    api: quietPairingApi(),
    capture: fakeCapturer().capture,
  });
  render(
    <BeatClockSection
      store={store}
      clock={clock}
      audio={audio}
      onAir={false}
    />,
  );
  const beat = () => store.getState().project.beatClock;
  const button = (name: string) => screen.getByRole('button', { name });
  return { store, clock, main, second, beat, button };
}

describe('Settings, Beat clock', () => {
  it('sets the tempo by hand: typed, or one step either way', () => {
    const { beat, button } = setup();
    expect(screen.getByRole('heading', { name: 'Beat clock' })).toBeVisible();
    expect(
      screen.getByText(
        'The one tempo every scene, launch, and timeline follows',
      ),
    ).toBeVisible();
    expect(
      screen.getAllByRole('heading', { level: 5 }).map((h) => h.textContent),
    ).toEqual(['Audio input', 'Main audio', 'Tempo']);
    expect(button('I set it myself')).toHaveAttribute('aria-pressed', 'true');
    expect(button('Follow the music')).toHaveAttribute('aria-pressed', 'false');
    const bpm = screen.getByRole('textbox', { name: 'BPM' });
    expect(bpm).toHaveValue('120');
    fireEvent.change(bpm, { target: { value: '128.5' } });
    fireEvent.keyDown(bpm, { key: 'Enter' });
    expect(beat().bpm).toBe(128.5);
    fireEvent.click(button('One BPM faster'));
    expect(beat().bpm).toBe(129.5);
    fireEvent.click(button('One BPM slower'));
    fireEvent.click(button('One BPM slower'));
    expect(beat().bpm).toBe(127.5);
    fireEvent.click(button('One BPM faster'), { altKey: true });
    expect(beat().bpm).toBe(127.6);
    fireEvent.click(button('One BPM slower'), { altKey: true });
    fireEvent.click(button('One BPM slower'), { altKey: true });
    expect(beat().bpm).toBe(127.4);
    fireEvent.click(button('One BPM faster'), { shiftKey: true });
    expect(beat().bpm).toBe(137.4);
    fireEvent.click(button('One BPM slower'), { shiftKey: true });
    expect(beat().bpm).toBe(127.4);
    expect(button('One BPM slower')).toHaveAttribute(
      'data-tip',
      'One BPM slower · Shift: 10 · Alt: 0.1',
    );
    expect(button('One BPM faster')).toHaveAttribute(
      'data-tip',
      'One BPM faster · Shift: 10 · Alt: 0.1',
    );
  });

  it('refuses a BPM out of range, and says the range', () => {
    const { beat } = setup();
    const bpm = screen.getByRole('textbox', { name: 'BPM' });
    fireEvent.change(bpm, { target: { value: '5' } });
    fireEvent.keyDown(bpm, { key: 'Enter' });
    expect(beat().bpm).toBe(120);
    expect(screen.getByRole('alert')).toHaveTextContent(/20 to 300/);
  });

  it('taps the beat from the large Tap button, and shows the tapped tempo at once', () => {
    const { button } = setup();
    const tap = button('Tap the beat');
    act(() => {
      for (let i = 0; i < 4; i++) {
        vi.spyOn(performance, 'now').mockReturnValue(50_000 + i * 400);
        fireEvent.pointerDown(tap);
      }
      vi.restoreAllMocks();
    });
    expect(screen.getByRole('textbox', { name: 'BPM' })).toHaveValue('150');
  });

  it('follows the music of the first input, and goes back to the hand-set tempo', () => {
    const { beat, button, main } = setup();
    fireEvent.click(button('Follow the music'));
    expect(beat()).toMatchObject({ source: 'audio', input: main });
    expect(button('Follow the music')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('textbox', { name: 'BPM' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tap the beat' })).toBeNull();
    fireEvent.click(button('I set it myself'));
    expect(beat()).toMatchObject({ source: 'manual', input: null });
    expect(screen.getByRole('textbox', { name: 'BPM' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Listen to' })).toBeNull();
  });

  it('says to add an input first when there is none to follow', () => {
    const { beat, button } = setup({ inputs: 0 });
    expect(screen.getByText('Add an audio input first.')).toBeVisible();
    fireEvent.click(button('Follow the music'));
    expect(beat().source).toBe('manual');
  });

  it('says nothing about inputs when there is one', () => {
    setup();
    expect(screen.queryByText('Add an audio input first.')).toBeNull();
  });

  it('chooses the input to listen to', () => {
    const { beat, second, main } = setup({ follow: true, inputs: 2 });
    const listen = screen.getByRole('combobox', { name: 'Listen to' });
    expect(listen).toHaveValue(main);
    expect(lineNames(listen)).toEqual(['Main audio', 'Audio 2']);
    chooseIn(listen, second);
    expect(beat().input).toBe(second);
  });

  it('shows what the clock found and how sure it is', () => {
    const { clock } = setup({ follow: true });
    const now = () => screen.getByText(/ BPM$/);
    expect(now()).toHaveTextContent('Listening… · 120 BPM');
    expect(now()).toHaveClass('listening');
    expect(screen.queryByText(/d%$/)).toBeNull();
    act(() => {
      clock.saved.follow(undefined, performance.now() + 10_000, 0.64);
    });
    expect(
      screen.getByRole('meter', { name: 'Detection confidence' }),
    ).toHaveAttribute('aria-valuenow', '64');
    expect(screen.getByText('64%')).toBeVisible();
    expect(
      screen.getByText(
        'When the music gets unclear, the clock keeps the last tempo it trusted.',
      ),
    ).toBeVisible();
  });

  it('shifts beat-timed changes, in whole milliseconds, and says which way', () => {
    const { beat } = setup();
    expect(screen.getByText('No shift')).toBeVisible();
    const slider = screen.getByRole('slider', {
      name: 'Shift beat-timed changes',
    });
    expect(slider).toHaveAttribute('min', '-250');
    expect(slider).toHaveAttribute('max', '250');
    fireEvent.change(slider, { target: { value: '-40' } });
    expect(beat().compensation).toBe(-40);
    expect(screen.getByText('40 ms earlier')).toBeVisible();
    const typed = screen.getByRole('textbox', {
      name: 'Shift beat-timed changes',
    });
    fireEvent.change(typed, { target: { value: '25' } });
    fireEvent.keyDown(typed, { key: 'Enter' });
    expect(beat().compensation).toBe(25);
    expect(screen.getByText('25 ms later')).toBeVisible();
    fireEvent.change(typed, { target: { value: '2.5' } });
    fireEvent.keyDown(typed, { key: 'Enter' });
    expect(beat().compensation).toBe(25);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Whole milliseconds, -250 to +250.',
    );
  });

  it('On Air: the BPM still changes, and a refused change says why until one goes through', () => {
    const { store, beat, button } = setup();
    store.setGuard(onAirGuard({ editing: 'locked', liveEdit: [] }));
    fireEvent.click(button('Follow the music'));
    expect(beat().source).toBe('manual');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Off Air only: leave On Air to change this.',
    );
    fireEvent.click(button('One BPM faster'));
    expect(beat().bpm).toBe(121);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('beat clock words and steps', () => {
  it('steps a BPM by one, a tenth with Alt, ten with Shift, inside the range', () => {
    const plain = {
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
    };
    const alt = { ...plain, altKey: true };
    const shift = { ...plain, shiftKey: true };
    expect(steppedBpm(120, 1, plain)).toBe(121);
    expect(steppedBpm(120, -1, plain)).toBe(119);
    expect(steppedBpm(120, 1, alt)).toBe(120.1);
    expect(steppedBpm(120.3, -1, alt)).toBe(120.2);
    expect(steppedBpm(120, 1, shift)).toBe(130);
    expect(steppedBpm(120.3, -1, shift)).toBe(110.3);
    expect(steppedBpm(120, 1, { ...alt, shiftKey: true })).toBe(120.1);
    expect(steppedBpm(120, 1, { ...shift, ctrlKey: true })).toBe(130);
    expect(steppedBpm(300, 1, plain)).toBe(300);
    expect(steppedBpm(299.5, 1, plain)).toBe(300);
    expect(steppedBpm(295, 1, shift)).toBe(300);
    expect(steppedBpm(20, -1, plain)).toBe(20);
    expect(steppedBpm(20.5, -1, plain)).toBe(20);
  });

  it('says a shift in words', () => {
    expect(shiftText(0)).toBe('No shift');
    expect(shiftText(-40)).toBe('40 ms earlier');
    expect(shiftText(15)).toBe('15 ms later');
  });
});
