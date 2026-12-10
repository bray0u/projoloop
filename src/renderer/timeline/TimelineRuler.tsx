import { useRef, type PointerEvent } from 'react';
import { text } from '../../domain/strings';
import { wrapBeat } from '../../domain/timeline';
import {
  beatX,
  rulerTicks,
  snapped,
  xBeat,
  type Snap,
  type View,
} from './timeline-geometry';
import type { MarkerRefs } from './markers';
import { heldFor } from '../ui/binds';

export interface TimelineRulerProps {
  cycle: number;
  view: View;
  width: number;
  snap: Snap;
  inspect: number | undefined;
  onInspect: (beat: number) => void;
  markers: MarkerRefs;
}

const localX = (event: PointerEvent, element: Element) =>
  event.clientX - element.getBoundingClientRect().left;

function RulerScale({
  cycle,
  view,
  width,
}: Pick<TimelineRulerProps, 'cycle' | 'view' | 'width'>) {
  const end = beatX(cycle, cycle, view);
  return (
    <>
      <div
        className="timeline-faded"
        style={{ width: Math.max(0, beatX(0, cycle, view)) }}
      />
      <div
        className="timeline-faded"
        style={{ left: end, width: Math.max(0, width - end) }}
      />
      {rulerTicks(cycle, view, width).map((tick) => (
        <span
          key={String(tick.x)}
          className={`ruler-tick ruler-${tick.kind}${tick.faded ? ' faded' : ''}`}
          style={{ left: tick.x }}
          aria-hidden="true"
        >
          {tick.label}
        </span>
      ))}
      <span className="cycle-seam" style={{ left: end }} aria-hidden="true" />
    </>
  );
}

export function TimelineRuler(props: TimelineRulerProps) {
  const { cycle, view, snap, inspect, onInspect, markers } = props;
  const dragging = useRef<number | undefined>(undefined);

  const inspectAt = (event: PointerEvent<HTMLElement>) => {
    const beat = xBeat(localX(event, event.currentTarget), cycle, view);
    const free = heldFor(event, 'timeline.ruler.free');
    onInspect(wrapBeat(snapped(beat, snap, free), cycle));
  };

  return (
    <div
      className="timeline-ruler"
      role="group"
      aria-label={text('timeline.ruler')}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        dragging.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        inspectAt(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current === event.pointerId) inspectAt(event);
      }}
      onPointerUp={() => {
        dragging.current = undefined;
      }}
    >
      <RulerScale cycle={cycle} view={view} width={props.width} />
      {inspect !== undefined && (
        <span
          className="marker preview-cursor"
          style={{
            transform: `translateX(${String(beatX(inspect, cycle, view))}px)`,
          }}
        >
          <span className="marker-label">{text('timeline.cursor')}</span>
        </span>
      )}
      <span
        ref={markers.playhead}
        className="marker playhead"
        aria-label={text('timeline.playhead')}
      />
    </div>
  );
}
