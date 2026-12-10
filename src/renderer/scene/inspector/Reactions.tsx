import { Button } from '../../ui/Button';
import { createContext, useContext, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  addReaction,
  newReaction,
  newReactionTo,
  removeReaction,
  setReactionSetting,
  setReactionSignal,
} from '../../../domain/audio-edits';
import {
  CLOCK_SIGNALS,
  DELAY_MS_RANGE,
  DIRECTIONS,
  ENVELOPE_MS_RANGE,
  followsClock,
  RAMP_BARS,
  SIGNALS,
  type RampBars,
  type Reaction,
  type ReactionId,
  type Signal,
} from '../../../domain/definitions/audio';
import type { ParameterKey } from '../../../domain/parameters';
import type { EffectHolderId, Project } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { UNIT_RANGE } from '../../../domain/values';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import { ListField, SelectField } from '../../ui/SelectField';
import { NumberField, type NumberFieldProps } from '../../ui/ValueField';
import { BindButton, BindPanel } from '../../bindings/Bindings';
import { ReactIcon } from '../../ui/icons';
import { RowIcon } from '../../ui/RowIcon';
import { useReadingDrop } from '../../audio/reading-drag';
import {
  NumberRow,
  useRowPanel,
  type NumberRowProps,
  type RowCurve,
} from '../../ui/SettingRow';
import { TimelineButton } from '../../timeline/TimelineLink';
import { AddButton } from '../../ui/AddButton';

export interface ReactionScopeValue {
  store: ProjectStore;
  holderId: EffectHolderId;
  owner: string;
  newId: () => string;
}

const ReactionScope = createContext<ReactionScopeValue | undefined>(undefined);

export function ReactionScopeProvider({
  value,
  children,
}: {
  value: ReactionScopeValue;
  children: ReactNode;
}) {
  return (
    <ReactionScope.Provider value={value}>{children}</ReactionScope.Provider>
  );
}

const ENVELOPE = [
  ['attack', 'reaction.attack'],
  ['hold', 'reaction.hold'],
  ['release', 'reaction.release'],
] as const;

const BARS = RAMP_BARS.map(String) as readonly `${RampBars}`[];

function ReactionEditor({
  reaction,
  label,
  store,
}: {
  reaction: Reaction;
  label: string;
  store: ProjectStore;
}) {
  const inputs = useStore(store, (state) => state.project.audioInputs);
  const first = inputs[0]?.id ?? null;
  const signals = first === null ? CLOCK_SIGNALS : SIGNALS;
  const ramp = reaction.signal === 'bar-ramp';
  return (
    <fieldset className="reaction">
      <legend>{text('reaction.title', { setting: label })}</legend>
      <SelectField<Signal>
        label={text('reaction.signal')}
        value={reaction.signal}
        choices={signals}
        name={(signal) => text(`signal.${signal}`)}
        onChange={(signal) => {
          store.commit(setReactionSignal(reaction.id, signal, first));
        }}
      />
      {!followsClock(reaction.signal) && (
        <ListField
          label={text('reaction.input')}
          value={reaction.input ?? ''}
          choices={inputs.map((input) => ({
            value: input.id,
            name: input.name,
          }))}
          onChange={(picked) => {
            const chosen = inputs.find((input) => input.id === picked);
            if (chosen)
              store.commit(setReactionSetting(reaction.id, 'input', chosen.id));
          }}
        />
      )}
      <NumberRow
        label={text('reaction.depth')}
        value={reaction.depth}
        range={UNIT_RANGE}
        scale={100}
        onCommit={(depth, gesture) =>
          store.commit(setReactionSetting(reaction.id, 'depth', depth), gesture)
        }
      />
      <SelectField
        label={text('reaction.direction')}
        value={reaction.direction}
        choices={DIRECTIONS}
        name={(direction) => text(`direction.${direction}`)}
        onChange={(direction) => {
          store.commit(setReactionSetting(reaction.id, 'direction', direction));
        }}
      />
      {ramp && (
        <div className="field">
          <span aria-hidden="true">{text('reaction.bars')}</span>
          <ChoiceButtons
            label={text('reaction.bars')}
            bare
            value={String(reaction.bars) as `${RampBars}`}
            choices={BARS}
            name={(bars) => bars}
            onChange={(bars) => {
              store.commit(
                setReactionSetting(
                  reaction.id,
                  'bars',
                  Number(bars) as RampBars,
                ),
              );
            }}
          />
        </div>
      )}
      {!ramp &&
        ENVELOPE.map(([key, labelId]) => (
          <NumberField
            key={key}
            label={text(labelId)}
            value={reaction[key]}
            range={ENVELOPE_MS_RANGE}
            onCommit={(value, gesture) =>
              store.commit(setReactionSetting(reaction.id, key, value), gesture)
            }
          />
        ))}
      <NumberRow
        label={text('reaction.delay')}
        value={reaction.delay}
        range={DELAY_MS_RANGE}
        onCommit={(delay, gesture) =>
          store.commit(setReactionSetting(reaction.id, 'delay', delay), gesture)
        }
      />
      <Button
        onClick={() => {
          store.commit(removeReaction(reaction.id));
        }}
      >
        {text('reaction.remove')}
      </Button>
    </fieldset>
  );
}

export function ReactiveField({
  setting,
  whole,
  ...field
}: NumberFieldProps & {
  setting: ParameterKey;
  whole?: boolean;
  curve?: RowCurve | undefined;
  track?: string | undefined;
  thumb?: string | undefined;
}) {
  const scope = useContext(ReactionScope);
  if (!scope) return <NumberField {...field} />;
  return (
    <ScopedField setting={setting} field={{ ...field, whole }} scope={scope} />
  );
}

function reactionsOn(
  project: Project,
  holderId: EffectHolderId,
  owner: string,
  setting: ParameterKey,
): Reaction[] {
  const holder = project.scenes
    .flatMap((scene) => [...scene.layers, scene])
    .find((entry) => entry.id === holderId);
  if (!holder) return [];
  return holder.reactions.filter(
    (reaction) =>
      reaction.target.owner === owner && reaction.target.key === setting,
  );
}

function ScopedField({
  setting,
  field,
  scope,
}: {
  setting: ParameterKey;
  field: NumberRowProps;
  scope: ReactionScopeValue;
}) {
  const { store, holderId, owner, newId } = scope;
  const project = useStore(store, (state) => state.project);
  const reactions = reactionsOn(project, holderId, owner, setting);
  const firstInput = project.audioInputs[0]?.id ?? null;
  const target = { kind: 'setting', owner, key: setting } as const;
  const react = useRowPanel(`react:${owner}:${setting}`);
  const bind = useRowPanel(`bind:${owner}:${setting}`);
  const add = () => {
    store.commit(
      addReaction(
        holderId,
        newReaction(newId() as ReactionId, { owner, key: setting }, firstInput),
      ),
    );
  };
  const name = text('reaction.add.label', { setting: field.label });
  const drop = useReadingDrop(`${owner}/${setting}`, (reading) => {
    const made = newReactionTo(
      newId() as ReactionId,
      { owner, key: setting },
      reading.signal,
      reading.input,
    );
    store.commit(addReaction(holderId, made));
    react.show();
  });
  return (
    <NumberRow
      {...field}
      drop={drop}
      actions={
        <>
          <RowIcon
            source="audio"
            set={reactions.length > 0}
            aria-label={name}
            data-tip={name}
            aria-expanded={react.open}
            onClick={() => {
              if (reactions.length === 0) add();
              if (reactions.length === 0) react.show();
              else react.toggle();
            }}
          >
            <ReactIcon />
          </RowIcon>
          <BindButton target={target} label={field.label} panel={bind} />
          <TimelineButton owner={owner} setting={setting} label={field.label} />
        </>
      }
    >
      {react.open && (
        <div className="row-panel">
          {reactions.map((reaction) => (
            <ReactionEditor
              key={reaction.id}
              reaction={reaction}
              label={field.label}
              store={store}
            />
          ))}
          <AddButton onClick={add}>{text('reaction.another')}</AddButton>
        </div>
      )}
      {bind.open && (
        <BindPanel target={target} label={field.label} onClose={bind.close} />
      )}
    </NumberRow>
  );
}
