import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { placeIn } from '../../domain/arrangement-play';
import type { Arrangement } from '../../domain/arrangements';
import { text } from '../../domain/strings';
import { timeX, type TimeView } from '../arrange/arrange-geometry';
import type { ArrangeSessionStore } from '../arrange/arrange-session';
import { displayFrames } from '../display-frames';
import { Button } from '../ui/Button';
import { PlayIcon, StopIcon } from '../ui/icons';
import type { ShowServices } from './services';

export function ArrangePlay({
  services,
  session,
  arrangement,
}: {
  services: ShowServices;
  session: ArrangeSessionStore;
  arrangement: Arrangement;
}) {
  const { arrangements } = services.run;
  const playing = useStore(
    arrangements.state,
    (state) => state.playing?.id === arrangement.id,
  );
  return (
    <Button
      className={playing ? 'arrange-play playing' : 'arrange-play'}
      aria-pressed={playing}
      data-tip={text(playing ? 'arrange.stop.tip' : 'arrange.play.tip')}
      onClick={() => {
        arrangements.toggle(arrangement.id, session.getState().cursor);
      }}
    >
      {playing ? <StopIcon /> : <PlayIcon />}
      {text(playing ? 'arrange.playing' : 'arrange.play')}
    </Button>
  );
}

export function ArrangePlayhead({
  services,
  arrangement,
  view,
}: {
  services: ShowServices;
  arrangement: Arrangement;
  view: TimeView;
}) {
  const { arrangements } = services.run;
  const playing = useStore(
    arrangements.state,
    (state) => state.playing?.id === arrangement.id,
  );
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!playing) return undefined;
    return displayFrames(() => {
      const played = arrangements.played();
      if (!line.current) return;
      line.current.hidden = played === undefined;
      if (played === undefined) return;
      const x = timeX(placeIn(arrangement, played).time, view);
      line.current.style.transform = `translateX(${String(x)}px)`;
    });
  }, [playing, arrangements, arrangement, view]);
  if (!playing) return null;
  return <span ref={line} className="marker playhead" hidden />;
}
