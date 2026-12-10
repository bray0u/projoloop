import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { text } from '../../domain/strings';
import type { Live } from '../../runtime/apply-offsets';
import { useRowSetting, type RowSetting } from './setting-reset';

export type LiveSource = 'timeline' | 'controller' | 'audio';

export interface LiveReading {
  value: unknown;
  sources: readonly LiveSource[];
}

export type ReadingOf = (owner: string, key: string) => LiveReading | undefined;

export interface LiveScene {
  watch: (
    owner: string,
    key: string,
    listener: (reading: LiveReading | undefined) => void,
  ) => () => void;
  held: ReadingOf | undefined;
  heldLive?: Live | undefined;
}

const LiveContext = createContext<LiveScene | undefined>(undefined);

export const LiveSceneProvider = LiveContext.Provider;

export const useHeldLive = (): Live | undefined =>
  useContext(LiveContext)?.heldLive;

export function sameReading(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 1e-6;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => sameReading(v, b[i]))
    );
  }
  return a === b;
}

export function differing(
  reading: LiveReading | undefined,
  saved: unknown,
): LiveReading | undefined {
  return reading && !sameReading(reading.value, saved) ? reading : undefined;
}

const held = (reading: LiveReading | undefined): reading is LiveReading =>
  reading?.sources.includes('controller') === true;

export function shownReading(
  reading: LiveReading | undefined,
  saved: unknown,
): LiveReading | undefined {
  return held(reading) ? reading : differing(reading, saved);
}

function sameLine(a: LiveReading | undefined, b: LiveReading | undefined) {
  if (!a || !b) return a === b;
  return sameReading(a.value, b.value) && a.sources.join() === b.sources.join();
}

export interface LiveRow {
  shown: LiveReading | undefined;
  driving: readonly LiveSource[];
}

const NOTHING: readonly LiveSource[] = [];

function useSteadySources(sources: readonly LiveSource[]) {
  const last = useRef(sources);
  if (last.current.join() !== sources.join()) last.current = sources;
  return last.current;
}

export function useLiveRow(
  saved: unknown,
  onFrame?: (reading: LiveReading | undefined) => void,
): LiveRow {
  const row = useRowSetting();
  const scene = useContext(LiveContext);
  const playing = usePlayingRow(scene, row, onFrame);
  const live = rowNow(scene, row, saved, playing);
  return { shown: live.shown, driving: useSteadySources(live.driving) };
}

const NO_ROW: LiveRow = { shown: undefined, driving: NOTHING };

function rowNow(
  scene: LiveScene | undefined,
  row: RowSetting | undefined,
  saved: unknown,
  playing: LiveRow,
): LiveRow {
  if (!row || !scene) return NO_ROW;
  if (!scene.held) return playing;
  const reading = scene.held(row.owner, row.key);
  return {
    shown: shownReading(reading, saved),
    driving: reading?.sources ?? NOTHING,
  };
}

function usePlayingRow(
  scene: LiveScene | undefined,
  row: RowSetting | undefined,
  onFrame: ((reading: LiveReading | undefined) => void) | undefined,
): LiveRow {
  const watch = scene && !scene.held ? scene.watch : undefined;
  const [controlled, setControlled] = useState<LiveReading>();
  const [moving, setMoving] = useState(NOTHING);
  useFrames(watch, row, (reading) => {
    onFrame?.(reading);
    const next = held(reading) ? reading : undefined;
    setControlled((now) => (sameLine(now, next) ? now : next));
    const sources = reading?.sources ?? NOTHING;
    setMoving((now) => (now.join() === sources.join() ? now : sources));
  });
  return { shown: controlled, driving: moving };
}

const DrivingContext = createContext<readonly LiveSource[]>(NOTHING);

export const DrivingRow = DrivingContext.Provider;

export function useRowIconClass(source: LiveSource, set: boolean): string {
  const driving = useContext(DrivingContext).includes(source);
  if (!set) return 'row-icon';
  return driving ? 'row-icon on driving' : 'row-icon on';
}

function useFrames(
  watch: LiveScene['watch'] | undefined,
  row: RowSetting | undefined,
  onFrame: (reading: LiveReading | undefined) => void,
) {
  const frame = useRef(onFrame);
  frame.current = onFrame;
  const owner = row?.owner;
  const key = row?.key;
  useEffect(() => {
    if (!watch || owner === undefined || key === undefined) return undefined;
    const stop = watch(owner, key, (reading) => {
      frame.current(reading);
    });
    return () => {
      stop();
      frame.current(undefined);
    };
  }, [watch, owner, key]);
}

export function useLiveRowShown(): boolean {
  const row = useRowSetting();
  const scene = useContext(LiveContext);
  return row !== undefined && scene !== undefined;
}

export function LiveLine({
  reading,
  children,
}: {
  reading: LiveReading;
  children: ReactNode;
}) {
  const names = reading.sources
    .map((source) => text(`live.source.${source}`))
    .join(', ');
  return (
    <span className="live-reading" data-tip={names}>
      <span className="visually-hidden">
        {text('live.now', { sources: names })}
      </span>
      <span className="live-value">{children}</span>
    </span>
  );
}
