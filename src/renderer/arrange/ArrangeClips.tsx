import type { PointerEvent } from 'react';
import {
  clockOf,
  type Arrangement,
  type Clip,
} from '../../domain/arrangements';
import type { Placement } from '../../domain/clip-group';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { drawnSides, type DrawnSide } from '../../domain/clip-sides';
import {
  resolved,
  type EndKind,
  type Side,
  type StartKind,
} from '../../domain/transitions';
import {
  EndCutIcon,
  EndFadeIcon,
  StartCrossfadeIcon,
  StartCutIcon,
  StartFadeIcon,
} from '../ui/icons';
import type { ScenePictures } from '../pictures/scene-pictures';
import { timeX, type TimeView } from './arrange-geometry';
import { ScenePicture } from './ArrangeSide';
import { partWidths, SIDE_WIDTH } from './part-widths';
import type { ClipDrag, DragPreview } from './use-clip-drag';

export const sceneName = (project: Project, id: string) =>
  project.scenes.find((scene) => scene.id === id)?.name ?? '';

const SIGNS = {
  start: {
    cut: StartCutIcon,
    fade: StartFadeIcon,
    crossfade: StartCrossfadeIcon,
  },
  end: { cut: EndCutIcon, fade: EndFadeIcon },
};

export function TransitionSign({
  side,
  kind,
}: {
  side: Side;
  kind: StartKind;
}) {
  const Sign =
    side === 'start' ? SIGNS.start[kind] : SIGNS.end[kind as EndKind];
  return <Sign />;
}

export const sideTip = (side: Side, kind: StartKind) =>
  text(`transition.side.${side}`, { kind: text(`transition.${kind}`) });

function Ramp({ side, kind }: { side: Side; kind: StartKind }) {
  const rises = side === 'start' || kind === 'crossfade';
  const falls = side === 'end' || kind === 'crossfade';
  return (
    <svg className="clip-ramp" aria-hidden="true">
      {rises && <line x1="0" y1="100%" x2="100%" y2="0" />}
      {falls && <line x1="0" y1="0" x2="100%" y2="100%" />}
    </svg>
  );
}

export const pxStyle = (value: number) =>
  `${String(Number(value.toFixed(3)))}px`;

export function ClipSide({
  side,
  kind,
  own = false,
  open = false,
  width,
  plays = width !== undefined,
  kept = false,
  zone = false,
}: {
  side: Side;
  kind: StartKind;
  own?: boolean;
  open?: boolean;
  width?: number | undefined;
  plays?: boolean;
  kept?: boolean;
  zone?: boolean;
}) {
  const wide = plays ? (kept ? ' ramp kept' : ' ramp') : '';
  const look = `${own ? ' own' : ''}${open ? ' open' : ''}${wide}`;
  return (
    <span
      className={`clip-side ${side}${look}`}
      style={width === undefined ? undefined : { width: pxStyle(width) }}
      data-side={side}
      data-tip={sideTip(side, kind)}
    >
      {plays && !kept ? (
        <Ramp side={side} kind={kind} />
      ) : (
        <TransitionSign side={side} kind={kind} />
      )}
      {zone && <span className="clip-side-zone" data-zone={side} />}
    </span>
  );
}

export const PARTS_WIDTH = 72;

export interface ClipParts {
  project: Project;
  arrangement: Arrangement;
  pictures: ScenePictures | undefined;
  view: TimeView;
  beatSeconds: number;
  editable: boolean;
}

function drawnParts(clip: Clip, parts: ClipParts, width: number) {
  const { arrangement, project, view } = parts;
  const drawn = drawnSides(arrangement, clip, project.transitions);
  const lengths = {
    start: drawn.start?.length ?? 0,
    end: drawn.end?.length ?? 0,
  };
  const widths = partWidths(lengths, view.pps, width);
  const part = (side: DrawnSide | undefined, at: number) =>
    side && { width: at, kept: side.kept, settable: side.settable };
  return {
    start: part(drawn.start, widths.start),
    end: part(drawn.end, widths.end),
    bare: widths.bare,
  };
}

const clipWidth = (clip: { length: number }, view: TimeView) =>
  Math.max(4, clip.length * view.pps);

export function sideEdgeX(clip: Clip, parts: ClipParts, side: Side): number {
  const width = clipWidth(clip, parts.view);
  const left = timeX(clip.start, parts.view);
  const part = drawnParts(clip, parts, width)[side]?.width ?? SIDE_WIDTH;
  return side === 'start' ? left + part : left + width - part;
}

function sidedClip(clip: Clip, preview: DragPreview | undefined): Clip {
  const plan =
    preview?.kind === 'side'
      ? preview.clips.find((entry) => entry.id === clip.id)
      : undefined;
  return plan ? { ...clip, transitions: plan.transitions } : clip;
}

function sizingClass(
  clip: Clip,
  sided: Clip,
  preview: DragPreview | undefined,
) {
  return preview?.kind === 'side' && sided !== clip
    ? ` sizing-${preview.side}`
    : '';
}

function draggedClass(clip: Clip, preview: DragPreview | undefined) {
  if (preview?.kind !== 'move' || preview.copy) return '';
  if (!preview.clips.some((place) => place.id === clip.id)) return '';
  return preview.ok ? ' moving-from' : ' dragged-from';
}

function placeOf(clip: Clip, preview: DragPreview | undefined) {
  const resized =
    preview?.kind === 'resize'
      ? preview.clips.find((place) => place.id === clip.id)
      : undefined;
  return resized ?? clip;
}

function resizingClass(clip: Clip, { preview, held }: ClipDrag) {
  return preview?.kind === 'resize' && held?.ids.has(clip.id)
    ? ` resizing-${held.edge ?? 'end'}`
    : '';
}

function BoxSide({
  side,
  kind,
  own,
  open,
  part,
  editable,
}: {
  side: Side;
  kind: StartKind;
  own: boolean;
  open: Side | undefined;
  part: { width: number; kept: boolean; settable: boolean } | undefined;
  editable: boolean;
}) {
  return (
    <ClipSide
      side={side}
      kind={kind}
      own={own}
      open={open === side}
      width={part?.width}
      kept={part !== undefined && part.kept}
      zone={editable && part !== undefined && part.settable}
    />
  );
}

export function ClipBox({
  clip,
  parts,
  selected,
  drag,
  open,
}: {
  clip: Clip;
  parts: ClipParts;
  selected: boolean;
  drag: ClipDrag;
  open?: Side | undefined;
}) {
  const { view, project } = parts;
  const shown = placeOf(clip, drag.preview);
  const sided = sidedClip(clip, drag.preview);
  const edge = `${resizingClass(clip, drag)}${sizingClass(clip, sided, drag.preview)}`;
  const name = sceneName(project, clip.scene);
  const width = clipWidth(shown, view);
  const sides = width >= PARTS_WIDTH;
  const own = sided.transitions;
  const { start, end } = resolved(
    own,
    project.transitions,
    clockOf(parts.arrangement.unit),
  );
  const drawn = drawnParts(
    { ...clip, ...shown, transitions: own },
    parts,
    width,
  );
  const bare = sides && drawn.bare;
  return (
    <button
      type="button"
      className={`clip parts${selected ? ' selected' : ''}${draggedClass(clip, drag.preview)}${edge}`}
      style={{ left: timeX(shown.start, view), width }}
      aria-pressed={selected}
      aria-label={text('arrange.clip.label', { scene: name })}
      data-clip={clip.id}
      data-tip={parts.editable ? text('arrange.clip.tip') : undefined}
      onPointerDown={(event: PointerEvent<HTMLElement>) => {
        drag.down(event, clip);
      }}
      onPointerMove={drag.move}
      onPointerUp={drag.up}
      onPointerCancel={drag.cancel}
    >
      {sides && (
        <BoxSide
          side="start"
          kind={start.kind}
          own={own.start !== undefined}
          open={open}
          part={drawn.start}
          editable={parts.editable}
        />
      )}
      <span className={bare ? 'clip-face bare' : 'clip-face'}>
        {!bare && (
          <ScenePicture
            pictures={parts.pictures}
            scene={clip.scene}
            className="clip-picture"
          />
        )}
        <span className="clip-name">{name}</span>
      </span>
      {sides && (
        <BoxSide
          side="end"
          kind={end.kind}
          own={own.end !== undefined}
          open={open}
          part={drawn.end}
          editable={parts.editable}
        />
      )}
      {parts.editable && (
        <>
          <span
            className="clip-edge start"
            data-edge="start"
            aria-hidden="true"
          />
          <span className="clip-edge end" data-edge="end" aria-hidden="true" />
        </>
      )}
    </button>
  );
}

export function ClipGhost({
  place,
  clip,
  parts,
  preview,
}: {
  place: Placement;
  clip: Clip;
  parts: ClipParts;
  preview: Extract<DragPreview, { kind: 'move' }>;
}) {
  const { view } = parts;
  const look = preview.ok ? (preview.copy ? ' copy' : '') : ' refused';
  return (
    <span
      className={`clip ghost selected${look}`}
      style={{
        left: timeX(place.start, view),
        width: Math.max(4, place.length * view.pps),
      }}
      aria-hidden="true"
    >
      <ScenePicture
        pictures={parts.pictures}
        scene={clip.scene}
        className="clip-picture"
      />
      <span className="clip-name">{sceneName(parts.project, clip.scene)}</span>
      {preview.copy && preview.ok && <span className="clip-plus">+</span>}
    </span>
  );
}
