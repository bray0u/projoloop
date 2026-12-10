import type { ColumnsStore } from './columns-store';
import type { ThemeStore } from './theme-store';
import { useEffect, useMemo, useState } from 'react';
import { FIRST_SECTION, type Section } from '../settings/sections';
import type { StartStore } from './start-store';
import type { TooltipsStore } from './tooltips-store';
import type { RenderQualityStore } from './render-quality-store';
import type { FrameRateStore } from './frame-rate-store';
import type { VideoDecodingStore } from './video-decoding-store';
import type { RowOrderStore } from './row-order-store';
import type { PerfServices } from '../perf/perf-services';
import type { OscStore } from './osc-store';
import type { RemoteStore } from './remote-store';
import type { KeyGroup } from '../../domain/app-keys';
import { placeOfFocus } from '../help/KeysSheet';
import { pressed } from '../ui/binds';

export type Modal = 'settings' | 'keys';

export interface MenuOpeners {
  onOpenSettings: (listener: () => void) => () => void;
  onOpenKeys: (listener: () => void) => () => void;
}

export interface Shell {
  modal: Modal | undefined;
  section: Section;
  setModal: (modal: Modal | undefined) => void;
  setSection: (section: Section) => void;
  openSettings: (section?: Section) => void;
  keysFirst: KeyGroup | undefined;
  openKeys: () => void;
  theme: ThemeStore;
  start: StartStore;
  columns: ColumnsStore;
  tooltips: TooltipsStore;
  quality: RenderQualityStore;
  frameRate: FrameRateStore;
  videoDecoding: VideoDecodingStore;
  rowOrder: RowOrderStore;
  perf: PerfServices;
  remote: RemoteStore;
  osc: OscStore;
}

export function useShell(
  {
    theme,
    start,
    columns,
    tooltips,
    quality,
    frameRate,
    videoDecoding,
    rowOrder,
    perf,
    remote,
    osc,
  }: Pick<
    Shell,
    | 'theme'
    | 'start'
    | 'columns'
    | 'tooltips'
    | 'quality'
    | 'frameRate'
    | 'videoDecoding'
    | 'rowOrder'
    | 'perf'
    | 'remote'
    | 'osc'
  >,
  blocked: boolean,
  { onOpenSettings, onOpenKeys }: MenuOpeners,
): Shell {
  const [modal, setModal] = useState<Modal>();
  const [section, setSection] = useState<Section>(FIRST_SECTION);
  const [keysFirst, setKeysFirst] = useState<KeyGroup>();
  const shell = useMemo<Shell>(
    () => ({
      modal: blocked ? undefined : modal,
      section,
      setModal,
      setSection,
      openSettings(wanted = FIRST_SECTION) {
        if (blocked) return;
        setSection(wanted);
        setModal('settings');
      },
      keysFirst,
      openKeys() {
        if (blocked) return;
        setKeysFirst(placeOfFocus(document.activeElement));
        setModal('keys');
      },
      theme,
      start,
      columns,
      tooltips,
      quality,
      frameRate,
      videoDecoding,
      rowOrder,
      perf,
      remote,
      osc,
    }),
    [
      modal,
      section,
      keysFirst,
      theme,
      start,
      columns,
      tooltips,
      quality,
      frameRate,
      videoDecoding,
      rowOrder,
      perf,
      remote,
      osc,
      blocked,
    ],
  );
  const { openSettings, openKeys } = shell;
  useEffect(
    () =>
      onOpenSettings(() => {
        openSettings();
      }),
    [onOpenSettings, openSettings],
  );
  useEffect(() => onOpenKeys(openKeys), [onOpenKeys, openKeys]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!pressed(event, 'help.keys')) return;
      event.preventDefault();
      openKeys();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [openKeys]);
  return shell;
}
