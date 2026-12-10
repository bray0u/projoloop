import { useEffect, useState } from 'react';
import type { Curve } from '../../../domain/curves';
import {
  resetEffectSetting,
  setEffectCurve,
  setEffectParameter,
} from '../../../domain/effect-edits';
import type { Effect } from '../../../domain/project';
import type { CommitResult, ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { effectFile, keepingFile, settingsOf } from '../../../effects';
import { CurvesEditor } from './CurvesEditor';
import { FileRow } from './FileRow';
import { SecondRow } from './SecondRow';
import { ColorRow } from '../../color/ColorSetting';
import type { EncodedSrgb } from '../../../domain/values';
import {
  shownWith,
  type ChoiceSetting,
  type ColorSetting,
  type KeepingEffect,
  type NumberSetting,
  type Setting,
  type SettingValue,
  type SwitchSetting,
} from '../../../effects/format';
import { POOL } from '../../../effects/emitter';
import { keptBytes } from '../../../runtime/history-plan';
import { RegionHeading } from '../../ui/RegionHeading';
import { BoundSwitch } from '../../bindings/Bindings';
import { displayFrames } from '../../display-frames';
import { ReactiveField } from './Reactions';
import { painted } from '../../ui/paint';
import { MEASURED_FRAMES, refreshRate } from '../../refresh-rate';
import { TimelineButton } from '../../timeline/TimelineLink';
import { SelectField } from '../../ui/SelectField';
import { OrderedRows, useDrivenFirst, type OrderRow } from './row-order';

export interface HistoryContext {
  extent: { width: number; height: number };
  renders: number;
}

export function memoryText(bytes: number): string {
  const mb = bytes / 1_000_000;
  return mb >= 1000
    ? `${(mb / 1000).toFixed(1)} GB`
    : `${String(Math.round(mb))} MB`;
}

function useRefreshRate(): number {
  const [hz, setHz] = useState(60);
  useEffect(() => {
    const times: number[] = [];
    const stop = displayFrames(() => {
      times.push(performance.now());
      const measured = refreshRate(times);
      if (times.length < MEASURED_FRAMES) return;
      stop();
      if (measured !== undefined) setHz(measured);
    });
    return stop;
  }, []);
  return hz;
}

function DelayTime({ frames }: { frames: number }) {
  const hz = useRefreshRate();
  return (
    <p className="field-hint">
      {text('echo.time', {
        frames: String(frames),
        ms: String(Math.round((frames * 1000) / hz)),
        hz: String(hz),
      })}
    </p>
  );
}

export interface SettingProps<Kind extends Setting> {
  owner: string;
  values: Readonly<Record<string, unknown>>;
  setting: Kind;
  commit: (key: string, value: SettingValue, gesture?: object) => CommitResult;
  curves?: Effect['curves'];
  onCurve?: ((key: string, curve: Curve) => void) | undefined;
}

function SwitchRow({
  owner,
  values,
  setting,
  commit,
}: SettingProps<SwitchSetting>) {
  return (
    <BoundSwitch
      label={setting.label}
      checked={values[setting.key] === true}
      onChange={(checked) => {
        commit(setting.key, checked);
      }}
      target={{ kind: 'switch', owner, key: setting.key }}
      actions={
        <TimelineButton
          owner={owner}
          setting={setting.key}
          label={setting.label}
        />
      }
    />
  );
}

function curveOf(
  setting: NumberSetting,
  curves: Effect['curves'],
  onCurve: SettingProps<NumberSetting>['onCurve'],
) {
  if (setting.curve !== 'log') return undefined;
  return {
    curve: curves?.[setting.key] ?? setting.curve,
    onChange:
      onCurve &&
      ((chosen: Curve) => {
        onCurve(setting.key, chosen);
      }),
  };
}

function NumberRow({
  values,
  setting,
  commit,
  curves,
  onCurve,
}: SettingProps<NumberSetting>) {
  const value = Number(values[setting.key]);
  const curve = curveOf(setting, curves, onCurve);
  const paint = setting.paint && painted(setting.paint, value, values);
  return (
    <>
      <ReactiveField
        setting={setting.key}
        label={setting.label}
        value={value}
        range={setting.range}
        scale={setting.show === 'percent' ? 100 : 1}
        whole={setting.whole === true}
        curve={curve}
        track={paint ? paint.track : undefined}
        thumb={paint ? paint.thumb : undefined}
        onCommit={(next, gesture) =>
          commit(setting.key, setting.whole ? Math.round(next) : next, gesture)
        }
      />
      {setting.unit === 'frames' && <DelayTime frames={value} />}
    </>
  );
}

function ChoiceRow({ values, setting, commit }: SettingProps<ChoiceSetting>) {
  const choices = setting.choices.map((choice) => choice.value);
  return (
    <SelectField
      label={setting.label}
      value={String(values[setting.key])}
      choices={choices}
      name={(value) =>
        setting.choices.find((choice) => choice.value === value)?.label ?? value
      }
      onChange={(value) => {
        commit(setting.key, value);
      }}
    />
  );
}

function ColorField({
  owner,
  values,
  setting,
  commit,
}: SettingProps<ColorSetting>) {
  const saved = values[setting.key];
  const [r, g, b] = Array.isArray(saved)
    ? (saved as EncodedSrgb)
    : setting.default;
  return (
    <ColorRow
      label={setting.label}
      color={[r, g, b, 1]}
      setting={{ owner, key: setting.key }}
      onCommit={(rgb, gesture) => commit(setting.key, rgb, gesture)}
    />
  );
}

export function SettingRow(props: SettingProps<Setting>) {
  const { setting } = props;
  switch (setting.kind) {
    case 'switch':
      return <SwitchRow {...props} setting={setting} />;
    case 'number':
      return <NumberRow {...props} setting={setting} />;
    case 'choice':
      return <ChoiceRow {...props} setting={setting} />;
    case 'color':
      return <ColorField {...props} setting={setting} />;
  }
}

function HistoryStatus({
  file,
  history,
}: {
  file: KeepingEffect;
  history: HistoryContext;
}) {
  const each = keptBytes(file.id, history.extent);
  return (
    <>
      {file.kind === 'emitter' && (
        <p className="field-hint">
          {text('emitter.pool', { count: POOL.toLocaleString('en-US') })}
        </p>
      )}
      <p className="field-hint">
        {text('history.memory', {
          each: memoryText(each),
          total: memoryText(each * history.renders),
        })}
      </p>
      <p className="field-hint">
        {history.renders === 1
          ? text('history.renders.one')
          : text('history.renders.many', {
              renders: String(history.renders),
            })}
      </p>
    </>
  );
}

function settingRow(
  effect: Effect,
  setting: Setting,
  store: ProjectStore,
): OrderRow {
  return {
    id: setting.key,
    facts: {
      owner: effect.id,
      key: setting.key,
      value: {
        value: effect.parameters[setting.key],
        curve: effect.curves?.[setting.key],
      },
      fallback: { value: setting.default },
      reset: () => {
        store.commit(resetEffectSetting(effect, setting.key));
      },
    },
    node: (
      <SettingRow
        owner={effect.id}
        values={effect.parameters}
        setting={setting}
        commit={(key, value, gesture) =>
          store.commit(setEffectParameter(effect, key, value), gesture)
        }
        curves={effect.curves}
        onCurve={(key, curve) => {
          store.commit(setEffectCurve(effect, key, curve));
        }}
      />
    ),
  };
}

function headingAt(
  settings: readonly Setting[],
  index: number,
  headings: boolean,
): OrderRow[] {
  const setting = settings[index];
  if (!headings || setting?.section === undefined) return [];
  if (setting.section === settings[index - 1]?.section) return [];
  return [
    {
      id: `heading:${setting.key}`,
      node: <RegionHeading level={2}>{setting.section}</RegionHeading>,
    },
  ];
}

function spriteRows(effect: Effect, store: ProjectStore): OrderRow[] {
  const file = keepingFile(effect.definitionId);
  if (file?.kind !== 'emitter' || effect.parameters.shape !== 'layer') {
    return [];
  }
  return [
    {
      id: 'sprite',
      node: <SecondRow effect={effect} store={store} words="sprite" />,
    },
  ];
}

function PlainRows({ effect, store }: { effect: Effect; store: ProjectStore }) {
  const plain = effectFile(effect.definitionId);
  if (plain?.kind !== 'plain') return null;
  return (
    <>
      {plain.file && (
        <FileRow effect={effect} field={plain.file} store={store} />
      )}
      {plain.second && <SecondRow effect={effect} store={store} />}
      {plain.points && (
        <CurvesEditor
          key={effect.id}
          effect={effect}
          field={plain.points}
          store={store}
        />
      )}
    </>
  );
}

export function EffectSettings({
  effect,
  store,
  history,
}: {
  effect: Effect;
  store: ProjectStore;
  history: HistoryContext | undefined;
}) {
  const file = keepingFile(effect.definitionId);
  const settings = settingsOf(effect.definitionId);
  const headings = !useDrivenFirst();
  const sprite = spriteRows(effect, store);
  const rows = settings.flatMap((setting, index): OrderRow[] =>
    shownWith(setting, effect.parameters)
      ? [
          ...headingAt(settings, index, headings),
          settingRow(effect, setting, store),
          ...(setting.key === 'shape' ? sprite : []),
        ]
      : [],
  );
  return (
    <>
      <PlainRows effect={effect} store={store} />
      <OrderedRows rows={rows} />
      {file && history && <HistoryStatus file={file} history={history} />}
    </>
  );
}
