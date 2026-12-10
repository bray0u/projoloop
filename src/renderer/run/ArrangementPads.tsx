import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { placeIn } from '../../domain/arrangement-play';
import { countsBeats, type Arrangement } from '../../domain/arrangements';
import { text } from '../../domain/strings';
import { BEATS_PER_BAR } from '../../domain/timeline';
import { clockText, lengthText } from '../arrange/arrange-geometry';
import { displayFrames } from '../display-frames';
import { Button } from '../ui/Button';
import { Section } from '../ui/Dialog';
import { useSlab } from '../ui/slab';
import { tidyNumber } from '../ui/field-formats';
import { ButtonGroup } from '../ui/ButtonGroup';
import { useBindAction } from './BindControls';
import { waitingNote } from './run-labels';
import type { Playing } from './arrangement-player';
import { waitingBeats } from './run-pads';
import type { ShowServices } from './services';
import { useBeatNow } from './use-beat-now';

export function arrangementNote(arrangement: Arrangement): string {
  return text('run.arrangement.note', {
    length: lengthText(arrangement.unit, arrangement.length),
    end: text(`arrange.end.${arrangement.atEnd}`),
  });
}

export function playingNote(arrangement: Arrangement, played: number): string {
  const { time } = placeIn(arrangement, played);
  if (countsBeats(arrangement.unit)) {
    return text('run.arrangement.at.bars', {
      now: String(Math.floor(time / BEATS_PER_BAR) + 1),
      of: tidyNumber(arrangement.length / BEATS_PER_BAR),
    });
  }
  return text('run.arrangement.at.time', {
    now: clockText(Math.floor(time)),
    of: clockText(arrangement.length),
  });
}

function PlayingNote({
  services,
  arrangement,
}: {
  services: ShowServices;
  arrangement: Arrangement;
}) {
  const note = useRef<HTMLSpanElement>(null);
  const { arrangements } = services.run;
  useEffect(
    () =>
      displayFrames(() => {
        const played = arrangements.played();
        if (note.current && played !== undefined) {
          note.current.textContent = playingNote(arrangement, played);
        }
      }),
    [arrangements, arrangement],
  );
  return <span ref={note} className="tile-note" />;
}

function PadNote({
  services,
  arrangement,
  playing,
  beat,
}: {
  services: ShowServices;
  arrangement: Arrangement;
  playing: Playing | undefined;
  beat: number;
}) {
  const timing = useStore(
    services.store,
    (state) => state.project.launchTiming,
  );
  if (playing?.started) {
    return <PlayingNote services={services} arrangement={arrangement} />;
  }
  return (
    <span className="tile-note">
      {playing
        ? waitingNote(timing, waitingBeats(playing.boundary, beat))
        : arrangementNote(arrangement)}
    </span>
  );
}

function ArrangementPad({
  services,
  arrangement,
  edges,
  beat,
  onOpen,
}: {
  services: ShowServices;
  arrangement: Arrangement;
  edges: string;
  beat: number;
  onOpen: (id: string) => void;
}) {
  const { run } = services;
  const playing = useStore(run.arrangements.state, (state) =>
    state.playing?.id === arrangement.id ? state.playing : undefined,
  );
  const target = { kind: 'arrangement', arrangement: arrangement.id } as const;
  const bind = useBindAction(services, target, arrangement.name);
  const waiting = playing && !playing.started;
  return (
    <li className={`preset-pad-cell ${edges}`}>
      <Button
        recess="none"
        className={`preset-pad slab-part${waiting ? ' waiting' : ''}`}
        aria-pressed={playing !== undefined && !waiting}
        aria-label={text('run.arrangement.play', { name: arrangement.name })}
        onClick={() => {
          run.arrangements.toggle(arrangement.id);
          onOpen(arrangement.id);
        }}
      >
        <span className="pad-name">{arrangement.name}</span>
        <PadNote
          services={services}
          arrangement={arrangement}
          playing={playing}
          beat={beat}
        />
      </Button>
      <ButtonGroup
        label={text('run.arrangement.pad.actions', { name: arrangement.name })}
        items={[bind]}
      />
    </li>
  );
}

export function ArrangementPads({
  services,
  onOpen,
}: {
  services: ShowServices;
  onOpen: (id: string) => void;
}) {
  const { store, run } = services;
  const arrangements = useStore(store, (state) => state.project.arrangements);
  const playing = useStore(run.arrangements.state, (state) => state.playing);
  const beat = useBeatNow(services, playing !== undefined && !playing.started);
  const slab = useSlab<HTMLUListElement>(arrangements.length, true);
  if (arrangements.length === 0) return null;
  return (
    <Section title={text('run.arrangements')} className="run-arrangements">
      <ul ref={slab.ref} className="preset-pads slab" style={slab.style}>
        {arrangements.map((arrangement, index) => (
          <ArrangementPad
            key={arrangement.id}
            services={services}
            arrangement={arrangement}
            edges={slab.edges(index)}
            beat={beat}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </Section>
  );
}
