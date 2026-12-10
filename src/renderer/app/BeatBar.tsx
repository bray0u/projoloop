import { Button } from '../ui/Button';
import { pressed, typingIn } from '../ui/binds';
import { chordKeys } from '../../domain/app-keys';
import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { signedMs } from '../../domain/definitions/audio';
import { countedText, text } from '../../domain/strings';
import type { ProjectStore } from '../../domain/project-store';
import {
  anyCapturing,
  type AudioRuntime,
  type InputStates,
} from '../audio/audio-runtime';
import { shownBar } from '../../domain/launch';
import { BEATS_PER_BAR } from '../audio/beat-clock';
import type { ClockStatus } from '../audio/clock-runtime';
import type { GlobalClock } from '../audio/global-clock';
import { beatSlot, pairedState, type BeatSlot } from './beat-slot';
import { ConfidenceMeter } from './ConfidenceMeter';

const TAP_CAP = chordKeys('app.tap')[0]?.toUpperCase();

export function barAndBeat(position: number): { bar: number; beat: number } {
  const whole = Math.floor(position);
  const beat = ((whole % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR;
  return { bar: (whole - beat) / BEATS_PER_BAR + 1, beat };
}

export function useBeatPosition(clock: GlobalClock): number {
  const [position, setPosition] = useState(0);
  useEffect(() => {
    let frame = requestAnimationFrame(function draw(time) {
      setPosition(Math.floor(clock.position(time)));
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [clock]);
  return position;
}

function useAudioState(
  audio: AudioRuntime | undefined,
  store: ProjectStore | undefined,
): { capturing: boolean; paired: boolean | undefined } {
  const [states, setStates] = useState<InputStates>({});
  const [ids, setIds] = useState<readonly string[]>();
  useEffect(() => {
    if (!audio) return undefined;
    setStates(audio.states.getState());
    return audio.states.subscribe(setStates);
  }, [audio]);
  useEffect(() => {
    if (!store) return undefined;
    const read = () => {
      const next = store.getState().project.audioInputs.map(({ id }) => id);
      setIds((was) => (was?.join() === next.join() ? was : next));
    };
    read();
    return store.subscribe(read);
  }, [store]);
  return {
    capturing: anyCapturing(states),
    paired: ids && pairedState(ids, states),
  };
}

function useTapKey(clock: GlobalClock) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!pressed(event, 'app.tap') || event.repeat) return;
      if (typingIn(event.target)) return;
      clock.tap(performance.now());
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [clock]);
}

export function shownBpm(bpm: number): string {
  return (Math.round(bpm * 10) / 10).toString();
}

function BeatControl({
  clock,
  open,
  onToggle,
}: {
  clock: GlobalClock;
  open: boolean;
  onToggle: (() => void) | undefined;
}) {
  const status = useStore(clock.status);
  const { bar, beat } = barAndBeat(useBeatPosition(clock));
  const bpm = text('beat.bpm', { bpm: shownBpm(status.bpm) });
  const health = text(`beat.health.${status.health}`);
  const title =
    status.compensation === 0
      ? health
      : `${health} · ${text('beat.compensation.shown', {
          ms: signedMs(status.compensation),
        })}`;
  return (
    <Button
      recess="none"
      className="beat-control"
      aria-label={text('beat.control', { bpm, health })}
      data-tip={title}
      aria-expanded={open}
      aria-disabled={!onToggle}
      onClick={onToggle}
    >
      <span className="beat-tempo">{bpm}</span>
      <span className="beat-dots" aria-hidden="true" data-beat={beat}>
        {Array.from({ length: BEATS_PER_BAR }, (_, index) => (
          <span key={index} className={index === beat ? 'on' : undefined} />
        ))}
      </span>
      <span className="beat-position" aria-hidden="true">
        {`${String(shownBar(bar))}.${String(beat + 1)}`}
      </span>
    </Button>
  );
}

export function slotLabel(
  health: ClockStatus['health'],
  apps: number | null,
): string {
  return health === 'link'
    ? text('beat.health.short.link', {
        apps: countedText('beat.link.apps', apps ?? 0),
      })
    : text(`beat.health.short.${health}`);
}

function SlotFace({
  slot,
  clock,
  audio,
  onSettings,
}: {
  slot: BeatSlot;
  clock: GlobalClock;
  audio: AudioRuntime;
  onSettings: (() => void) | undefined;
}) {
  const confidence = useStore(clock.status, (status) => status.confidence);
  const apps = useStore(clock.status, (status) => status.apps);
  if (slot.kind === 'wait') return <span className="beat-slot" />;
  if (slot.kind !== 'label') {
    const setup = slot.kind === 'setup';
    return (
      <Button
        recess="none"
        className="beat-slot beat-start"
        onClick={() => {
          if (setup) onSettings?.();
          else void audio.startAll();
        }}
      >
        {text(setup ? 'beat.setup' : 'audio.start')}
      </Button>
    );
  }
  const percent =
    confidence === null ? '' : `${String(Math.round(confidence * 100))}%`;
  return (
    <Button
      recess="none"
      tone="quiet"
      className={`beat-slot beat-state ${slot.tone}`}
      aria-disabled={!onSettings}
      onClick={onSettings}
    >
      {slotLabel(slot.health, apps)}
      {slot.health !== 'manual' && (
        <span className="beat-state-confidence">
          <ConfidenceMeter confidence={confidence} />
          <span className="beat-percent">{percent}</span>
        </span>
      )}
    </Button>
  );
}

export const TAP_LIGHT = 100;

function useTapLight(clock: GlobalClock): boolean {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    let last = clock.status.getState().taps;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = clock.status.subscribe(({ taps }) => {
      if (taps === last) return;
      last = taps;
      setLit(true);
      clearTimeout(timer);
      timer = setTimeout(() => {
        setLit(false);
      }, TAP_LIGHT);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [clock]);
  return lit;
}

export function TapFace({
  clock,
  className,
  children,
}: {
  clock: GlobalClock;
  className: string;
  children: ReactNode;
}) {
  const lit = useTapLight(clock);
  return (
    <Button
      recess="none"
      className={lit ? `${className} lit` : className}
      data-tip={text('beat.tap.hint')}
      onPointerDown={() => {
        clock.tap(performance.now());
      }}
      onKeyDown={(event) => {
        if (pressed(event, 'standard.press')) {
          event.preventDefault();
          if (!event.repeat) clock.tap(performance.now());
        }
      }}
    >
      {children}
      <span className="keycap" aria-hidden="true">
        {TAP_CAP}
      </span>
    </Button>
  );
}

function TapButton({ clock }: { clock: GlobalClock }) {
  useTapKey(clock);
  return (
    <TapFace clock={clock} className="beat-tap">
      {text('beat.tap')}
    </TapFace>
  );
}

export function BeatBar({
  clock,
  audio,
  store,
  settingsOpen = false,
  onSettings,
}: {
  clock: GlobalClock;
  audio?: AudioRuntime | undefined;
  store?: ProjectStore | undefined;
  settingsOpen?: boolean;
  onSettings?: (() => void) | undefined;
}) {
  const { capturing, paired } = useAudioState(audio, store);
  const source = useStore(clock.status, (status) => status.source);
  const health = useStore(clock.status, (status) => status.health);
  const slot = beatSlot({ source, paired, listening: capturing, health });
  return (
    <div
      className={
        health === 'link'
          ? 'tray joined beat-bar tap-held'
          : 'tray joined beat-bar'
      }
      role="group"
      aria-label={text('beat.clock')}
    >
      <BeatControl clock={clock} open={settingsOpen} onToggle={onSettings} />
      {audio && (
        <SlotFace
          slot={slot}
          clock={clock}
          audio={audio}
          onSettings={onSettings}
        />
      )}
      {health === 'link' ? (
        <span className="beat-tap-held" aria-hidden="true" inert>
          <TapButton clock={clock} />
        </span>
      ) : (
        <TapButton clock={clock} />
      )}
    </div>
  );
}
