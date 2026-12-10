import { DELAY_MS_RANGE, type Reaction } from '../../domain/definitions/audio';
import { specOf, type ParameterSpec } from '../../domain/parameters';
import {
  reactiveSettings,
  sceneHolder,
  type Project,
} from '../../domain/project';
import type { ReadOnlyProjectStore } from '../../domain/project-store';
import { createTrialMemo } from '../../domain/trial';
import type { SessionStore } from '../app/session-store';
import type { RenderClient } from '../render-client';
import type { AudioRuntime, InputFrame } from './audio-runtime';
import type { GlobalClock } from './global-clock';
import {
  createOnsetPicker,
  offsetOf,
  rampValue,
  restingEnvelope,
  stepEnvelope,
  sumOffsets,
  type Envelope,
} from './reactions';
import { settingKey } from '../../domain/setting-key';

const HISTORY_MS = DELAY_MS_RANGE.max + 1000;
export const STALE = 150;

export interface InputHistory {
  frames: InputFrame[];
  onsets: number[];
  pick: (flux: number, time: number) => boolean;
}

export interface ReactionState {
  envelope: Envelope;
  heard: number;
  rising: boolean;
  beat?: number;
}

type TrialSession = Pick<SessionStore, 'getState' | 'subscribe'>;

function triedProject(store: ReadOnlyProjectStore, session?: TrialSession) {
  const tried = createTrialMemo();
  return () => tried(store.getState().project, session?.getState().trial?.edit);
}

function onChanges(
  store: ReadOnlyProjectStore,
  session: TrialSession | undefined,
  wake: () => void,
): () => void {
  const stopProject = store.subscribe(wake);
  const stopTrial = session?.subscribe(wake);
  return () => {
    stopProject();
    stopTrial?.();
  };
}

function reactionsOf(
  project: Project,
): { reaction: Reaction; spec: ParameterSpec }[] {
  return project.scenes.flatMap((scene) =>
    [...scene.layers, sceneHolder(scene)].flatMap((holder) => {
      const settings = reactiveSettings(holder);
      return holder.reactions.flatMap((reaction) => {
        const spec = specOf(
          settings.get(reaction.target.owner),
          reaction.target.key,
        );
        return spec ? [{ reaction, spec }] : [];
      });
    }),
  );
}

function stepContinuous(
  state: ReactionState,
  reaction: Reaction,
  history: InputHistory | undefined,
  time: number,
): Envelope {
  const signal = reaction.signal as 'level' | 'low' | 'mid' | 'high';
  let { envelope } = state;
  const frames = history?.frames ?? [];
  for (const frame of frames) {
    if (frame.time > state.heard && frame.time <= time) {
      envelope = stepEnvelope(envelope, frame[signal], frame.time, reaction);
    }
  }
  const last = frames.findLast((frame) => frame.time <= time);
  const live = last !== undefined && time - last.time < STALE;
  return stepEnvelope(envelope, live ? last[signal] : 0, time, reaction);
}

function stepPulse(
  state: ReactionState,
  reaction: Reaction,
  happened: boolean,
  time: number,
): Pick<ReactionState, 'envelope' | 'rising'> {
  const rising = state.rising || happened;
  const envelope = stepEnvelope(state.envelope, rising ? 1 : 0, time, reaction);
  return { envelope, rising: rising && envelope.value < 1 };
}

function newHistory(): InputHistory {
  return { frames: [], onsets: [], pick: createOnsetPicker() };
}

export function remember(history: InputHistory, frame: InputFrame): void {
  history.frames.push(frame);
  if (history.pick(frame.flux, frame.time)) history.onsets.push(frame.time);
  const oldest = frame.time - HISTORY_MS;
  history.frames = history.frames.filter((entry) => entry.time >= oldest);
  history.onsets = history.onsets.filter((onset) => onset >= oldest);
}

function stepBeat(
  state: ReactionState,
  reaction: Reaction,
  clock: Pick<GlobalClock, 'position'>,
  time: number,
): ReactionState {
  const beat = clock.position(time);
  const crossed = Math.floor(beat) > Math.floor(state.beat ?? beat);
  return { ...stepPulse(state, reaction, crossed, time), heard: time, beat };
}

function stepRamp(
  reaction: Reaction,
  clock: Pick<GlobalClock, 'position'>,
  time: number,
): ReactionState {
  const value = rampValue(clock.position(time), reaction.bars);
  return { envelope: { value, peak: time, time }, heard: time, rising: false };
}

export function stepReaction(
  previous: ReactionState | undefined,
  reaction: Reaction,
  history: InputHistory | undefined,
  clock: Pick<GlobalClock, 'position'>,
  time: number,
): ReactionState {
  const state = previous ?? {
    envelope: restingEnvelope(time),
    heard: time,
    rising: false,
  };
  switch (reaction.signal) {
    case 'beat':
      return stepBeat(state, reaction, clock, time);
    case 'bar-ramp':
      return stepRamp(reaction, clock, time);
    case 'onset': {
      const heard = (history?.onsets ?? []).some(
        (onset) => onset > state.heard && onset <= time,
      );
      return { ...stepPulse(state, reaction, heard, time), heard: time };
    }
    default:
      return {
        envelope: stepContinuous(state, reaction, history, time),
        heard: time,
        rising: false,
      };
  }
}

export function createReactionRuntime(options: {
  store: ReadOnlyProjectStore;
  audio: Pick<AudioRuntime, 'onFrame'>;
  clock: Pick<GlobalClock, 'position'>;
  client: Pick<RenderClient, 'offsets'>;
  session?: TrialSession;
  now?: () => number;
  schedule?: (tick: () => void) => () => void;
}) {
  const {
    store,
    audio,
    clock,
    client,
    session,
    now = () => performance.now(),
    schedule = (tick) => {
      const frame = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(frame);
      };
    },
  } = options;
  const inputs = new Map<string, InputHistory>();
  const states = new Map<string, ReactionState>();
  let sent = '{}';
  let cancel: (() => void) | undefined;
  const project = triedProject(store, session);

  const stopFrames = audio.onFrame((id, frame) => {
    const history = inputs.get(id) ?? newHistory();
    inputs.set(id, history);
    remember(history, frame);
  });

  function tick(time: number): boolean {
    const running = reactionsOf(project());
    const contributions = running.map(({ reaction, spec }) => {
      const { delay } = reaction;
      const state = stepReaction(
        states.get(reaction.id),
        reaction,
        reaction.input ? inputs.get(reaction.input) : undefined,
        { position: (at) => clock.position(at + delay, delay) },
        time - delay,
      );
      states.set(reaction.id, state);
      const { owner, key } = reaction.target;
      return {
        setting: settingKey(owner, key),
        offset: offsetOf(reaction, spec, state.envelope.value),
      };
    });
    const live = new Set<string>(running.map(({ reaction }) => reaction.id));
    for (const id of states.keys()) if (!live.has(id)) states.delete(id);
    const offsets = sumOffsets(
      contributions.filter((contribution) => contribution.offset !== 0),
    );
    const text = JSON.stringify(offsets);
    if (text !== sent) {
      sent = text;
      client.offsets(offsets);
    }
    return running.length > 0;
  }

  function run() {
    cancel = schedule(() => {
      cancel = undefined;
      if (tick(now())) run();
    });
  }

  const unsubscribe = onChanges(store, session, () => {
    if (!cancel) run();
  });
  run();

  return {
    tick: () => tick(now()),
    dispose() {
      unsubscribe();
      stopFrames();
      cancel?.();
      cancel = undefined;
    },
  };
}
