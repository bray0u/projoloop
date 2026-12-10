import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { BEATS_PER_BAR } from '../../domain/launch';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import type { Side, SideMark } from '../../domain/transitions';
import { ClipSide, PARTS_WIDTH } from '../arrange/ArrangeClips';
import { partWidths } from '../arrange/part-widths';
import { ScenePicture } from '../arrange/ArrangeSide';
import { NAMES_WIDTH, shownTracks } from '../arrange/ArrangeTracks';
import { displayFrames } from '../display-frames';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useWidth } from '../timeline/use-canvas-input';
import { RegionHeading } from '../ui/RegionHeading';
import { sceneName } from './run-labels';
import {
  drawnSpan,
  LANES_ACROSS,
  LANES_PAST,
  lanesNow,
  playingSpan,
  type BarTick,
  type Span,
} from './running-lanes';
import type { ShowServices } from './services';

const barNow = (services: ShowServices) =>
  Math.floor(services.clock.position(performance.now()) / BEATS_PER_BAR);

function useLanes(services: ShowServices, bar: number) {
  const { run, store, clock } = services;
  const project = useStore(store, (state) => state.project);
  const shown = useStore(run, (state) => state.shown);
  const pending = useStore(run, (state) => state.pending);
  const player = useStore(run.arrangements.state);
  const auto = useStore(run.auto.state);
  const bpm = useStore(clock.status, (state) => state.bpm);
  return useMemo(() => {
    const time = performance.now();
    const beat = clock.position(time);
    return {
      project,
      origin: bar * BEATS_PER_BAR,
      beat,
      ...lanesNow({
        project,
        shown,
        pending,
        player,
        played: run.arrangements.played(),
        auto,
        now: { beat, timeMs: time },
        bpm,
      }),
    };
  }, [project, shown, pending, player, auto, bpm, bar, run, clock]);
}

const px = (value: number) => `${value.toFixed(2)}px`;

function setStyle(
  part: HTMLElement,
  name: 'left' | 'width' | 'transform' | 'maxWidth',
  value: string,
): void {
  if (part.style[name] !== value) part.style[name] = value;
}

interface PlayingParts {
  edge: number;
  end: number;
}

const partOf = (clip: HTMLElement, side: 'start' | 'end') =>
  clip.querySelector<HTMLElement>(`:scope > .clip-side.${side}`);

const shownBeats = (beats: string | undefined, cut: number) =>
  beats === undefined ? 0 : Math.max(0, Number(beats) - cut);

function placeParts(
  clip: HTMLElement,
  span: { from: number; to: number | undefined },
  drawn: { from: number; to: number },
  perBeat: number,
): PlayingParts {
  const start = partOf(clip, 'start');
  const end = partOf(clip, 'end');
  const { startBeats, endBeats } = clip.dataset;
  const widths = partWidths(
    {
      start: shownBeats(startBeats, drawn.from - span.from),
      end: end
        ? shownBeats(endBeats, (span.to ?? drawn.to) - drawn.to)
        : undefined,
    },
    perBeat,
    (drawn.to - drawn.from) * perBeat,
  );
  const starts = start !== null && startBeats !== undefined;
  if (starts) setStyle(start, 'width', px(widths.start));
  if (end && endBeats !== undefined) setStyle(end, 'width', px(widths.end));
  clip.querySelector('.clip-face')?.classList.toggle('bare', widths.bare);
  return { edge: starts ? widths.start : 0, end: widths.end };
}

function placeLanes(
  root: HTMLElement,
  beat: number,
  origin: number,
  perBeat: number,
): void {
  const left = beat - LANES_PAST;
  const roll = `translateX(${px((origin - left) * perBeat)})`;
  for (const part of root.querySelectorAll<HTMLElement>('.running-move')) {
    setStyle(part, 'transform', roll);
  }
  const playing = new Map<Element | null, PlayingParts>();
  for (const clip of root.querySelectorAll<HTMLElement>('.clip')) {
    const { from, to } = clip.dataset;
    const span = {
      from: Number(from),
      to: to === undefined ? undefined : Number(to),
    };
    const drawn = drawnSpan(span, left, left + LANES_ACROSS);
    clip.hidden = drawn === undefined;
    if (!drawn) continue;
    const width = (drawn.to - drawn.from) * perBeat;
    setStyle(clip, 'left', px((drawn.from - origin) * perBeat));
    setStyle(clip, 'width', px(width));
    clip.classList.toggle('narrow', width < PARTS_WIDTH);
    const parts = placeParts(clip, span, drawn, perBeat);
    if (clip.dataset.playing === undefined) continue;
    const x = (drawn.from - left) * perBeat;
    playing.set(clip.closest('.track-lane'), {
      ...parts,
      edge: x + parts.edge,
    });
  }
  for (const pin of root.querySelectorAll<HTMLElement>('.running-pin')) {
    const parts = playing.get(pin.parentElement);
    if (parts) placePin(pin, { beat, perBeat, parts });
  }
}

const PICTURE_WIDTH = 28;
const PIN_OFFSET = 2;

function placePin(
  pin: HTMLElement,
  at: { beat: number; perBeat: number; parts: PlayingParts },
): void {
  const { beat, perBeat, parts } = at;
  const shift = Math.max(0, parts.edge - LANES_PAST * perBeat - PIN_OFFSET);
  setStyle(pin, 'transform', `translateX(${px(shift)})`);
  const { to } = pin.dataset;
  if (to === undefined) {
    pin.hidden = false;
    setStyle(pin, 'maxWidth', '');
    return;
  }
  const end = parts.end > 0 ? parts.end + PIN_OFFSET : 0;
  const room = (Number(to) - beat) * perBeat - end - shift;
  pin.hidden = room < PICTURE_WIDTH;
  if (!pin.hidden) setStyle(pin, 'maxWidth', px(room));
}

function useRoll(
  services: ShowServices,
  rolling: boolean,
  lanes: { origin: number },
  perBeat: number,
  onBar: (bar: number) => void,
) {
  const root = useRef<HTMLElement>(null);
  const { origin } = lanes;
  useLayoutEffect(() => {
    if (!root.current) return;
    const beat = services.clock.position(performance.now());
    placeLanes(root.current, beat, origin, perBeat);
  }, [services, lanes, origin, perBeat]);
  useEffect(() => {
    if (!rolling) return undefined;
    return displayFrames(() => {
      if (!root.current) return;
      const beat = services.clock.position(performance.now());
      placeLanes(root.current, beat, origin, perBeat);
      onBar(Math.floor(beat / BEATS_PER_BAR));
    });
  }, [services, rolling, origin, perBeat, onBar]);
  return root;
}

const KIND_CLASS: Record<Span['kind'], string> = {
  played: 'clip',
  coming: 'clip',
  waiting: 'clip clip-waiting',
  guess: 'clip clip-guess',
};

interface SceneParts {
  project: Project;
  pictures: ScenePictures | undefined;
}

function SceneFace({ scene, parts }: { scene: string; parts: SceneParts }) {
  return (
    <>
      <ScenePicture
        pictures={parts.pictures}
        scene={scene}
        className="clip-picture"
      />
      <span className="clip-name">{sceneName(parts.project, scene)}</span>
    </>
  );
}

function laneData(span: Span, playing: boolean) {
  const start = span.kind === 'waiting' ? undefined : span.marks?.start;
  return {
    'data-from': span.from,
    'data-to': span.to,
    'data-start-beats': start?.beats,
    'data-end-beats': span.marks?.end?.beats,
    'data-playing': playing ? '' : undefined,
  };
}

function LaneClip({
  span,
  parts,
  playing,
}: {
  span: Span;
  parts: SceneParts;
  playing: boolean;
}) {
  const { marks } = span;
  const look = `${KIND_CLASS[span.kind]} parts`;
  const data = laneData(span, playing);
  return (
    <span
      className={span.to === undefined ? `${look} clip-open` : look}
      {...data}
    >
      {marks && (
        <LaneSide
          side="start"
          mark={marks.start}
          plays={data['data-start-beats'] !== undefined}
        />
      )}
      <span className="clip-face">
        {!playing && <SceneFace scene={span.scene} parts={parts} />}
      </span>
      {marks?.end && (
        <LaneSide
          side="end"
          mark={marks.end}
          plays={data['data-end-beats'] !== undefined}
        />
      )}
    </span>
  );
}

function LaneSide({
  side,
  mark,
  plays,
}: {
  side: Side;
  mark: SideMark;
  plays: boolean;
}) {
  return <ClipSide side={side} kind={mark.kind} own={mark.own} plays={plays} />;
}

function Lane({
  spans,
  beat,
  parts,
}: {
  spans: readonly Span[];
  beat: number;
  parts: SceneParts;
}) {
  const playing = playingSpan(spans, beat);
  return (
    <div className="track-lane">
      <div className="running-move">
        {spans.map((span) => (
          <LaneClip
            key={`${span.kind} ${String(span.from)}`}
            span={span}
            parts={parts}
            playing={span === playing}
          />
        ))}
      </div>
      <NowMarks />
      {playing && (
        <span className="running-pin" data-to={playing.to}>
          <SceneFace scene={playing.scene} parts={parts} />
        </span>
      )}
    </div>
  );
}

function NowMarks() {
  return (
    <>
      <span className="running-past" />
      <span className="marker playhead running-now" />
    </>
  );
}

function Ruler({ ticks, origin }: { ticks: BarTick[]; origin: number }) {
  return (
    <div className="timeline-ruler running-ruler" aria-hidden="true">
      <div className="running-move">
        {ticks.map((tick) => (
          <span
            key={tick.beat}
            className="ruler-tick ruler-bar"
            style={{
              left: `calc(var(--per-beat) * ${String(tick.beat - origin)})`,
            }}
          >
            {tick.bar}
          </span>
        ))}
      </div>
      <NowMarks />
    </div>
  );
}

export function RunningView({
  services,
  shown,
}: {
  services: ShowServices;
  shown: boolean;
}) {
  const [bar, setBar] = useState(() => barNow(services));
  const lanes = useLanes(services, bar);
  const size = useWidth();
  const perBeat = Math.max(0, size.width - NAMES_WIDTH) / LANES_ACROSS;
  const root = useRoll(services, shown, lanes, perBeat, setBar);
  const { project, spans } = lanes;
  const parts = { project, pictures: services.pictures };
  return (
    <section
      ref={root}
      className="arrange-frame running-frame"
      aria-label={text('run.running')}
      style={
        {
          '--per-beat': px(perBeat),
          '--now-at': px(LANES_PAST * perBeat),
        } as React.CSSProperties
      }
    >
      <div className="arrange-tracks" ref={size.ref}>
        <div className="arrange-head">
          <span className="arrange-corner" />
          <Ruler ticks={lanes.ticks} origin={lanes.origin} />
        </div>
        <div className="arrange-body">
          {shownTracks(project).map(({ output, surfaces }) =>
            surfaces.length === 0 ? null : (
              <div key={output.id} className="arrange-output">
                <RegionHeading>{output.name}</RegionHeading>
                {surfaces.map((surface) => (
                  <div
                    key={surface.id}
                    className="arrange-track"
                    role="group"
                    aria-label={surface.name}
                  >
                    <span className="track-name">{surface.name}</span>
                    <Lane
                      spans={spans.get(surface.id) ?? []}
                      beat={lanes.beat}
                      parts={parts}
                    />
                  </div>
                ))}
              </div>
            ),
          )}
        </div>
      </div>
    </section>
  );
}
