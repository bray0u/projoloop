import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { RUN_COLUMNS } from '../../domain/columns';
import { text } from '../../domain/strings';
import { createColumnsStore, type ColumnsStore } from '../app/columns-store';
import { ArrangeTabs } from '../arrange/ArrangeTabs';
import { createArrangeSession, openTab } from '../arrange/arrange-session';
import { Button } from '../ui/Button';
import { useColumns } from '../ui/ColumnBorder';
import { SideColumnIcon } from '../ui/icons';
import { LockSwitch } from '../ui/LockSwitch';
import { usePressOutside } from '../ui/usePressOutside';
import { useHealthLine, useIncidents } from './DiagnosticsPanel';
import { saidLabel } from './run-labels';
import { RunSide, type SideTab, type SideTabSpec } from './RunSide';
import {
  openPreset,
  PresetTabs,
  PresetView,
  usePresetSession,
} from './PresetView';
import { sideTabs, useOpensHealth, type PadTab } from './RunSideTabs';
import {
  RunStage,
  RunTimeline,
  useArrangeLive,
  useEditable,
} from './RunTimeline';
import { RunningView } from './RunningView';
import type { ShowServices } from './services';

const MODES = ['arrangement', 'preset'] as const;
type Mode = (typeof MODES)[number];

function usePresetScenes(
  services: ShowServices,
  { open, following }: ReturnType<typeof usePresetSession>,
) {
  const preset = useStore(services.store, (state) =>
    openPreset(state.project.showPresets, open),
  );
  return useMemo(
    () =>
      preset && preset !== following
        ? new Map(preset.surfaces.map((entry) => [entry.id, entry.scene]))
        : undefined,
    [preset, following],
  );
}

const KEPT_OPEN = '.run-side, .run-fold';

function FoldButton({
  fold,
  tabs,
}: {
  fold: SideFold;
  tabs: readonly SideTabSpec[];
}) {
  const { open } = fold;
  if (!fold.folded) return null;
  const marked = tabs.find((tab) => Boolean(tab.mark));
  const name = text('run.side.fold');
  return (
    <Button
      className="run-fold"
      size="tabline"
      aria-pressed={open}
      aria-expanded={open}
      aria-label={name}
      data-tip={marked?.fullName ?? name}
      onClick={fold.toggle}
    >
      {marked?.mark}
      <SideColumnIcon />
    </Button>
  );
}

function viewClass({ folded, open }: SideFold): string {
  if (!folded) return 'run-view';
  return open ? 'run-view folded side-open' : 'run-view folded';
}

function useSideFold(
  folded: boolean,
  view: React.RefObject<HTMLElement | null>,
) {
  const [tab, setTab] = useState<SideTab>('show');
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  const openTab = useCallback((asked: SideTab) => {
    setTab(asked);
    setOpen(true);
  }, []);
  useEffect(() => {
    if (!folded) setOpen(false);
  }, [folded]);
  usePressOutside(folded && open, view, KEPT_OPEN, close);
  const toggle = () => {
    setOpen(!open);
  };
  return { folded, open, tab, setTab, openTab, toggle };
}
type SideFold = ReturnType<typeof useSideFold>;

function RunAnnouncer({ services }: { services: ShowServices }) {
  const announcement = useStore(services.run, (state) => state.announcement);
  const project = useStore(services.store, (state) => state.project);
  return (
    <p className="visually-hidden" role="status" aria-live="polite">
      {announcement && saidLabel(project, announcement.words)}
    </p>
  );
}

function ViewSwitch({
  services,
  mode,
  onMode,
}: {
  services: ShowServices;
  mode: Mode;
  onMode: (mode: Mode) => void;
}) {
  const editing = useStore(services.run, (state) => state.editing);
  return (
    <LockSwitch
      label={text('run.view')}
      locked={editing === 'locked'}
      lockName={text(`run.editing.${editing}`)}
      ask={text('run.editing.ask')}
      value={mode}
      choices={MODES}
      name={(choice) => text(`run.view.${choice}`)}
      onLock={() => {
        services.run.setEditing('locked');
      }}
      onUnlock={(choice) => {
        onMode(choice);
        services.run.setEditing('enabled');
      }}
      onChange={onMode}
    />
  );
}

function UnderStage({
  services,
  shown,
  under,
  onMode,
  arrange,
  presets,
  editing,
  fold,
}: {
  services: ShowServices;
  shown: boolean;
  under: { mode: Mode; locked: boolean };
  onMode: (mode: Mode) => void;
  arrange: ReturnType<typeof createArrangeSession>;
  presets: ReturnType<typeof usePresetSession>;
  editing: { live: ReturnType<typeof useArrangeLive>; editable: boolean };
  fold: React.ReactNode;
}) {
  const [renaming, setRenaming] = useState<string>();
  const onAir = useStore(services.run, (state) => state.onAir);
  const viewSwitch = (
    <>
      <ViewSwitch services={services} mode={under.mode} onMode={onMode} />
      {fold}
    </>
  );
  if (under.locked) {
    return (
      <>
        <div className="run-tabs-line">{viewSwitch}</div>
        <RunningView services={services} shown={shown} />
      </>
    );
  }
  if (under.mode === 'preset') {
    return (
      <>
        <div className="run-tabs-line">
          <PresetTabs services={services} session={presets} />
          {viewSwitch}
        </div>
        <PresetView services={services} session={presets} />
      </>
    );
  }
  return (
    <>
      <div className="run-tabs-line">
        <ArrangeTabs
          store={services.store}
          session={arrange}
          renaming={renaming}
          onRename={setRenaming}
          locked={onAir}
        />
        {viewSwitch}
      </div>
      <RunTimeline
        services={services}
        arrange={arrange}
        live={editing.live}
        editable={editing.editable}
        onRename={setRenaming}
      />
    </>
  );
}

function padOpensTab(services: ShowServices): boolean {
  const { onAir, editing } = services.run.getState();
  return !onAir && editing !== 'locked';
}

export function RunView({
  services,
  shown = true,
  columns: givenColumns,
  perfStrip,
}: {
  services: ShowServices;
  shown?: boolean;
  columns?: ColumnsStore | undefined;
  perfStrip?: React.ReactNode;
}) {
  const view = useRef<HTMLElement>(null);
  const [ownColumns] = useState(createColumnsStore);
  const columns = givenColumns ?? ownColumns;
  const { shown: sides, border } = useColumns(RUN_COLUMNS, columns, view);
  const side = useSideFold(sides.folded, view);
  const [arrange] = useState(createArrangeSession);
  const [mode, setMode] = useState<Mode>('arrangement');
  const presets = usePresetSession();
  const presetScenes = usePresetScenes(services, presets);
  const health = useHealthLine(services);
  const incidents = useIncidents(services);
  const locked = useStore(services.run, (state) => state.editing === 'locked');
  useOpensHealth(services, side.openTab);
  const live = useArrangeLive(
    services,
    shown && mode === 'arrangement' && !locked,
  );
  const editable = useEditable(services, arrange, live.on);
  const onPad = (pad: PadTab) => {
    if (!padOpensTab(services)) return;
    setMode(pad.kind);
    const { arrangements, showPresets } = services.store.getState().project;
    if (pad.kind === 'arrangement') openTab(arrange, arrangements, pad.id);
    else {
      presets.follow(
        pad.id,
        showPresets.find((preset) => preset.id === pad.id),
      );
    }
  };
  const tabs = sideTabs({ services, shown, health, incidents, onPad });
  const fold = <FoldButton fold={side} tabs={tabs} />;
  return (
    <main ref={view} className={viewClass(side)} aria-label={text('run.panel')}>
      <div className="run-main">
        <RunStage
          services={services}
          arrange={arrange}
          editable={editable}
          locked={locked}
          columns={columns}
          shown={shown}
          held={mode === 'preset' ? { scenes: presetScenes } : undefined}
        />
        <UnderStage
          services={services}
          shown={shown}
          under={{ mode, locked }}
          onMode={setMode}
          arrange={arrange}
          presets={presets}
          editing={{ live, editable }}
          fold={fold}
        />
      </div>
      <RunSide
        tabs={tabs}
        open={side.tab}
        onOpen={side.setTab}
        after={fold}
        before={perfStrip && <div className="perf-well">{perfStrip}</div>}
      />
      {!sides.folded && border('runSide')}
      <RunAnnouncer services={services} />
    </main>
  );
}
