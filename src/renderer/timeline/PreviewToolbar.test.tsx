import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SceneId } from '../../domain/project';
import { createSessionStore } from '../app/session-store';
import { PauseIcon, PlayIcon } from '../ui/icons';
import { PlayPauseButton } from './PreviewToolbar';

const scene = {
  id: 'scene-1' as SceneId,
  timeline: { cycleBeats: 16 },
};

const standingAt = (beat: number) => ({ position: () => beat });

function setup(clock?: { position: () => number }) {
  const session = createSessionStore();
  render(
    <div data-testid="around">
      <PlayPauseButton scene={scene} session={session} clock={clock} />
    </div>,
  );
  const button = () => within(screen.getByTestId('around')).getByRole('button');
  return { session, button };
}

describe('the Play / Pause button', () => {
  it('reads Playing, pressed in, and says a click pauses', () => {
    const { button } = setup();
    expect(button()).toHaveAccessibleName('Playing');
    expect(button()).toHaveAttribute('aria-pressed', 'true');
    expect(button()).toHaveAttribute('data-tip', 'Click: pause');
    expect(button()).not.toHaveClass('paused');
  });

  it('pauses on the scene’s beat now, wrapped into its loop', () => {
    const { session, button } = setup(standingAt(37.5));
    fireEvent.click(button());
    expect(session.getState().inspect).toEqual({
      sceneId: scene.id,
      beat: 5.5,
    });
    expect(button()).toHaveAccessibleName('Paused · beat 6.5');
    expect(button()).toHaveAttribute('aria-pressed', 'false');
    expect(button()).toHaveAttribute('data-tip', 'Click: play');
    expect(button()).toHaveClass('follow', 'paused');
  });

  it('pauses on the 1/8-beat step the clock is in, so the label reads a beat', () => {
    const { session, button } = setup(standingAt(18.998));
    fireEvent.click(button());
    expect(session.getState().inspect?.beat).toBe(2.875);
    expect(button()).toHaveAccessibleName('Paused · beat 3.875');
  });

  it('pauses on beat 1 with no clock yet', () => {
    const { session, button } = setup();
    fireEvent.click(button());
    expect(session.getState().inspect?.beat).toBe(0);
    expect(button()).toHaveAccessibleName('Paused · beat 1');
  });

  it('shows the Pause icon while playing and the Play icon while paused', () => {
    const pause = render(<PauseIcon />).container.innerHTML;
    const play = render(<PlayIcon />).container.innerHTML;
    const { button } = setup();
    expect(button().querySelector('svg')?.outerHTML).toBe(pause);
    fireEvent.click(button());
    expect(button().querySelector('svg')?.outerHTML).toBe(play);
  });

  it('plays again on a second click', () => {
    const { session, button } = setup(standingAt(3));
    fireEvent.click(button());
    fireEvent.click(button());
    expect(session.getState().inspect).toBeUndefined();
    expect(button()).toHaveAccessibleName('Playing');
  });

  it('says which beat a ruler click paused on, and plays on a click', () => {
    const { session, button } = setup();
    act(() => {
      session.inspect({ sceneId: scene.id, beat: 4 });
    });
    expect(button()).toHaveAccessibleName('Paused · beat 5');
    fireEvent.click(button());
    expect(session.getState().inspect).toBeUndefined();
  });

  it('plays while another scene is the one paused, and a click pauses this one', () => {
    const { session, button } = setup(standingAt(2));
    act(() => {
      session.inspect({ sceneId: 'other' as SceneId, beat: 4 });
    });
    expect(button()).toHaveAccessibleName('Playing');
    fireEvent.click(button());
    expect(session.getState().inspect).toEqual({ sceneId: scene.id, beat: 2 });
  });
});
