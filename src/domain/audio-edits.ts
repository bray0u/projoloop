import type { Draft } from 'immer';
import {
  followsClock,
  type AudioInput,
  type AudioInputId,
  type BeatSource,
  type Reaction,
  type ReactionId,
  type ReactionTarget,
  type Signal,
} from './definitions/audio';
import {
  effectHolders,
  onEntry,
  onHolder,
  removeEntries,
  uniqueName,
  type Edit,
} from './edits';
import { usesOfInput } from './delete-losses';
import type { EffectHolderId } from './project';

export function addAudioInput(id: AudioInputId): Edit {
  return {
    label: 'audio.add',
    change(project) {
      const names = project.audioInputs.map((input) => input.name);
      project.audioInputs.push({
        id,
        name: uniqueName(
          `Audio ${String(project.audioInputs.length + 1)}`,
          names,
        ),
        gain: 0,
      });
    },
  };
}

export function setAudioInputSetting<Key extends 'name' | 'gain'>(
  id: AudioInputId,
  key: Key,
  value: AudioInput[Key],
): Edit {
  return onEntry(`audio.${key}`, 'audioInputs', id, (input) => {
    input[key] = value;
  });
}

export function deleteAudioInput(id: AudioInputId): Edit {
  const remove = removeEntries('audio.delete', 'audioInputs', [id]);
  return {
    label: remove.label,
    change(project) {
      if (usesOfInput(project, id).beatClock) return;
      for (const holder of effectHolders(project)) {
        if (holder.reactions.some((reaction) => reaction.input === id)) {
          holder.reactions = holder.reactions.filter(
            (reaction) => reaction.input !== id,
          );
        }
      }
      remove.change(project);
    },
  };
}

export { usesOfInput };

export function setBeatSource(
  source: BeatSource,
  input: AudioInputId | null,
): Edit {
  return {
    label: 'beat.source',
    change(project) {
      project.beatClock.source = source;
      project.beatClock.input = source === 'audio' ? input : null;
    },
  };
}

export function setManualBpm(bpm: number, tapped = false): Edit {
  return {
    label: tapped ? 'beat.tap' : 'beat.bpm',
    change(project) {
      project.beatClock.bpm = bpm;
    },
  };
}

export function setCompensation(ms: number): Edit {
  return {
    label: 'beat.compensation',
    change(project) {
      project.beatClock.compensation = ms;
    },
  };
}

export function newReaction(
  id: ReactionId,
  target: ReactionTarget,
  input: AudioInputId | null,
): Reaction {
  return {
    id,
    target,
    signal: input === null ? 'beat' : 'low',
    input,
    depth: 0.5,
    direction: 'up',
    attack: 10,
    hold: 0,
    release: 200,
    delay: 0,
    bars: 1,
  };
}

export function newBarRamp(id: ReactionId, target: ReactionTarget): Reaction {
  return {
    ...newReaction(id, target, null),
    signal: 'bar-ramp',
    depth: 1,
  };
}

export function newReactionTo(
  id: ReactionId,
  target: ReactionTarget,
  signal: Signal,
  input: AudioInputId | null,
): Reaction {
  return signal === 'bar-ramp'
    ? newBarRamp(id, target)
    : { ...newReaction(id, target, input), signal };
}

export function addReaction(
  holderId: EffectHolderId,
  reaction: Reaction,
): Edit {
  return onHolder('reaction.add', holderId, (holder) => {
    holder.reactions.push(reaction);
  });
}

function onReaction(
  label: Edit['label'],
  id: ReactionId,
  change: (reaction: Draft<Reaction>) => void,
): Edit {
  return {
    label,
    change(project) {
      const reaction = effectHolders(project)
        .flatMap((holder) => holder.reactions)
        .find((entry) => entry.id === id);
      if (reaction) change(reaction);
    },
  };
}

export function removeReaction(id: ReactionId): Edit {
  return {
    label: 'reaction.remove',
    change(project) {
      for (const holder of effectHolders(project)) {
        holder.reactions = holder.reactions.filter((entry) => entry.id !== id);
      }
    },
  };
}

export function setReactionSignal(
  id: ReactionId,
  signal: Signal,
  input: AudioInputId | null,
): Edit {
  return onReaction('reaction.signal', id, (reaction) => {
    reaction.signal = signal;
    reaction.input = followsClock(signal) ? null : (reaction.input ?? input);
  });
}

export type ReactionSetting =
  | 'input'
  | 'direction'
  | 'depth'
  | 'attack'
  | 'hold'
  | 'release'
  | 'delay'
  | 'bars';

export function setReactionSetting<Key extends ReactionSetting>(
  id: ReactionId,
  key: Key,
  value: Reaction[Key],
): Edit {
  return onReaction(`reaction.${key}`, id, (reaction) => {
    reaction[key] = value;
  });
}
