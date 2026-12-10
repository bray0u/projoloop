import { useEffect, useMemo, useRef, useState } from 'react';
import type { AudioInputId } from '../../domain/definitions/audio';
import { text } from '../../domain/strings';
import type { AudioRuntime, InputFrame, InputState } from './audio-runtime';

export const READINGS = ['level', 'low', 'mid', 'high'] as const;
export type Reading = (typeof READINGS)[number];

export type Readings = Record<Reading, number>;

export const METER_FALL = 1.5;

export const SILENT: Readings = { level: 0, low: 0, mid: 0, high: 0 };

export function meterReading(
  shown: Readings,
  frame: InputFrame,
  elapsed: number,
): Readings {
  const fall = (METER_FALL * Math.max(0, elapsed)) / 1000;
  const next = { ...shown };
  for (const reading of READINGS) {
    next[reading] = Math.max(frame[reading], shown[reading] - fall);
  }
  return next;
}

interface Meter {
  values: Readings;
  time: number;
}

const START: Meter = { values: SILENT, time: 0 };

const heard = (meter: Meter, frame: InputFrame): Meter => ({
  values: meterReading(meter.values, frame, frame.time - meter.time),
  time: frame.time,
});

export type HeldReadings = Readonly<Record<string, Readings>>;

export function useHeldReadings(
  audio: AudioRuntime | undefined,
  paused: boolean,
): HeldReadings | undefined {
  const meters = useRef(new Map<string, Meter>());
  useEffect(
    () =>
      audio?.onFrame((id, frame) => {
        meters.current.set(id, heard(meters.current.get(id) ?? START, frame));
      }),
    [audio],
  );
  return useMemo(
    () =>
      paused
        ? Object.fromEntries(
            [...meters.current].map(([id, { values }]) => [id, values]),
          )
        : undefined,
    [paused],
  );
}

export function useReadings(
  audio: AudioRuntime | undefined,
  id: AudioInputId,
  on = true,
): Readings {
  const [shown, setShown] = useState<Readings>(SILENT);
  const latest = useRef(START);
  useEffect(() => {
    if (!audio || !on) return undefined;
    let request: number | undefined;
    const stop = audio.onFrame((from, frame) => {
      if (from !== id) return;
      latest.current = heard(latest.current, frame);
      request ??= requestAnimationFrame(() => {
        request = undefined;
        setShown(latest.current.values);
      });
    });
    return () => {
      stop();
      if (request !== undefined) cancelAnimationFrame(request);
    };
  }, [audio, id, on]);
  return shown;
}

export function stateText(state: InputState | undefined): string {
  if (!state) return text('audio.state.unpaired');
  switch (state.state) {
    case 'capturing':
      return text('audio.state.capturing', { label: state.label });
    case 'failed':
      return text(`audio.problem.${state.problem}`);
    default:
      return text(`audio.state.${state.state}`);
  }
}
