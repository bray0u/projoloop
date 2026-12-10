import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { placeIn, shownAt } from '../../domain/arrangement-play';
import type { Arrangement } from '../../domain/arrangements';
import type { Project } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import type { MappingSurface, Point } from '../../domain/projection';
import { toStageSurfaces } from '../../domain/render-snapshot';
import {
  boundsOf,
  placeOf,
  stageBox,
  stageOutline,
  type StagePlace,
} from '../../domain/stage';
import { placeSurfaces, resetPlaces } from '../../domain/stage-edits';
import { text } from '../../domain/strings';
import { displayFrames } from '../display-frames';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useScenePicture } from '../pictures/use-scene-pictures';
import type { RenderClient } from '../render-client';
import type { RunState } from '../run/run-runtime';
import { Button } from '../ui/Button';
import { ResetIcon } from '../ui/icons';
import { useWorkerCanvas } from '../worker-canvas';
import { dropScene } from './arrange-drop';
import { shownClip, type ArrangeSessionStore } from './arrange-session';
import {
  fitStage,
  movedPlaces,
  nudgeOf,
  pickedSurfaces,
  resizedPlace,
  toPixels,
  toStage,
  turnedPlace,
  type StageFit,
} from './stage-view';
import { NO_STAGE_SCENES, type StageScenesStore } from './stage-scenes';
import { heldFor, lockedShift, pressed } from '../ui/binds';

type Readable<T> = Pick<
  StoreApi<T>,
  'getState' | 'getInitialState' | 'subscribe'
>;

export interface StageLive {
  client: Pick<RenderClient, 'attach' | 'stage'>;
  run: Readable<Pick<RunState, 'picks' | 'fades' | 'onAir'>>;
  playing: Readable<{ playing: { id: string } | undefined }>;
  scenes: StageScenesStore | undefined;
  shown: boolean;
}

type StageMode = 'stills' | 'show' | 'cursor';

export interface StageParts {
  store: ProjectStore;
  session: ArrangeSessionStore;
  pictures: ScenePictures | undefined;
  arrangement?: Arrangement | undefined;
  held?: Map<string, string | null> | undefined;
  editable: boolean;
  locked?: boolean | undefined;
  played?: (() => number | undefined) | undefined;
  live?: StageLive | undefined;
}

function useBoxSize() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        const { width, height } = entry.contentRect;
        setSize({ width, height });
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  const ref = useCallback((next: HTMLDivElement | null) => {
    setElement(next);
  }, []);
  return { ref, ...size };
}

function scenesAt(
  arrangement: Arrangement,
  surfaces: readonly MappingSurface[],
  played: number,
): Map<string, string | null> {
  const { time, ended } = placeIn(arrangement, played);
  const scenes = new Map<string, string | null>();
  for (const surface of surfaces) {
    const shown = shownAt(arrangement, surface.id, time, ended);
    if (shown) scenes.set(surface.id, shown.scene);
  }
  return scenes;
}

const NO_SCENES = new Map<string, string | null>();

const sceneKey = (scenes: Map<string, string | null>) =>
  [...scenes].map(([surface, scene]) => `${surface}:${String(scene)}`).join();

function useShownScenes(
  arrangement: Arrangement | undefined,
  surfaces: readonly MappingSurface[],
  cursor: number,
  played: StageParts['played'],
) {
  const [playing, setPlaying] = useState<Map<string, string | null>>();
  const latest = useRef({ arrangement, surfaces, played });
  latest.current = { arrangement, surfaces, played };
  const follows = played !== undefined;
  useEffect(() => {
    if (!follows) return undefined;
    let key: string | undefined;
    return displayFrames(() => {
      const now = latest.current;
      const time = now.played?.();
      const next =
        time === undefined || !now.arrangement
          ? undefined
          : scenesAt(now.arrangement, now.surfaces, time);
      const nextKey = next && sceneKey(next);
      if (nextKey === key) return;
      key = nextKey;
      setPlaying(next);
    });
  }, [follows]);
  if (!arrangement) return undefined;
  return playing ?? scenesAt(arrangement, surfaces, cursor);
}

type DragKind = 'move' | 'resize' | 'turn';

interface StageDrag {
  kind: DragKind;
  pointer: number;
  from: Point;
  start: StagePlace[];
  now: StagePlace[];
  fit: StageFit;
  alone?: string | undefined;
}

const localPoint = (
  event: { clientX: number; clientY: number },
  element: Element,
): Point => {
  const box = element.getBoundingClientRect();
  return [event.clientX - box.left, event.clientY - box.top];
};

function shownPlaces(
  saved: readonly StagePlace[],
  drag: StageDrag | undefined,
) {
  if (!drag) return saved;
  const moved = new Set(drag.now.map((place) => place.surface));
  return [...saved.filter((place) => !moved.has(place.surface)), ...drag.now];
}

function dragged(drag: StageDrag, to: Point, lock: boolean): StagePlace[] {
  if (drag.kind === 'move') {
    const shift: Point = [to[0] - drag.from[0], to[1] - drag.from[1]];
    return movedPlaces(drag.start, lock ? lockedShift(shift) : shift);
  }
  return drag.start.map((place) =>
    drag.kind === 'resize'
      ? resizedPlace(place, drag.from, to)
      : turnedPlace(place, drag.from, to),
  );
}

const samePlace = (a: StagePlace, b: StagePlace | undefined) =>
  b !== undefined &&
  a.x === b.x &&
  a.y === b.y &&
  a.size === b.size &&
  a.turn === b.turn;

const svgPoints = (points: readonly Point[], fit: StageFit) =>
  points.map((point) => toPixels(point, fit).join(',')).join(' ');

function StageFill({
  pictures,
  scene,
  outline,
  fit,
  clip,
}: {
  pictures: ScenePictures | undefined;
  scene: string | null | undefined;
  outline: Point[];
  fit: StageFit;
  clip: string;
}) {
  const url = useScenePicture(pictures, scene ?? undefined);
  const bounds = boundsOf([outline.map((point) => toPixels(point, fit))]);
  if (!url || !bounds) return null;
  return (
    <image
      className="stage-fill"
      href={url}
      x={bounds.left}
      y={bounds.top}
      width={bounds.width}
      height={bounds.height}
      preserveAspectRatio="xMidYMid slice"
      clipPath={`url(#${clip})`}
    />
  );
}

function Handles({
  box,
  fit,
  onStart,
}: {
  box: Point[];
  fit: StageFit;
  onStart: (event: PointerEvent<SVGElement>, kind: DragKind) => void;
}) {
  const corners = box.map((point) => toPixels(point, fit));
  const [topLeft = [0, 0], topRight = [0, 0]] = corners;
  const center = corners.reduce<Point>(
    ([x, y], [px, py]) => [x + px / 4, y + py / 4],
    [0, 0],
  );
  const top: Point = [
    (topLeft[0] + topRight[0]) / 2,
    (topLeft[1] + topRight[1]) / 2,
  ];
  const away = Math.hypot(top[0] - center[0], top[1] - center[1]) || 1;
  const knob: Point = [
    top[0] + ((top[0] - center[0]) / away) * 20,
    top[1] + ((top[1] - center[1]) / away) * 20,
  ];
  return (
    <g className="stage-handles">
      <polygon
        className="stage-box"
        points={corners.map((point) => point.join(',')).join(' ')}
      />
      <line
        className="stage-box"
        x1={top[0]}
        y1={top[1]}
        x2={knob[0]}
        y2={knob[1]}
      />
      {corners.map(([x, y], index) => (
        <rect
          key={index}
          className="stage-corner"
          x={x - 4}
          y={y - 4}
          width={8}
          height={8}
          aria-hidden="true"
          onPointerDown={(event) => {
            onStart(event, 'resize');
          }}
        />
      ))}
      <circle
        className="stage-turn"
        cx={knob[0]}
        cy={knob[1]}
        r={5}
        aria-hidden="true"
        onPointerDown={(event) => {
          onStart(event, 'turn');
        }}
      />
    </g>
  );
}

function useStageProject(store: ProjectStore) {
  const project = useStore(store, (state) => state.project);
  const { projectionArrangement: stage, stagePlaces } = project;
  return { project, stage, stagePlaces };
}

interface StageContext {
  parts: StageParts;
  svg: React.RefObject<SVGSVGElement | null>;
  drag: StageDrag | undefined;
  setDrag: (drag: StageDrag | undefined) => void;
  fit: StageFit;
  picked: readonly string[];
  placesOf: (ids: readonly string[]) => StagePlace[];
}

function startDrag(
  context: StageContext,
  event: PointerEvent<SVGElement>,
  kind: DragKind,
  ids: readonly string[],
  alone?: string,
) {
  const element = context.svg.current;
  if (!context.parts.editable || !element) return;
  element.setPointerCapture(event.pointerId);
  const begun = context.placesOf(ids);
  context.setDrag({
    kind,
    pointer: event.pointerId,
    from: toStage(localPoint(event, element), context.fit),
    start: begun,
    now: begun,
    fit: context.fit,
    alone,
  });
}

function pressSurface(
  context: StageContext,
  event: PointerEvent<SVGElement>,
  surface: string,
) {
  if (event.button !== 0) return;
  const { editable, session } = context.parts;
  const add = heldFor(event, 'stage.toggle');
  const next = pickedSurfaces(context.picked, surface, add);
  session.setState({ surfaces: editable || add ? next : [surface] });
  if (next.includes(surface)) {
    startDrag(context, event, 'move', next, add ? undefined : surface);
  }
}

function moveDrag(context: StageContext, event: PointerEvent<SVGElement>) {
  const { drag } = context;
  const element = context.svg.current;
  if (drag?.pointer !== event.pointerId || !element) return;
  const to = toStage(localPoint(event, element), drag.fit);
  const lock = heldFor(event, 'stage.drag.lock');
  context.setDrag({ ...drag, now: dragged(drag, to, lock) });
}

function endDrag(context: StageContext, event: PointerEvent<SVGElement>) {
  const { drag } = context;
  if (drag?.pointer !== event.pointerId) return;
  context.setDrag(undefined);
  const moved = drag.now.some(
    (place, index) => !samePlace(place, drag.start[index]),
  );
  const { store, session } = context.parts;
  if (moved) store.commit(placeSurfaces(drag.now));
  else if (drag.alone) session.setState({ surfaces: [drag.alone] });
}

function nudge(context: StageContext, event: KeyboardEvent<SVGElement>) {
  const step = nudgeOf(event);
  const { editable, store } = context.parts;
  if (!step || !editable || context.picked.length === 0) return;
  event.preventDefault();
  const moved = movedPlaces(context.placesOf(context.picked), step);
  store.commit(placeSurfaces(moved));
}

function pressEmpty(context: StageContext, event: PointerEvent<SVGElement>) {
  const { session, locked = false } = context.parts;
  if (event.target !== event.currentTarget || event.button !== 0) return;
  if (locked || session.getState().dragging !== undefined) return;
  session.setState({ surfaces: [] });
}

function stageKey(context: StageContext, event: KeyboardEvent<HTMLElement>) {
  const { session, locked = false } = context.parts;
  if (!pressed(event, 'stage.escape') || locked) return;
  event.preventDefault();
  if (context.drag) context.setDrag(undefined);
  else session.setState({ surfaces: [] });
}

function droppable(parts: StageParts): string | undefined {
  return parts.editable && parts.arrangement
    ? parts.session.getState().dragging
    : undefined;
}

function dropOn(
  context: StageContext,
  event: React.DragEvent<SVGElement>,
  surface: string,
) {
  const scene = droppable(context.parts);
  const { picked, parts } = context;
  if (scene === undefined || !parts.arrangement) return;
  event.preventDefault();
  dropScene(parts.store, parts.arrangement.id, {
    scene,
    surfaces: picked.includes(surface) ? picked : [surface],
    start: parts.session.getState().cursor,
  });
}

const moves = ({ editable, locked = false }: StageParts) => editable && !locked;

function surfaceClass(picked: boolean, played: boolean) {
  if (picked) return 'stage-surface picked';
  return played ? 'stage-surface played' : 'stage-surface';
}

function StageSurface({
  context,
  surface,
  points,
  played,
}: {
  context: StageContext;
  surface: MappingSurface;
  points: string;
  played: boolean;
}) {
  const { locked = false } = context.parts;
  const picked = !locked && context.picked.includes(surface.id);
  return (
    <polygon
      className={surfaceClass(picked, played)}
      points={points}
      role={locked ? 'img' : 'button'}
      tabIndex={locked ? undefined : 0}
      aria-label={surface.name}
      aria-pressed={locked ? undefined : picked}
      data-tip={moves(context.parts) ? text('arrange.surface.tip') : undefined}
      onPointerDown={(event) => {
        if (!locked) pressSurface(context, event, surface.id);
      }}
      onKeyDown={(event) => {
        nudge(context, event);
      }}
      onDragOver={(event) => {
        if (droppable(context.parts) !== undefined) event.preventDefault();
      }}
      onDrop={(event) => {
        dropOn(context, event, surface.id);
      }}
    />
  );
}

function StageTags({
  outlines,
  picked,
  fit,
}: {
  outlines: { surface: string; name: string; points: Point[] }[];
  picked: readonly string[];
  fit: StageFit;
}) {
  return outlines.map((outline) => {
    const corner = boundsOf([outline.points.map((p) => toPixels(p, fit))]);
    return (
      corner && (
        <span
          key={outline.surface}
          className={
            picked.includes(outline.surface) ? 'stage-tag picked' : 'stage-tag'
          }
          style={{ left: corner.left + 4, top: corner.top + 4 }}
          aria-hidden="true"
        >
          {outline.name}
        </span>
      )
    );
  });
}

function StageFills({
  pictures,
  scenes,
  outlines,
  fit,
}: {
  pictures: ScenePictures | undefined;
  scenes: Map<string, string | null>;
  outlines: { surface: string; points: Point[] }[];
  fit: StageFit;
}) {
  const clipIds = useId();
  const clipOf = (index: number) => `${clipIds}-${String(index)}`;
  return (
    <>
      <defs>
        {outlines.map((outline, index) => (
          <clipPath key={outline.surface} id={clipOf(index)}>
            <polygon points={svgPoints(outline.points, fit)} />
          </clipPath>
        ))}
      </defs>
      <g className="stage-fills">
        {outlines.map((outline, index) => (
          <StageFill
            key={outline.surface}
            pictures={pictures}
            scene={scenes.get(outline.surface)}
            outline={outline.points}
            fit={fit}
            clip={clipOf(index)}
          />
        ))}
      </g>
    </>
  );
}

function StageFocus({
  context,
  project,
  places,
}: {
  context: StageContext;
  project: Project;
  places: readonly StagePlace[];
}) {
  const stage = project.projectionArrangement;
  const focus = stage.mappingSurfaces.find(
    (surface) => surface.id === context.picked.at(-1),
  );
  if (!focus || !context.parts.editable) return null;
  return (
    <Handles
      box={stageBox(stage, places, focus)}
      fit={context.fit}
      onStart={(event, kind) => {
        startDrag(context, event, kind, [focus.id]);
      }}
    />
  );
}

function useClipSurface(parts: StageParts): string | undefined {
  const clips = useStore(parts.session, (state) => state.clips);
  return shownClip(parts.arrangement?.clips ?? [], clips)?.surface;
}

function useStageMode(live: StageLive, parts: StageParts): StageMode {
  const playing = useStore(live.playing, (state) => state.playing?.id);
  const onAir = useStore(live.run, (state) => state.onAir);
  if (!live.shown) return 'stills';
  const arrangement = parts.arrangement?.id;
  const stopped =
    arrangement === undefined
      ? parts.held !== undefined && playing === undefined
      : playing !== arrangement;
  if (onAir || !stopped) return 'show';
  return live.scenes ? 'cursor' : 'stills';
}

const STAGE_TARGET = { kind: 'stage' } as const;

function StageCanvas({
  live,
  ...shown
}: Omit<Parameters<typeof LiveCanvas>[0], 'live'> & {
  live: StageLive | undefined;
}) {
  return live ? <LiveCanvas live={live} {...shown} /> : null;
}

function LiveCanvas({
  live,
  mode,
  project,
  places,
  fit,
  size,
  cursor,
}: {
  live: StageLive;
  mode: Exclude<StageMode, 'stills'>;
  project: Project;
  places: readonly StagePlace[];
  fit: StageFit;
  size: { width: number; height: number };
  cursor: Map<string, string | null>;
}) {
  const { client, scenes } = live;
  const canvasRef = useWorkerCanvas(client, STAGE_TARGET);
  const picks = useStore(live.run, (state) => state.picks);
  const fades = useStore(live.run, (state) => state.fades);
  const cursorKey = sceneKey(cursor);
  const latest = useRef(cursor);
  latest.current = cursor;
  useEffect(() => {
    if (mode !== 'cursor' || !scenes) return undefined;
    return () => {
      scenes.setState(NO_STAGE_SCENES, true);
    };
  }, [mode, scenes]);
  useEffect(() => {
    if (mode === 'cursor') scenes?.setState(latest.current, true);
  }, [mode, scenes, cursorKey]);
  const { scale, x, y } = fit;
  const { width, height } = size;
  useEffect(() => {
    const frame = (point: Point): Point => {
      const [px, py] = toPixels(point, { scale, x, y });
      return [px / width, py / height];
    };
    const shows =
      mode === 'show' ? { picks, fades } : { picks: latest.current };
    client.stage(toStageSurfaces(project, places, frame, shows));
  }, [
    client,
    mode,
    project,
    places,
    scale,
    x,
    y,
    width,
    height,
    picks,
    fades,
    cursorKey,
  ]);
  return <canvas ref={canvasRef} className="stage-canvas" aria-hidden="true" />;
}

export function Stage(parts: StageParts) {
  return parts.live ? (
    <LiveStage parts={parts} live={parts.live} />
  ) : (
    <StageView parts={parts} mode="stills" />
  );
}

function LiveStage({ parts, live }: { parts: StageParts; live: StageLive }) {
  const mode = useStageMode(live, parts);
  return <StageView parts={parts} mode={mode} />;
}

const placesFor =
  (stage: Project['projectionArrangement'], places: readonly StagePlace[]) =>
  (ids: readonly string[]): StagePlace[] =>
    stage.mappingSurfaces
      .filter((surface) => ids.includes(surface.id))
      .map((surface) => placeOf(stage, places, surface));

function StageReset({ context }: { context: StageContext }) {
  const { editable, store } = context.parts;
  const places = useStore(store, (state) => state.project.stagePlaces);
  const away = context.picked.filter((id) =>
    places.some((place) => place.surface === id),
  );
  if (!editable || away.length === 0) return null;
  return (
    <Button
      className="stage-reset"
      aria-label={text('arrange.surface.reset')}
      data-tip={text('arrange.surface.reset')}
      onClick={() => {
        store.commit(resetPlaces(away));
      }}
    >
      <ResetIcon />
    </Button>
  );
}

function cursorScenes(
  parts: StageParts,
  surfaces: Parameters<typeof scenesAt>[1],
  cursor: number,
): Map<string, string | null> {
  if (parts.arrangement) return scenesAt(parts.arrangement, surfaces, cursor);
  return parts.held ?? NO_SCENES;
}

function StageView({ parts, mode }: { parts: StageParts; mode: StageMode }) {
  const { store, session, arrangement } = parts;
  const band = useBoxSize();
  const svg = useRef<SVGSVGElement>(null);
  const { project, stage, stagePlaces } = useStageProject(store);
  const picked = useStore(session, (state) => state.surfaces);
  const cursor = useStore(session, (state) => state.cursor);
  const clipSurface = useClipSurface(parts);
  const [drag, setDrag] = useState<StageDrag>();
  const surfaces = stage.mappingSurfaces;
  const places = shownPlaces(stagePlaces, drag);
  const outlines = surfaces.map((surface) => ({
    of: surface,
    surface: surface.id,
    name: surface.name,
    points: stageOutline(stage, places, surface),
  }));
  const bounds = boundsOf(outlines.map((outline) => outline.points));
  const scenes =
    useShownScenes(arrangement, surfaces, cursor, parts.played) ?? parts.held;
  if (!bounds || band.width === 0) {
    return <div ref={band.ref} className="arrange-stage" />;
  }
  const fit = drag?.fit ?? fitStage(bounds, band.width, band.height);
  const context: StageContext = {
    parts,
    svg,
    drag,
    setDrag,
    fit,
    picked,
    placesOf: placesFor(stage, places),
  };
  return (
    <div
      ref={band.ref}
      className="arrange-stage"
      role="group"
      aria-label={text('arrange.stage')}
      tabIndex={-1}
      onKeyDown={(event) => {
        stageKey(context, event);
      }}
    >
      {mode !== 'stills' && (
        <StageCanvas
          live={parts.live}
          mode={mode}
          project={project}
          places={places}
          fit={fit}
          size={band}
          cursor={cursorScenes(parts, surfaces, cursor)}
        />
      )}
      <svg
        ref={svg}
        width={band.width}
        height={band.height}
        onPointerDown={(event) => {
          pressEmpty(context, event);
        }}
        onPointerMove={(event) => {
          moveDrag(context, event);
        }}
        onPointerUp={(event) => {
          endDrag(context, event);
        }}
      >
        {mode === 'stills' && (
          <StageFills
            pictures={parts.pictures}
            scenes={scenes ?? NO_SCENES}
            outlines={outlines}
            fit={fit}
          />
        )}
        {outlines.map(({ of, points }) => (
          <StageSurface
            key={of.id}
            context={context}
            surface={of}
            points={svgPoints(points, fit)}
            played={clipSurface === of.id}
          />
        ))}
        <StageFocus context={context} project={project} places={places} />
      </svg>
      <StageTags outlines={outlines} picked={picked} fit={fit} />
      <StageReset context={context} />
    </div>
  );
}
