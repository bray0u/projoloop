import { useStore } from 'zustand';
import type { Scene } from '../../domain/project';
import { text } from '../../domain/strings';
import { wrapBeat } from '../../domain/timeline';
import type { GlobalClock } from '../audio/global-clock';
import { Button } from '../ui/Button';
import { PauseIcon, PlayIcon } from '../ui/icons';
import type { SessionStore } from '../app/session-store';
import { beatNumber, SNAP_BEATS } from './timeline-geometry';

function beatNow(
  clock: Pick<GlobalClock, 'position'> | undefined,
  cycle: number,
): number {
  const beat = wrapBeat(clock?.position(performance.now()) ?? 0, cycle);
  return Math.floor(beat / FINEST) * FINEST;
}

const FINEST = SNAP_BEATS['1/8'];

export function PlayPauseButton({
  scene,
  session,
  clock,
}: {
  scene: Pick<Scene, 'id'> & {
    timeline: Pick<Scene['timeline'], 'cycleBeats'>;
  };
  session: SessionStore;
  clock: Pick<GlobalClock, 'position'> | undefined;
}) {
  const inspect = useStore(session, (state) =>
    state.inspect?.sceneId === scene.id ? state.inspect.beat : undefined,
  );
  const playing = inspect === undefined;
  return (
    <Button
      className={playing ? 'follow' : 'follow paused'}
      aria-pressed={playing}
      data-tip={text(playing ? 'preview.pause.tip' : 'preview.play.tip')}
      onClick={() => {
        session.inspect(
          playing
            ? {
                sceneId: scene.id,
                beat: beatNow(clock, scene.timeline.cycleBeats),
              }
            : undefined,
        );
      }}
    >
      {playing ? <PauseIcon /> : <PlayIcon />}
      <span>
        {playing
          ? text('preview.playing')
          : text('preview.paused', { beat: beatNumber(inspect) })}
      </span>
    </Button>
  );
}
