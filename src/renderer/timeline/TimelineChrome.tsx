import { useState } from 'react';
import type { Scene } from '../../domain/project';
import type { CommitResult, ProjectStore } from '../../domain/project-store';
import { settingKey } from '../../domain/setting-key';
import { text } from '../../domain/strings';
import {
  BEATS_PER_BAR,
  CYCLE_BARS,
  MAX_CYCLE_BEATS,
} from '../../domain/timeline';
import { cycleBlockers, setCycle } from '../../domain/timeline-edits';
import type { FieldFormat } from '../ui/field-formats';
import { ButtonGroup } from '../ui/ButtonGroup';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { AddIcon, FitIcon, ZoomOutIcon } from '../ui/icons';
import { ValueField } from '../ui/ValueField';
import { beatNumber, SNAPS, type Snap, type View } from './timeline-geometry';
import { laneName, type LaneRow } from './timeline-rows';

const wholeBeats: FieldFormat<number> = {
  format: String,
  parse(typed) {
    const beats = Number(typed.trim());
    return Number.isInteger(beats) && beats >= 1 ? beats : undefined;
  },
};

const CUSTOM = 'custom';
const PRESETS = CYCLE_BARS.map((bars) => String(bars * BEATS_PER_BAR));

function loopName(choice: string): string {
  if (choice === CUSTOM) return text('timeline.cycle.custom');
  const bars = Number(choice) / BEATS_PER_BAR;
  return bars === 1 ? text('timeline.cycle.bar') : String(bars);
}

function loopFullName(choice: string): string {
  if (choice === CUSTOM) return text('timeline.cycle.custom.full');
  const bars = Number(choice) / BEATS_PER_BAR;
  return bars === 1
    ? text('timeline.cycle.full.bar', { beats: choice })
    : text('timeline.cycle.full.bars', { bars: String(bars), beats: choice });
}

function LoopBlockers({
  scene,
  rows,
  beats,
}: {
  scene: Scene;
  rows: readonly LaneRow[];
  beats: number | undefined;
}) {
  const blockers = beats === undefined ? [] : cycleBlockers(scene, beats);
  if (blockers.length === 0) return null;
  const nameOf = (owner: string, key: string) => {
    const row = rows.find((entry) => entry.key === settingKey(owner, key));
    return row ? laneName(row) : key;
  };
  return (
    <div className="field-problem loop-blocked" role="alert">
      <p className="sentence">{text('timeline.cycle.blocked')}</p>
      <ul>
        {blockers.map((blocker) => (
          <li key={blocker.point}>
            {text('timeline.cycle.blocker', {
              target: nameOf(blocker.target.owner, blocker.target.key),
              beat: beatNumber(blocker.beat),
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LoopLength({
  scene,
  store,
  rows,
  newId,
}: {
  scene: Scene;
  store: ProjectStore;
  rows: readonly LaneRow[];
  newId: () => string;
}) {
  const { cycleBeats: cycle } = scene.timeline;
  const [custom, setCustom] = useState(!PRESETS.includes(String(cycle)));
  const [blocked, setBlocked] = useState<number>();

  const propose = (beats: number): CommitResult => {
    const refused = cycleBlockers(scene, beats).length > 0;
    setBlocked(refused ? beats : undefined);
    return refused
      ? { ok: false, reasons: [text('timeline.cycle.blocked')] }
      : store.commit(setCycle(scene.id, beats, newId));
  };

  return (
    <>
      <ChoiceButtons
        label={text('timeline.cycle')}
        value={custom ? CUSTOM : String(cycle)}
        choices={[...PRESETS, CUSTOM]}
        name={loopName}
        fullName={loopFullName}
        onChange={(choice) => {
          setCustom(choice === CUSTOM);
          if (choice !== CUSTOM) propose(Number(choice));
        }}
      />
      {custom && (
        <ValueField
          label={text('timeline.cycle.beats')}
          value={cycle}
          format={wholeBeats}
          problem={text('timeline.cycle.problem', {
            max: String(MAX_CYCLE_BEATS),
          })}
          onCommit={(beats) =>
            beats > MAX_CYCLE_BEATS
              ? { ok: false, reasons: [] }
              : propose(beats)
          }
        />
      )}
      <LoopBlockers scene={scene} rows={rows} beats={blocked} />
    </>
  );
}

const snapFullName = (snap: Snap): string =>
  snap === 'bar' || snap === 'beat'
    ? text(`timeline.snap.${snap}`)
    : text('timeline.snap.part', { part: text(`timeline.snap.${snap}`) });

export function TimelineToolbar({
  scene,
  store,
  rows,
  newId,
  snap,
  onSnap,
  regionRef,
}: {
  scene: Scene;
  store: ProjectStore;
  rows: readonly LaneRow[];
  newId: () => string;
  snap: Snap;
  onSnap: (snap: Snap) => void;
  regionRef: (element: HTMLElement | null) => void;
}) {
  return (
    <div
      className="timeline-toolbar"
      role="group"
      aria-label={text('timeline.toolbar')}
      ref={regionRef}
    >
      <LoopLength
        key={scene.id}
        scene={scene}
        store={store}
        rows={rows}
        newId={newId}
      />
      <ChoiceButtons<Snap>
        label={text('timeline.snap')}
        value={snap}
        choices={SNAPS}
        name={(choice) => text(`timeline.snap.${choice}`)}
        fullName={snapFullName}
        onChange={onSnap}
      />
    </div>
  );
}

export function ZoomButtons({
  onZoom,
  onFit,
  fitLabel = text('timeline.fit'),
}: {
  onZoom: (factor: number) => void;
  onFit: () => void;
  fitLabel?: string;
}) {
  return (
    <ButtonGroup
      className="timeline-zoom"
      label={text('timeline.zoom')}
      items={[
        {
          label: text('timeline.zoom.out'),
          icon: <ZoomOutIcon />,
          onRun: () => {
            onZoom(1 / 1.5);
          },
        },
        {
          label: text('timeline.zoom.in'),
          icon: <AddIcon />,
          onRun: () => {
            onZoom(1.5);
          },
        },
        { label: fitLabel, icon: <FitIcon />, onRun: onFit },
      ]}
    />
  );
}

export function TimeScroll({
  view,
  cycle,
  width,
  onView,
}: {
  view: View;
  cycle: number;
  width: number;
  onView: (view: View) => void;
}) {
  const end = Math.max(0, 3 * cycle * view.ppb - width);
  return (
    <input
      type="range"
      className="timeline-scrollbar"
      aria-label={text('timeline.scroll')}
      min={0}
      max={Math.round(end)}
      step={1}
      value={Math.round(Math.min(end, view.scroll))}
      onChange={(event) => {
        onView({ ...view, scroll: Number(event.target.value) });
      }}
    />
  );
}
