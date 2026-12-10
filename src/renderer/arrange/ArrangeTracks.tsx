import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import {
  dropLength,
  nextStart,
  type Arrangement,
  type Clip,
} from '../../domain/arrangements';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { ScenePictures } from '../pictures/scene-pictures';
import { ZoomButtons } from '../timeline/TimelineChrome';
import { useWidth } from '../timeline/use-canvas-input';
import {
  clampTime,
  finestStep,
  fitTime,
  sideText,
  rulerMarks,
  snapStep,
  snapTime,
  timeX,
  xTime,
  zoomedTime,
  type TimeView,
} from './arrange-geometry';
import type { ArrangeSessionStore } from './arrange-session';
import {
  ClipBox,
  ClipGhost,
  sceneName,
  sideEdgeX,
  type ClipParts,
} from './ArrangeClips';
import { clipKey } from './clip-keys';
import { ClipSideList } from './ClipSideList';
import { pickedSurfaces } from './stage-view';
import { bodyY, measuredRows } from './track-rows';
import { useBoxSelect, type Boxing } from './use-box-select';
import { useClipDrag, type ClipDrag } from './use-clip-drag';
import { useSceneDrop, type SceneDrop } from './use-scene-drop';
import { RegionHeading } from '../ui/RegionHeading';
import { heldFor } from '../ui/binds';

export const NAMES_WIDTH = 160;

const localX = (event: { clientX: number }, element: Element) =>
  event.clientX - element.getBoundingClientRect().left;

function useTimeView(id: string, length: number, width: number) {
  const [view, setRaw] = useState<TimeView>({ pps: 10, scroll: 0 });
  const [fitting, setFitting] = useState(true);
  useEffect(() => {
    setFitting(true);
  }, [id]);
  useEffect(() => {
    if (fitting && width > 0) setRaw(fitTime(width, length));
  }, [fitting, width, length]);
  const setView = (next: TimeView) => {
    setFitting(false);
    setRaw(clampTime(next, length, width));
  };
  return {
    view,
    setView,
    fit: () => {
      setFitting(true);
    },
    zoom: (factor: number) => {
      setView(zoomedTime(view, factor, width / 2, length, width));
    },
  };
}

export function dropPlace(
  arrangement: Arrangement,
  surface: string,
  start: number,
): { start: number; length: number } | undefined {
  if (start >= arrangement.length) return undefined;
  const room =
    (nextStart(arrangement, surface, start) ?? arrangement.length) - start;
  return { start, length: Math.min(dropLength(arrangement.unit), room) };
}

export interface TrackProps {
  project: Project;
  arrangement: Arrangement;
  store: ProjectStore;
  session: ArrangeSessionStore;
  pictures: ScenePictures | undefined;
  view: TimeView;
  beatSeconds: number;
  editable: boolean;
}

interface TrackShared {
  props: TrackProps;
  drag: ClipDrag;
  drop: SceneDrop;
  marks: ReactNode;
}

function TrackName({
  session,
  surface,
}: {
  session: ArrangeSessionStore;
  surface: { id: string; name: string };
}) {
  const picked = useStore(session, (state) =>
    state.surfaces.includes(surface.id),
  );
  return (
    <button
      type="button"
      className="track-name"
      aria-pressed={picked}
      onClick={(event) => {
        const add = heldFor(event, 'tracks.surface.toggle');
        const before = session.getState().surfaces;
        session.setState({
          surfaces: add
            ? pickedSurfaces(before, surface.id, true)
            : [surface.id],
        });
      }}
    >
      {surface.name}
    </button>
  );
}

function Ghosts({
  shared,
  surface,
  parts,
}: {
  shared: TrackShared;
  surface: string;
  parts: ClipParts;
}) {
  const { preview } = shared.drag;
  if (preview?.kind !== 'move') return null;
  return preview.clips
    .filter((place) => place.surface === surface)
    .map((place) => {
      const clip = shared.props.arrangement.clips.find(
        (entry) => entry.id === place.id,
      );
      return (
        clip && (
          <ClipGhost
            key={place.id}
            place={place}
            clip={clip}
            parts={parts}
            preview={preview}
          />
        )
      );
    });
}

function SideMarks({
  shared,
  surface,
}: {
  shared: TrackShared;
  surface: string;
}) {
  const { preview, held } = shared.drag;
  if (preview?.kind !== 'side' || held?.clip.surface !== surface) return null;
  const { clip } = held;
  const plan = preview.clips.find((entry) => entry.id === clip.id);
  const sided = plan ? { ...clip, transitions: plan.transitions } : clip;
  return (
    <>
      <span
        className="side-was"
        style={{ left: sideEdgeX(clip, shared.props, preview.side) }}
        aria-hidden="true"
      />
      <span
        className="well compact side-readout"
        style={{ left: sideEdgeX(sided, shared.props, preview.side) }}
      >
        {sideText(shared.props.arrangement.unit, preview.length)}
      </span>
    </>
  );
}

function Landing({
  shared,
  surface,
}: {
  shared: TrackShared;
  surface: string;
}) {
  const { landing } = shared.drop;
  const { project, arrangement, session, view } = shared.props;
  if (!landing?.surfaces.includes(surface)) return null;
  const place = dropPlace(arrangement, surface, landing.start);
  if (!place) return null;
  return (
    <span
      className="clip landing"
      style={{ left: timeX(place.start, view), width: place.length * view.pps }}
      aria-hidden="true"
    >
      <span className="clip-name">
        {sceneName(project, session.getState().dragging ?? '')}
      </span>
    </span>
  );
}

function Track({
  shared,
  surface,
}: {
  shared: TrackShared;
  surface: { id: string; name: string };
}) {
  const { props, drag, drop } = shared;
  const { arrangement, session } = props;
  const selected = useStore(session, (state) => state.clips);
  const open = useStore(session, (state) => state.side);
  const picked = useStore(session, (state) =>
    state.surfaces.includes(surface.id),
  );
  const sizing =
    drag.preview?.kind === 'side' && drag.held?.clip.surface === surface.id;
  return (
    <div
      className={picked ? 'arrange-track picked' : 'arrange-track'}
      role="group"
      aria-label={surface.name}
      data-surface={surface.id}
    >
      <TrackName session={session} surface={surface} />
      <div
        className={sizing ? 'track-lane sizing' : 'track-lane'}
        onDragOver={(event) => {
          drop.over(event, surface.id);
        }}
        onDragLeave={drop.leave}
        onDrop={(event) => {
          drop.drop(event, surface.id);
        }}
      >
        {arrangement.clips
          .filter((clip: Clip) => clip.surface === surface.id)
          .map((clip) => (
            <ClipBox
              key={clip.id}
              clip={clip}
              parts={props}
              selected={selected.includes(clip.id)}
              drag={drag}
              open={
                props.editable && open?.clip === clip.id ? open.side : undefined
              }
            />
          ))}
        <Ghosts shared={shared} surface={surface.id} parts={props} />
        <Landing shared={shared} surface={surface.id} />
        <SideMarks shared={shared} surface={surface.id} />
        {shared.marks}
      </div>
    </div>
  );
}

function Ruler({
  arrangement,
  view,
  width,
  session,
  playhead,
}: {
  arrangement: Arrangement;
  view: TimeView;
  width: number;
  session: ArrangeSessionStore;
  playhead: ReactNode;
}) {
  const cursor = useStore(session, (state) => state.cursor);
  const snaps = useStore(session, (state) => state.snaps);
  const step = snapStep(arrangement.unit, snaps[arrangement.unit]);
  const dragging = useRef<number | undefined>(undefined);
  const place = (event: PointerEvent<HTMLElement>) => {
    const time = xTime(localX(event, event.currentTarget), view);
    const free = heldFor(event, 'tracks.ruler.free');
    session.setState({
      cursor: Math.min(arrangement.length, snapTime(time, step, free)),
    });
  };
  return (
    <div
      className="timeline-ruler"
      role="group"
      aria-label={text('arrange.ruler')}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        dragging.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        place(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current === event.pointerId) place(event);
      }}
      onPointerUp={() => {
        dragging.current = undefined;
      }}
    >
      {rulerMarks(arrangement.unit, arrangement.length, view, width).map(
        (mark) => (
          <span
            key={mark.label}
            className="ruler-tick ruler-bar"
            style={{ left: mark.x }}
            aria-hidden="true"
          >
            {mark.label}
          </span>
        ),
      )}
      <span
        className="marker preview-cursor"
        style={{ transform: `translateX(${String(timeX(cursor, view))}px)` }}
        aria-label={text('arrange.cursor')}
      />
      {playhead}
    </div>
  );
}

function BoxMark({ box }: { box: Boxing | undefined }) {
  if (!box) return null;
  return (
    <span
      className="marquee"
      style={{
        left: Math.min(box.x0, box.x1),
        top: Math.min(box.y0, box.y1),
        width: Math.abs(box.x1 - box.x0),
        height: Math.abs(box.y1 - box.y0),
      }}
      aria-hidden="true"
    />
  );
}

function dragLook(drag: ClipDrag) {
  const { preview } = drag;
  if (preview?.kind !== 'move') return '';
  if (!preview.ok) return ' refusing';
  return preview.copy ? ' copying' : '';
}

export function shownTracks(project: Project) {
  const { outputDestinations, mappingSurfaces } = project.projectionArrangement;
  return outputDestinations.map((output) => ({
    output,
    surfaces: mappingSurfaces.filter(
      (surface) => surface.outputDestinationId === output.id,
    ),
  }));
}

function useBody() {
  const ref = useRef<HTMLDivElement>(null);
  const y = (clientY: number) =>
    ref.current ? bodyY(ref.current, clientY) : 0;
  return {
    ref,
    rows: () => (ref.current ? measuredRows(ref.current) : []),
    y,
    at: (event: { clientX: number; clientY: number }): [number, number] => [
      ref.current ? localX(event, ref.current) : 0,
      y(event.clientY),
    ],
    keepKeys: () => {
      queueMicrotask(() => {
        const tracks = ref.current?.closest<HTMLElement>('.arrange-tracks');
        if (tracks && !tracks.contains(document.activeElement)) {
          tracks.focus({ preventScroll: true });
        }
      });
    },
  };
}

function TracksHead({
  arrangement,
  session,
  time,
  width,
  playhead,
  corner,
}: {
  corner: ReactNode;
  arrangement: Arrangement;
  session: ArrangeSessionStore;
  time: ReturnType<typeof useTimeView>;
  width: number;
  playhead: ReactNode;
}) {
  const { view } = time;
  const end = Math.max(0, arrangement.length * view.pps - width);
  return (
    <div className="arrange-head">
      <ZoomButtons
        onZoom={time.zoom}
        onFit={time.fit}
        fitLabel={text('arrange.fit')}
      />
      <input
        type="range"
        className="timeline-scrollbar"
        aria-label={text('timeline.scroll')}
        min={0}
        max={Math.round(end)}
        step={1}
        value={Math.round(Math.min(end, view.scroll))}
        onChange={(event) => {
          time.setView({ ...view, scroll: Number(event.target.value) });
        }}
      />
      <span className="arrange-corner">{corner}</span>
      <Ruler
        arrangement={arrangement}
        view={view}
        width={width}
        session={session}
        playhead={playhead}
      />
    </div>
  );
}

function Marks({
  session,
  view,
  playhead,
}: {
  session: ArrangeSessionStore;
  view: TimeView;
  playhead: ReactNode;
}) {
  const cursor = useStore(session, (state) => state.cursor);
  return (
    <>
      <span
        className="marker preview-cursor"
        style={{ transform: `translateX(${String(timeX(cursor, view))}px)` }}
      />
      {playhead}
    </>
  );
}

export function ArrangeTracks({
  playhead,
  corner,
  ...props
}: Omit<TrackProps, 'view'> & {
  corner?: ReactNode;
  playhead?: ((view: TimeView) => ReactNode) | undefined;
}) {
  const { project, arrangement, session } = props;
  const lanes = useWidth();
  const body = useBody();
  const width = Math.max(0, lanes.width - NAMES_WIDTH);
  const time = useTimeView(arrangement.id, arrangement.length, width);
  const { view } = time;
  const full = { ...props, view };
  const groups = shownTracks(project);
  const tracks = groups.flatMap((group) => group.surfaces.map((s) => s.id));
  const drag = useClipDrag(full, { tracks, ...body }, body.keepKeys);
  const drop = useSceneDrop(full, tracks);
  const box = useBoxSelect({ ...full, names: NAMES_WIDTH, ...body });
  const snaps = useStore(session, (state) => state.snaps);
  const played = playhead?.(view);
  const marks = <Marks session={session} view={view} playhead={played} />;
  const shared: TrackShared = { props: full, drag, drop, marks };
  return (
    <div
      className={`arrange-tracks${dragLook(drag)}`}
      ref={lanes.ref}
      tabIndex={-1}
      onKeyDown={(event) => {
        clipKey(event, full, {
          tracks,
          step: snapStep(arrangement.unit, snaps[arrangement.unit]),
          finest: finestStep(arrangement.unit),
          cancel: () => drag.cancel() || box.cancel(),
          bpm: 60 / props.beatSeconds,
          keepKeys: body.keepKeys,
        });
      }}
    >
      <TracksHead
        arrangement={arrangement}
        session={session}
        time={time}
        width={width}
        playhead={played}
        corner={corner}
      />
      <div
        className="arrange-body"
        ref={body.ref}
        onPointerDown={box.down}
        onPointerMove={box.move}
        onPointerUp={box.up}
        onWheel={(event) => {
          if (!heldFor(event, 'tracks.wheel.zoom')) return;
          time.setView(
            zoomedTime(
              view,
              event.deltaY < 0 ? 1.25 : 0.8,
              localX(event, event.currentTarget) - NAMES_WIDTH,
              arrangement.length,
              width,
            ),
          );
        }}
      >
        {groups.map(({ output, surfaces }) =>
          surfaces.length === 0 ? null : (
            <div key={output.id} className="arrange-output">
              <RegionHeading>{output.name}</RegionHeading>
              {surfaces.map((surface) => (
                <Track key={surface.id} shared={shared} surface={surface} />
              ))}
            </div>
          ),
        )}
        <BoxMark box={box.box} />
      </div>
      <ClipSideList props={full} />
    </div>
  );
}
