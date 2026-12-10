import { useStore } from 'zustand';
import { countedText, text } from '../../domain/strings';
import { BEATS_PER_BAR } from '../audio/beat-clock';
import type { ClockStatus } from '../audio/clock-runtime';
import type { GlobalClock } from '../audio/global-clock';
import { barAndBeat, useBeatPosition } from '../app/BeatBar';
import { Hint } from '../ui/Hint';

export function sessionText(
  status: Pick<ClockStatus, 'health' | 'bpm' | 'apps'>,
): string {
  const bpm = text('beat.bpm', { bpm: status.bpm.toFixed(1) });
  if (status.health !== 'link') {
    return text('beat.now.kept', {
      state: text(
        status.health === 'link-off' ? 'beat.now.link-off' : 'beat.now.no-link',
      ),
      bpm,
    });
  }
  return countedText('beat.link.others', status.apps ?? 0, { bpm });
}

function PlaceInBar({ clock }: { clock: GlobalClock }) {
  const { beat } = barAndBeat(useBeatPosition(clock));
  return (
    <span>
      {text('beat.link.beat', {
        beat: String(beat + 1),
        beats: String(BEATS_PER_BAR),
      })}
    </span>
  );
}

export function LinkWell({ clock }: { clock: GlobalClock }) {
  const status = useStore(clock.status);
  const joined = status.health === 'link';
  const hint = joined
    ? 'beat.link.hint'
    : status.health === 'link-off'
      ? 'beat.link.off'
      : 'beat.link.alone';
  return (
    <div className="settings-well beat-link">
      <div className="settings-grid">
        <span>{text('beat.link.session')}</span>
        <span className={joined ? 'beat-now' : 'beat-now warn'}>
          {sessionText(status)}
        </span>
        <span>{text('beat.link.bar')}</span>
        {joined ? <PlaceInBar clock={clock} /> : <span>-</span>}
      </div>
      <Hint>{text(hint)}</Hint>
    </div>
  );
}
