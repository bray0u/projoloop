import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewProject } from '../../domain/new-project';
import { createProjectStore } from '../../domain/project-store';
import { sequentialIds } from '../../domain/test-ids';
import { createAudioRuntime } from '../audio/audio-runtime';
import { createGlobalClock } from '../audio/global-clock';
import { fakeCapturer, quietPairingApi } from '../test-kit';
import { BeatClockSection } from './BeatClockSection';
import { sessionText } from './LinkWell';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const store = createProjectStore(createNewProject(sequentialIds()));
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
  fireEvent.click(screen.getByRole('button', { name: 'Ableton Link' }));
  return { store, clock };
}

describe('Settings, Beat clock, Ableton Link', () => {
  it('is a tempo source after Follow the music, with no input', () => {
    const { store } = setup();
    expect(store.getState().project.beatClock).toMatchObject({
      source: 'link',
      input: null,
    });
    const names = screen
      .getAllByRole('button', { pressed: false })
      .map((button) => button.textContent);
    expect(names.indexOf('Follow the music')).toBeLessThan(
      names.indexOf('MIDI clock'),
    );
  });

  it('says No Link session and how to get one while alone', () => {
    setup();
    expect(screen.getByText('No Link session · keeps 120.0 BPM')).toHaveClass(
      'warn',
    );
    expect(
      screen.getByText(/Open an app with Link on the same network/),
    ).toBeInTheDocument();
  });

  it('shows the other apps, their tempo and the place in the bar in a session', () => {
    const { clock } = setup();
    act(() => {
      clock.saved.link({ peers: 3, tempo: 124, phase: 2.5 }, 1000);
    });
    expect(screen.getByText('3 other apps · 124.0 BPM')).not.toHaveClass(
      'warn',
    );
    expect(
      screen.getByText(/^From Link · beat [1-4] of 4$/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/never changes the session’s tempo/),
    ).toBeInTheDocument();
  });

  it('says Link is unavailable where this runtime has none', () => {
    const { clock } = setup();
    act(() => {
      clock.saved.link(null, 1000);
    });
    expect(
      screen.getByText('Unavailable on this runtime · keeps 120.0 BPM'),
    ).toHaveClass('warn');
  });
});

describe('the Session line', () => {
  it('counts one other app in the singular', () => {
    expect(sessionText({ health: 'link', bpm: 128, apps: 1 })).toBe(
      '1 other app · 128.0 BPM',
    );
  });
});
