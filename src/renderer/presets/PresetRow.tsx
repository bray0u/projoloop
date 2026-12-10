import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import type { Edit } from '../../domain/edits';
import { applyPreset } from '../../domain/effect-edits';
import { effectName } from '../../domain/effects';
import { applyMaskPreset } from '../../domain/mask-edits';
import { maskName } from '../../domain/masks';
import {
  isMaskPreset,
  presetsOf,
  presetTarget,
  type MaskPreset,
  type Preset,
} from '../../domain/presets';
import type { Effect, Mask } from '../../domain/project';
import type { ProjectStore } from '../../domain/project-store';
import { text } from '../../domain/strings';
import { useTrialRoom } from '../scene/trial-preview';
import { ButtonGroup, type GroupAction } from '../ui/ButtonGroup';
import {
  BookmarkIcon,
  CloseIcon,
  DeleteIcon,
  MineIcon,
  RenameIcon,
} from '../ui/icons';
import { Hint } from '../ui/Hint';
import { pressed } from '../ui/binds';
import { Select } from '../ui/Select';
import { newName, takenBy } from './preset-names';
import { usePresets } from './presets-store';
import { presetKey } from './PresetSlabs';

export interface RowPreset {
  key: string;
  name: string;
  mine: boolean;
}

export interface PresetSubject {
  presets: readonly RowPreset[];
  trialOf: (key: string) => Edit | undefined;
  apply: (key: string) => void;
  lossOf?: (key: string) => string | undefined;
  newName: () => string;
  save: (name: string) => void;
  rename: (key: string, name: string) => void;
  remove: (key: string) => void;
  takenText: string;
  off?: string | undefined;
}

type Mode =
  | { kind: 'pick' }
  | { kind: 'save'; name: string }
  | { kind: 'rename'; from: RowPreset; name: string };

function usePresetTrial(subject: PresetSubject, key: string | undefined): void {
  const room = useTrialRoom();
  const session = room?.session;
  const latest = useRef(subject);
  latest.current = subject;
  useEffect(() => {
    if (!session || key === undefined) return undefined;
    session.setTrial({ edit: latest.current.trialOf(key), modal: false });
    return () => {
      session.setTrial(undefined);
    };
  }, [session, key]);
}

function linesOf(presets: readonly RowPreset[]) {
  const firstMine = presets.find((preset) => preset.mine);
  return presets.map((preset) => ({
    value: preset.key,
    name: preset.name,
    picture: preset.mine ? <MineIcon /> : undefined,
    apart: preset === firstMine && presets[0] !== firstMine,
  }));
}

function yoursItems(
  preset: RowPreset,
  rename: () => void,
  remove: () => void,
): GroupAction[] {
  return [
    {
      label: text('preset.rename.named', { name: preset.name }),
      icon: <RenameIcon />,
      onRun: rename,
    },
    {
      label: text('preset.delete', { name: preset.name }),
      icon: <DeleteIcon />,
      danger: true,
      onRun: remove,
    },
  ];
}

function previewItems(
  loss: string | undefined,
  cancel: () => void,
  apply: () => void,
): GroupAction[] {
  return [
    {
      label: text('preset.preview.cancel'),
      icon: <CloseIcon />,
      onRun: cancel,
    },
    {
      label: text('preset.apply'),
      danger: loss !== undefined,
      onRun: apply,
    },
  ];
}

function usePicked(subject: PresetSubject) {
  const [chosen, setChosen] = useState('');
  const [pointed, setPointed] = useState<string>();
  const preset = subject.presets.find((entry) => entry.key === chosen);
  const shown =
    subject.off === undefined ? (pointed ?? preset?.key) : undefined;
  usePresetTrial(subject, shown);
  const loss = preset && subject.lossOf?.(preset.key);
  return { chosen, setChosen, setPointed, preset, loss };
}

function PickRow({
  subject,
  onSave,
  onRename,
}: {
  subject: PresetSubject;
  onSave: () => void;
  onRename: (preset: RowPreset) => void;
}) {
  const id = useId();
  const { presets, off } = subject;
  const { chosen, setChosen, setPointed, preset, loss } = usePicked(subject);
  return (
    <>
      <div className="preset-row" data-tip={off}>
        <label htmlFor={id}>{text('preset.label')}</label>
        <div className="preset-field">
          <Select
            id={id}
            value={chosen}
            first={{ name: text('preset.choose'), disabled: true }}
            choices={linesOf(presets)}
            disabled={off !== undefined}
            onChange={setChosen}
            onShow={setPointed}
          />
          {preset?.mine && (
            <ButtonGroup
              label={text('preset.yours')}
              items={yoursItems(
                preset,
                () => {
                  onRename(preset);
                },
                () => {
                  subject.remove(preset.key);
                  setChosen('');
                },
              )}
            />
          )}
          {preset && (
            <ButtonGroup
              label={text('preset.preview')}
              items={previewItems(
                loss,
                () => {
                  setChosen('');
                },
                () => {
                  subject.apply(preset.key);
                  setChosen('');
                },
              )}
            />
          )}
          <ButtonGroup
            label={text('preset.save.word')}
            items={[
              {
                label: text('preset.save'),
                icon: <BookmarkIcon />,
                unavailable: off,
                onRun: onSave,
              },
            ]}
          />
        </div>
      </div>
      {loss !== undefined && <Hint warns>{loss}</Hint>}
    </>
  );
}

function nameItems(
  word: 'preset.rename' | 'preset.save.word',
  check: { name: string; taken: boolean },
  confirm: () => void,
  cancel: () => void,
): GroupAction[] {
  return [
    { label: text('preset.cancel'), icon: <CloseIcon />, onRun: cancel },
    {
      label: text(check.taken ? 'preset.replace' : word),
      danger: check.taken,
      unavailable: check.name === '' ? text('preset.name.empty') : undefined,
      onRun: confirm,
    },
  ];
}

function nameKey(
  event: KeyboardEvent,
  ready: boolean,
  confirm: () => void,
  cancel: () => void,
): void {
  if (pressed(event, 'standard.cancel')) {
    event.stopPropagation();
    cancel();
  }
  if (pressed(event, 'standard.confirm') && ready) confirm();
}

function NameRow({
  subject,
  mode,
  onName,
  onDone,
}: {
  subject: PresetSubject;
  mode: Exclude<Mode, { kind: 'pick' }>;
  onName: (name: string) => void;
  onDone: () => void;
}) {
  const id = useId();
  const name = mode.name.trim();
  const from = mode.kind === 'rename' ? mode.from : undefined;
  const taken = takenBy(subject.presets, name, from?.name) !== undefined;
  const word = from ? 'preset.rename' : 'preset.save.word';
  const confirm = () => {
    if (from) subject.rename(from.key, name);
    else subject.save(name);
    onDone();
  };
  return (
    <div className="preset-row">
      <label htmlFor={id}>{text('preset.name')}</label>
      <div className="preset-field">
        <input
          id={id}
          type="text"
          value={mode.name}
          autoFocus
          aria-invalid={taken}
          data-uncommitted=""
          onChange={(event) => {
            onName(event.target.value);
          }}
          onKeyDown={(event) => {
            nameKey(event, name !== '' && !taken, confirm, onDone);
          }}
        />
        <ButtonGroup
          label={text(word)}
          items={nameItems(word, { name, taken }, confirm, onDone)}
        />
      </div>
      {taken && (
        <p className="field-problem" role="alert">
          {subject.takenText}
        </p>
      )}
    </div>
  );
}

export function PresetRowFor({ subject }: { subject: PresetSubject }) {
  const [mode, setMode] = useState<Mode>({ kind: 'pick' });
  const pick = () => {
    setMode({ kind: 'pick' });
  };
  if (mode.kind !== 'pick')
    return (
      <NameRow
        subject={subject}
        mode={mode}
        onName={(name) => {
          setMode({ ...mode, name });
        }}
        onDone={pick}
      />
    );
  return (
    <PickRow
      subject={subject}
      onSave={() => {
        setMode({ kind: 'save', name: subject.newName() });
      }}
      onRename={(from) => {
        setMode({ kind: 'rename', from, name: from.name });
      }}
    />
  );
}

interface Owned<P extends Preset> {
  presets: readonly P[];
  named: string;
  edit: (preset: P) => Edit;
  current: (name: string) => P;
}

function subjectOf<P extends Preset>(
  own: Owned<P>,
  store: ProjectStore,
  services: ReturnType<typeof usePresets>,
): PresetSubject {
  const byKey = (key: string) =>
    own.presets.find((preset) => presetKey(preset) === key);
  return {
    presets: own.presets.map((preset) => ({
      key: presetKey(preset),
      name: preset.name,
      mine: preset.mine,
    })),
    trialOf: (key) => {
      const preset = byKey(key);
      return preset && own.edit(preset);
    },
    apply: (key) => {
      const preset = byKey(key);
      if (preset) store.commit(own.edit(preset));
    },
    newName: () => newName(own.named, own.presets),
    save: (name) => {
      services.save(own.current(name));
    },
    rename: (key, name) => {
      const preset = byKey(key);
      if (preset) services.rename({ ...preset, name, mine: true }, preset.name);
    },
    remove: (key) => {
      const preset = byKey(key);
      if (preset) services.remove(presetTarget(preset), preset.name);
    },
    takenText: text('preset.taken', { effect: own.named }),
  };
}

export function PresetRow({
  effect,
  store,
}: {
  effect: Effect;
  store: ProjectStore;
}) {
  const services = usePresets();
  const own: Owned<Preset> = {
    presets: presetsOf(effect.definitionId, useStore(services.all)),
    named: effectName(effect.definitionId),
    edit: (preset) => applyPreset(effect.id, preset.values),
    current: (name) => ({
      effect: effect.definitionId,
      name,
      values: { ...effect.parameters },
      mine: true,
    }),
  };
  return <PresetRowFor subject={subjectOf(own, store, services)} />;
}

export function MaskPresetRow({
  mask,
  store,
}: {
  mask: Mask;
  store: ProjectStore;
}) {
  const services = usePresets();
  const own: Owned<MaskPreset> = {
    presets: presetsOf(mask.definitionId, useStore(services.all)).filter(
      isMaskPreset,
    ),
    named: maskName(mask.definitionId),
    edit: (preset) => applyMaskPreset(mask.id, preset),
    current: (name) => ({
      mask: mask.definitionId,
      name,
      values: { ...mask.parameters },
      shared: {
        invert: mask.invert,
        feather: mask.feather,
        strength: mask.strength,
      },
      mine: true,
    }),
  };
  return <PresetRowFor subject={subjectOf(own, store, services)} />;
}
