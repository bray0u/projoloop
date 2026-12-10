import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { setBeatSource, setCompensation } from '../../domain/audio-edits';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createAudioRuntime } from '../audio/audio-runtime';
import { createGlobalClock } from '../audio/global-clock';
import { fakeCapturer, handlerErrorsOf, quietPairingApi } from '../test-kit';
import { barAndBeat, BeatBar, shownBpm } from './BeatBar';

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const clock = createGlobalClock({ store });
  render(
    <>
      <BeatBar clock={clock} />
      <input aria-label="Some field" />
    </>,
  );
  const tempo = () => screen.getByText(/ BPM$/);
  return { store, clock, tempo };
}

async function withAudio(options: { paired: boolean; listen?: boolean }) {
  const store = createProjectStore(createNewProject(sequentialIds()));
  const clock = createGlobalClock({ store });
  const api = quietPairingApi();
  const main = store.getState().project.audioInputs[0]!.id;
  if (options.paired) await api.pairAudio(main, { kind: 'system' });
  const audio = createAudioRuntime({
    store,
    api,
    capture: fakeCapturer().capture,
  });
  const opened = vi.fn();
  render(
    <BeatBar clock={clock} audio={audio} store={store} onSettings={opened} />,
  );
  await act(async () => {
    await audio.pairing(main);
  });
  if (options.listen) {
    await act(async () => {
      await audio.start(main);
    });
  }
  return { store, clock, audio, main, opened };
}

function tapFour(tap: () => void, gap: number, start = 1000) {
  for (let i = 0; i < 4; i++) {
    vi.spyOn(performance, 'now').mockReturnValue(start + i * gap);
    tap();
  }
  vi.restoreAllMocks();
}

describe('the beat bar', () => {
  it('shows the tempo, and where it comes from in its tooltip', () => {
    const { store, tempo } = setup();
    expect(tempo()).toHaveTextContent('120 BPM');
    act(() => {
      const main = store.getState().project.audioInputs[0]!.id;
      store.commit(setBeatSource('audio', main));
    });
    expect(
      screen.getByRole('button', {
        name: 'Beat clock: 120 BPM, Audio · Listening. Opens Settings',
      }),
    ).toHaveAttribute('data-tip', 'Audio · Listening');
  });

  it('taps with the button, by pointer or by Enter', () => {
    const { tempo } = setup();
    const button = screen.getByRole('button', { name: 'Tap' });
    act(() => {
      tapFour(() => {
        fireEvent.pointerDown(button);
      }, 500);
    });
    expect(tempo()).toHaveTextContent('120 BPM');
    act(() => {
      tapFour(
        () => {
          fireEvent.keyDown(button, { key: 'Enter' });
        },
        400,
        5000,
      );
    });
    expect(tempo()).toHaveTextContent('150 BPM');
  });

  it('lights Tap for 100 ms on each tap, whatever made it, with no fade', () => {
    vi.useFakeTimers();
    try {
      const { clock } = setup();
      const button = screen.getByRole('button', { name: 'Tap' });
      expect(button).not.toHaveClass('lit');
      fireEvent.pointerDown(button);
      expect(button).toHaveClass('lit');
      act(() => {
        vi.advanceTimersByTime(60);
      });
      fireEvent.keyDown(window, { key: 't' });
      act(() => {
        vi.advanceTimersByTime(60);
      });
      expect(button).toHaveClass('lit');
      act(() => {
        vi.advanceTimersByTime(40);
      });
      expect(button).not.toHaveClass('lit');
      act(() => {
        clock.tap(performance.now());
      });
      expect(button).toHaveClass('lit');
    } finally {
      vi.useRealTimers();
    }
  });

  it('taps with T, but not while typing in a field', () => {
    const { tempo } = setup();
    act(() => {
      tapFour(() => {
        fireEvent.keyDown(window, { key: 't' });
      }, 600);
    });
    expect(tempo()).toHaveTextContent('100 BPM');
    const field = screen.getByRole('textbox', { name: 'Some field' });
    act(() => {
      tapFour(
        () => {
          fireEvent.keyDown(field, { key: 't' });
        },
        300,
        5000,
      );
      fireEvent.keyDown(window, { key: 't', ctrlKey: true });
    });
    expect(tempo()).toHaveTextContent('100 BPM');
  });

  it('taps with T when nothing has the keyboard', () => {
    const { tempo } = setup();
    act(() => {
      tapFour(() => {
        fireEvent.keyDown(document.body, { key: 't' });
      }, 600);
    });
    expect(tempo()).toHaveTextContent('100 BPM');
  });

  it.each([
    ['another key', { key: 'x' }],
    ['a held T', { key: 't', repeat: true }],
    ['Ctrl+T', { key: 't', ctrlKey: true }],
    ['Alt+T', { key: 't', altKey: true }],
    ['Cmd+T', { key: 't', metaKey: true }],
  ])('does not tap with %s', (_, key) => {
    const { tempo } = setup();
    act(() => {
      tapFour(() => {
        fireEvent.keyDown(window, key);
      }, 600);
    });
    expect(tempo()).toHaveTextContent('120 BPM');
  });

  it('taps with Enter or Space on the Tap button, not with another key', () => {
    const { tempo } = setup();
    const button = screen.getByRole('button', { name: 'Tap' });
    act(() => {
      tapFour(() => {
        fireEvent.keyDown(button, { key: 'x' });
      }, 600);
    });
    expect(tempo()).toHaveTextContent('120 BPM');
    act(() => {
      tapFour(
        () => {
          fireEvent.keyDown(button, { key: ' ' });
        },
        600,
        5000,
      );
    });
    expect(tempo()).toHaveTextContent('100 BPM');
  });

  it('lights the dot of the beat in the bar, and only it', () => {
    setup();
    const dots = document.querySelectorAll('.beat-dots > span');
    expect(dots).toHaveLength(4);
    expect([...dots].map((dot) => dot.className)).toEqual(['on', '', '', '']);
  });

  it('asks to set up the beat clock while no input is paired here', async () => {
    const { opened } = await withAudio({ paired: false });
    expect(screen.queryByRole('button', { name: 'Start audio' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Set up beat clock' }));
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('offers Start audio while an input is paired and none listens, then says the state', async () => {
    const { audio, main } = await withAudio({ paired: true });
    expect(
      screen.queryByRole('button', { name: 'Set up beat clock' }),
    ).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start audio' }));
      await audio.pairing(main);
    });
    await vi.waitFor(() => {
      expect(screen.getByRole('button', { name: 'Manual' })).toBeVisible();
    });
    expect(screen.queryByRole('button', { name: 'Start audio' })).toBeNull();
  });

  it('shows nothing in the slot until the pairings are read', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const clock = createGlobalClock({ store });
    const audio = createAudioRuntime({
      store,
      api: quietPairingApi(),
      capture: fakeCapturer().capture,
    });
    render(<BeatBar clock={clock} audio={audio} store={store} />);
    expect(
      screen.queryByRole('button', { name: 'Set up beat clock' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start audio' })).toBeNull();
  });

  it('on Link, says how many apps and hides Tap while Link gives the bar', async () => {
    const { store, clock } = await withAudio({ paired: false });
    act(() => {
      store.commit(setBeatSource('link', null));
    });
    expect(screen.getByRole('button', { name: 'No Link session' })).toHaveClass(
      'warn',
    );
    expect(screen.getByRole('button', { name: 'Tap' })).toBeVisible();
    act(() => {
      clock.saved.link({ peers: 3, tempo: 124, phase: 0 }, 1000);
    });
    expect(
      screen.getByRole('button', { name: 'Link · 3 apps' }),
    ).not.toHaveClass('warn');
    expect(screen.queryByRole('button', { name: 'Tap' })).toBeNull();
    act(() => {
      clock.saved.link({ peers: 1, tempo: 124, phase: 0 }, 1010);
    });
    expect(screen.getByRole('button', { name: 'Link · 1 app' })).toBeVisible();
  });

  it('opens Beat clock from the state label', async () => {
    const { opened } = await withAudio({ paired: true, listen: true });
    const label = screen.getByRole('button', { name: 'Manual' });
    expect(label).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(label);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('keeps the slot quiet while nothing opens Settings', async () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const clock = createGlobalClock({ store });
    const audio = createAudioRuntime({
      store,
      api: quietPairingApi(),
      capture: fakeCapturer().capture,
    });
    render(<BeatBar clock={clock} audio={audio} store={store} />);
    await act(async () => {
      await audio.pairing(store.getState().project.audioInputs[0]!.id);
    });
    expect(
      handlerErrorsOf(() => {
        fireEvent.click(
          screen.getByRole('button', { name: 'Set up beat clock' }),
        );
      }),
    ).toEqual([]);
    expect(
      screen.getByRole('button', { name: 'Set up beat clock' }),
    ).toBeVisible();
  });

  it('leaves a T typed in a list box to the list', () => {
    const { tempo } = setup();
    const line = document.body.appendChild(document.createElement('button'));
    line.setAttribute('role', 'option');
    act(() => {
      tapFour(() => {
        fireEvent.keyDown(line, { key: 't' });
      }, 300);
    });
    expect(tempo()).toHaveTextContent('120 BPM');
    line.remove();
  });

  it('shows the timing compensation only when it is not 0', () => {
    const { store } = setup();
    const control = screen.getByRole('button', { name: /^Beat clock/ });
    expect(control).toHaveAttribute('data-tip', 'Manual');
    act(() => {
      store.commit(setCompensation(-40));
    });
    expect(control).toHaveAttribute('data-tip', 'Manual · Compensation -40 ms');
  });

  it('shows the audio state and detection confidence while it follows the music', async () => {
    const { store, clock, main } = await withAudio({
      paired: true,
      listen: true,
    });
    expect(screen.queryByRole('meter')).toBeNull();
    act(() => {
      store.commit(setBeatSource('audio', main));
      clock.saved.follow(undefined, performance.now() + 10_000, 0.64);
    });
    const meter = screen.getByRole('meter', { name: 'Detection confidence' });
    expect(meter).toHaveAttribute('aria-valuenow', '64');
    expect(meter).toHaveAttribute('data-tip', 'Confidence 64%');
    expect(screen.getByText('64%')).toBeVisible();
  });

  it('shows the bar and the beat, and Tap with its key', () => {
    setup();
    expect(screen.getByText('1.1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tap' })).toHaveTextContent(
      'TapT',
    );
  });

  it.each([
    [0, 1, 0],
    [3.9, 1, 3],
    [4, 2, 0],
    [65.5, 17, 1],
    [-1, 0, 3],
    [-4, 0, 0],
    [-5, -1, 3],
  ])('beat position %d is bar %d, beat %d', (position, bar, beat) => {
    expect(barAndBeat(position)).toEqual({ bar, beat });
  });

  it('shows the bar up to 99999, then again from 1', async () => {
    const { clock } = setup();
    const shown = async (position: number) => {
      vi.spyOn(clock, 'position').mockReturnValue(position);
      await act(async () => {
        await new Promise((done) => requestAnimationFrame(done));
      });
      return document.querySelector('.beat-position')!.textContent;
    };
    expect(await shown(99_998 * 4 + 3)).toBe('99999.4');
    expect(await shown(99_999 * 4)).toBe('1.1');
    expect(await shown(-1)).toBe('0.4');
  });

  it('keeps the control off while nothing opens Settings', () => {
    setup();
    const control = screen.getByRole('button', { name: /^Beat clock/ });
    expect(control).toHaveAttribute('aria-disabled', 'true');
    expect(control).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Start audio' })).toBeNull();
  });

  it('opens Settings from the beat control, and says when it is open', () => {
    const store = createProjectStore(createNewProject(sequentialIds()));
    const clock = createGlobalClock({ store });
    const opened = vi.fn();
    const { rerender } = render(<BeatBar clock={clock} onSettings={opened} />);
    const control = screen.getByRole('button', { name: /Opens Settings$/ });
    expect(control).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(control);
    expect(opened).toHaveBeenCalledTimes(1);
    rerender(<BeatBar clock={clock} onSettings={opened} settingsOpen />);
    expect(control).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows a BPM whole or with one decimal', () => {
    expect(shownBpm(128)).toBe('128');
    expect(shownBpm(127.96)).toBe('128');
    expect(shownBpm(127.44)).toBe('127.4');
  });
});
