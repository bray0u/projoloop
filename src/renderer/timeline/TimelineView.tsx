import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from 'zustand';
import type { Project, Scene } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { LaneKey } from '../../domain/timeline';
import type { GlobalClock } from '../audio/global-clock';
import type { Selection, SessionStore, Shown } from '../app/session-store';
import { AddSetting } from './AddSetting';
import { LaneList } from './LaneList';
import { useMarkers } from './markers';
import { useRegions } from './regions';
import { timelineCommands } from './timeline-commands';
import { TimeScroll, TimelineToolbar, ZoomButtons } from './TimelineChrome';
import {
  beatX,
  clampView,
  DEFAULT_SNAP,
  fitView,
  zoomed,
  type Snap,
  type View,
} from './timeline-geometry';
import { TimelineInspector } from './TimelineInspector';
import { TimelineLanes } from './TimelineLanes';
import {
  laneRows,
  ownerSelection,
  partSettings,
  type LaneRow,
  type PartSetting,
} from './timeline-rows';
import { TimelineRuler } from './TimelineRuler';
import {
  LANE_ROW,
  NOTHING,
  laneSelected,
  stillSelected,
  type TimelineSelection,
} from './timeline-selection';
import { usePan, useWidth } from './use-canvas-input';
import { Hint } from '../ui/Hint';
import type { AppKeyId } from '../../domain/app-keys';
import { inField, keysOf, pressed, pressedIn, typingIn } from '../ui/binds';

export interface TimelineViewProps {
  project: Project;
  scene: Scene;
  store: ProjectStore;
  session: SessionStore;
  clock: GlobalClock | undefined;
  newId: () => string;
  part: Selection | undefined;
  side: HTMLElement | null;
  onGoTo: (selection: Shown) => void;
  points?: PointSelection | undefined;
}

export type PointSelection = readonly [
  TimelineSelection,
  (selection: TimelineSelection) => void,
];

function useCanvasView(sceneId: string, cycle: number, width: number) {
  const [view, setRawView] = useState<View>({ ppb: 40, scroll: 0 });
  const [fitting, setFitting] = useState(true);
  useEffect(() => {
    setFitting(true);
  }, [sceneId]);
  useEffect(() => {
    if (fitting && width > 0) setRawView(fitView(width, cycle));
  }, [fitting, width, cycle]);
  const setView = (next: View) => {
    setFitting(false);
    setRawView(clampView(next, cycle, width));
  };
  return {
    view,
    setView,
    fit: () => {
      setFitting(true);
      setRawView(fitView(width, cycle));
    },
    zoomAt: (factor: number, beat: number | undefined) => {
      const x = beat === undefined ? width / 2 : beatX(beat, cycle, view);
      setView(zoomed(view, factor, x, cycle));
    },
  };
}

export function zoomFocus(
  scene: Scene,
  selection: TimelineSelection,
  inspect: number | undefined,
): number | undefined {
  if (selection.kind !== 'points') return inspect;
  const first = scene.timeline.lanes
    .flatMap((lane) => lane.points)
    .find((point) => selection.ids.has(point.id));
  return first?.beat ?? inspect;
}

const POINT_KEYS = {
  'timeline.copy': 'copy',
  'timeline.cut': 'cut',
  'timeline.paste': 'paste',
  'timeline.duplicate': 'duplicate',
  'timeline.selectAll': 'selectAll',
} as const satisfies Partial<Record<AppKeyId, string>>;

type PointCommand = (typeof POINT_KEYS)[keyof typeof POINT_KEYS];

const POINT_KEY_IDS = keysOf(POINT_KEYS);

function commandKey(
  event: KeyboardEvent,
): 'inspector' | PointCommand | undefined {
  const { target } = event;
  if (pressed(event, 'timeline.inspector'))
    return typingIn(target) ? undefined : 'inspector';
  if (inField(target)) return undefined;
  const found = pressedIn(event, POINT_KEY_IDS);
  return found && POINT_KEYS[found.id];
}

function viewKeys(
  event: KeyboardEvent,
  regions: ReturnType<typeof useRegions>,
  clipboard: Record<PointCommand, () => void>,
): void {
  const region = pressedIn(event, ['timeline.region']);
  if (region) {
    event.preventDefault();
    regions.cycle(region.chord === 1);
    return;
  }
  const command = commandKey(event);
  if (command === undefined) return;
  event.preventDefault();
  if (command === 'inspector') regions.focus('inspector');
  else clipboard[command]();
}

const LANES_KEPT = 3;

const lanesOf = (settings: readonly PartSetting[]): LaneRow[] =>
  settings.flatMap((setting) =>
    setting.lane ? [{ ...setting, lane: setting.lane }] : [],
  );

function usePointSelection(
  scene: Scene,
  rows: readonly LaneRow[],
  kept: PointSelection | undefined,
) {
  const own = useState<TimelineSelection>(NOTHING);
  const [selection, setSelection] = kept ?? own;
  const shown = stillSelected(selection, {
    timeline: { ...scene.timeline, lanes: rows.map((row) => row.lane) },
  });
  useEffect(() => {
    if (shown !== selection) setSelection(shown);
  }, [shown, selection]);
  const first = useRef(scene.id);
  useEffect(() => {
    if (first.current !== scene.id) setSelection(NOTHING);
    first.current = scene.id;
  }, [scene.id, setSelection]);
  return { selection: shown, setSelection };
}

function useFocusedLane(
  session: SessionStore,
  rows: readonly LaneRow[],
  canvas: HTMLElement | null,
) {
  const [opened] = useState(() => session.getState().lane);
  const [key, setKey] = useState(opened);
  const names = useRef<HTMLDivElement>(null);
  const index = Math.max(
    0,
    rows.findIndex((row) => row.key === key),
  );
  useEffect(() => {
    if (opened !== undefined) canvas?.focus();
  }, [opened, canvas]);
  useEffect(() => {
    const name = names.current?.querySelector('.lane-name.focused');
    if (key !== undefined && name instanceof HTMLElement) {
      name.scrollIntoView({ block: 'nearest' });
    }
  }, [key, index]);
  return {
    index,
    names,
    setIndex: (next: number) => {
      setKey(rows[next]?.key);
    },
    show: (next: LaneKey) => {
      setKey(next);
      canvas?.focus();
    },
  };
}

export function TimelineView(props: TimelineViewProps) {
  const { project, scene, store, session, clock, newId, onGoTo, part } = props;
  const { cycleBeats: cycle } = scene.timeline;
  const lanes = useWidth();
  const width = lanes.width;
  const regions = useRegions();
  const helpId = useId();

  const settings = partSettings(scene, part);
  const rows = lanesOf(settings);
  const { selection, setSelection } = usePointSelection(
    scene,
    rows,
    props.points,
  );
  const focused = useFocusedLane(session, rows, lanes.element);
  const [snap, setSnap] = useState<Snap>(DEFAULT_SNAP);
  const [announcement, announce] = useState('');
  const canvas = useCanvasView(scene.id, cycle, width);
  const { view, setView } = canvas;

  const inspect = useStore(session, (state) =>
    state.inspect?.sceneId === scene.id ? state.inspect.beat : undefined,
  );
  const markers = useMarkers(clock, cycle, view);

  usePan(lanes.element, view, setView, (factor, x) => {
    setView(zoomed(view, factor, x, cycle));
  });

  const zoom = (factor: number) => {
    canvas.zoomAt(factor, zoomFocus(scene, selection, inspect));
  };
  const commands = timelineCommands({
    scene,
    store,
    session,
    clock,
    newId,
    snap,
    selection,
    onSelect: setSelection,
    inspect,
    announce,
    zoom,
    fit: canvas.fit,
    escape: () => {
      setSelection(NOTHING);
    },
  });
  const choose = (setting: PartSetting) => {
    if (!setting.lane) commands.addLane(setting);
    focused.show(setting.key);
  };

  return (
    <section
      className="timeline-view"
      aria-label={text('timeline.panel', { scene: scene.name })}
      onKeyDown={(event) => {
        viewKeys(event, regions, {
          copy: () => {
            commands.copy(rows);
          },
          paste: () => {
            commands.paste(rows[focused.index]);
          },
          cut: () => {
            commands.cut(rows);
          },
          duplicate: commands.duplicate,
          selectAll: () => {
            commands.selectAll(rows);
          },
        });
      }}
    >
      <section className="timeline-editor module">
        <TimelineToolbar
          scene={scene}
          store={store}
          rows={part === undefined ? rows : laneRows(scene)}
          newId={newId}
          snap={snap}
          onSnap={setSnap}
          regionRef={regions.ref('toolbar')}
        />
        <div className="timeline-head">
          <div className="lane-corner" />
          <TimelineRuler
            cycle={cycle}
            view={view}
            width={width}
            snap={snap}
            inspect={inspect}
            onInspect={(beat) => {
              session.inspect({ sceneId: scene.id, beat });
            }}
            markers={markers}
          />
          <ZoomButtons onZoom={zoom} onFit={canvas.fit} />
          <TimeScroll
            view={view}
            cycle={cycle}
            width={width}
            onView={setView}
          />
        </div>
        <div
          className="timeline-body"
          style={{
            minHeight:
              Math.min(LANES_KEPT, Math.max(1, rows.length)) * LANE_ROW,
          }}
        >
          <div
            className="lane-list-region"
            ref={(element) => {
              focused.names.current = element;
              regions.ref('lanes')(element);
            }}
            role="group"
            aria-label={text('timeline.lanes')}
            tabIndex={-1}
          >
            <LaneList
              rows={rows}
              part={part}
              focused={focused.index}
              onPick={(index, add) => {
                const row = rows[index];
                if (!row) return;
                setSelection(laneSelected(selection, row.lane, add));
                focused.show(row.key);
              }}
              onGoTo={(row) => {
                const shown = ownerSelection(row);
                if (shown) onGoTo(shown);
              }}
              onRemove={(row) => {
                commands.removeLane(row);
                regions.focus('add');
              }}
            />
          </div>
          <div className="timeline-canvas-region" ref={regions.ref('canvas')}>
            <TimelineLanes
              scene={scene}
              rows={rows}
              view={view}
              width={width}
              snap={snap}
              selection={selection}
              onSelect={setSelection}
              focused={focused.index}
              onFocusRow={focused.setIndex}
              inspect={inspect}
              markers={markers}
              commands={commands}
              areaRef={lanes.ref}
              helpId={helpId}
              announce={announce}
            />
          </div>
          {rows.length === 0 && (
            <Hint className="timeline-empty">{text('timeline.empty')}</Hint>
          )}
        </div>
        <p id={helpId} className="visually-hidden">
          {text('timeline.canvas.help')}
        </p>
      </section>
      <AddSetting
        scene={scene}
        part={part}
        settings={settings}
        onChoose={choose}
        regionRef={regions.ref('add')}
      />
      {props.side &&
        createPortal(
          <PointInspector
            project={project}
            scene={scene}
            store={store}
            selection={selection}
            regionRef={regions.ref('inspector')}
            announce={announce}
          />,
          props.side,
        )}
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

function PointInspector({
  project,
  scene,
  store,
  selection,
  regionRef,
  announce,
}: {
  project: Project;
  scene: Scene;
  store: ProjectStore;
  selection: TimelineSelection;
  regionRef: (element: HTMLElement | null) => void;
  announce: (message: string) => void;
}) {
  return (
    <div
      className="timeline-inspector inspector module"
      ref={regionRef}
      role="region"
      aria-label={text('timeline.inspector')}
      tabIndex={-1}
    >
      <TimelineInspector
        project={project}
        scene={scene}
        selection={selection}
        store={store}
        announce={announce}
      />
    </div>
  );
}
