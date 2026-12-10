import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { fromLevel, toLevel, type Curve } from '../../domain/curves';
import type { RowDrop } from '../audio/reading-drag';
import { text } from '../../domain/strings';
import { ChoiceButtons } from './ChoiceButtons';
import { numberFormat, readingText } from './field-formats';
import { LinearIcon, LogIcon } from './icons';
import { Slider } from './Slider';
import { NoReset, SettingName, useSettingReset } from './setting-reset';
import type { FieldFormat } from './field-formats';
import {
  differing,
  DrivingRow,
  LiveLine,
  useLiveRow,
  useLiveRowShown,
  type LiveReading,
} from './live-reading';
import type { NumberRange } from '../../domain/values';
import {
  rangeProblem,
  shownUnit,
  useValueBox,
  type NumberFieldProps,
} from './ValueField';

export function sliderStep(span: number, whole: boolean): number {
  if (whole || span >= 100) return 1;
  return span >= 10 ? 0.1 : 0.01;
}

const LEVELS = 1000;

const CURVES = ['linear', 'log'] as const satisfies readonly Curve[];
const CURVE_SIGNS = { linear: LinearIcon, log: LogIcon };

export interface RowCurve {
  curve: Curve | undefined;
  onChange?: ((curve: Curve) => void) | undefined;
}

export interface NumberRowProps extends NumberFieldProps {
  whole?: boolean | undefined;
  step?: number | undefined;
  track?: string | undefined;
  thumb?: string | undefined;
  actions?: ReactNode;
  mark?: ReactNode;
  curve?: RowCurve | undefined;
  drop?: RowDrop | undefined;
  children?: ReactNode;
}

function sliderSpan(
  { value, range, scale, whole, step }: NumberRowProps & { scale: number },
  log: boolean,
  unit: string | undefined,
) {
  if (log) {
    return {
      along: {
        min: 0,
        max: LEVELS,
        step: 1,
        value: Math.round(toLevel(value, range, 'log') * LEVELS),
        'aria-valuetext': `${numberFormat(scale, whole ?? false).format(value)}${unit ?? ''}`,
      },
      valueAt: (position: number) =>
        Number(fromLevel(position / LEVELS, range, 'log').toPrecision(4)),
    };
  }
  const min = range.min * scale;
  const max = range.max * scale;
  return {
    along: {
      min,
      max,
      step: step ?? sliderStep(max - min, whole ?? false),
      value: value * scale,
    },
    valueAt: (position: number) => position / scale,
  };
}

export function markLeft(
  value: unknown,
  range: NumberRange,
  log: boolean,
): string | undefined {
  if (typeof value !== 'number') return undefined;
  const span = range.max - range.min;
  const level = log
    ? toLevel(value, range, 'log')
    : span > 0
      ? (value - range.min) / span
      : 0;
  const along = Math.min(1, Math.max(0, level));
  return `calc(9px + ${String(along)} * (100% - 18px))`;
}

function useLiveMark(value: number, range: NumberRange, log: boolean) {
  const mark = useRef<HTMLSpanElement>(null);
  const saved = useRef(value);
  saved.current = value;
  const live = useLiveRow(value, (reading: LiveReading | undefined) => {
    placeMark(
      mark.current,
      markLeft(differing(reading, saved.current)?.value, range, log),
    );
  });
  const held = live.shown;
  const left = held && markLeft(held.value, range, log);
  useEffect(() => {
    placeMark(mark.current, left);
  }, [left]);
  return { mark, held, driving: live.driving };
}

function placeMark(element: HTMLElement | null, left: string | undefined) {
  if (!element) return;
  element.hidden = left === undefined;
  if (left !== undefined) element.style.left = left;
}

function paintedTrack(track: string | undefined, thumb: string | undefined) {
  if (track === undefined) return {};
  return {
    className: 'painted',
    style: {
      '--track': track,
      ...(thumb === undefined ? {} : { '--thumb': thumb }),
    } as CSSProperties,
  };
}

function useSliderCommit(
  onCommit: NumberRowProps['onCommit'],
  valueAt: (position: number) => number,
) {
  const gesture = useRef<object | undefined>(undefined);
  const [refused, setRefused] = useState<string>();
  const release = () => {
    gesture.current = undefined;
  };
  return {
    refused,
    handlers: {
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        gesture.current ??= {};
        const result = onCommit(
          valueAt(Number(event.target.value)),
          gesture.current,
        );
        setRefused(result.ok ? undefined : result.reasons[0]);
      },
      onPointerUp: release,
      onKeyUp: release,
      onBlur: () => {
        release();
        setRefused(undefined);
      },
    },
  };
}

function dropZone(drop: RowDrop | undefined) {
  return {
    className: drop?.marked ? 'setting reading-over' : 'setting',
    onDragOver: drop?.onDragOver,
    onDrop: drop?.onDrop,
  };
}

function CurveSwitch({
  setting,
  curve,
  onChange,
}: {
  setting: string;
  curve: Curve | undefined;
  onChange: (curve: Curve) => void;
}) {
  return (
    <ChoiceButtons<Curve>
      bare
      label={text('curve.of', { setting })}
      value={curve ?? 'linear'}
      choices={CURVES}
      name={(choice) => {
        const Sign = CURVE_SIGNS[choice];
        return <Sign />;
      }}
      fullName={(choice) => text(`curve.${choice}`)}
      onChange={onChange}
    />
  );
}

export function NumberRow(props: NumberRowProps) {
  const { label, value, range, scale = 1, whole = false, track, thumb } = props;
  const { problem, unit, onCommit, actions, curve, drop, children } = props;
  const { mark } = props;
  const shown = shownUnit(label, scale, unit);
  const box = useValueBox({
    name: shown.full,
    unit: shown.unit,
    value,
    format: numberFormat(scale, whole),
    problem: problem ?? rangeProblem(range, scale),
    onCommit,
  });
  const { along, valueAt } = sliderSpan(
    { ...props, scale, whole },
    curve?.curve === 'log',
    shown.unit,
  );
  const slider = useSliderCommit(onCommit, valueAt);
  const switched = curve?.onChange;
  const reset = useSettingReset();
  const live = useLiveMark(value, range, curve?.curve === 'log');
  const tracked = useLiveRowShown();
  const format = numberFormat(scale, whole);
  return (
    <div {...dropZone(drop)}>
      <div className={switched ? 'setting-row with-curve' : 'setting-row'}>
        {mark ? (
          <span className="setting-label-mark">
            <SettingName
              className="setting-label"
              name={shown.name}
              full={shown.full}
            />
            {mark}
          </span>
        ) : (
          <SettingName
            className="setting-label"
            name={shown.name}
            full={shown.full}
          />
        )}
        <LiveTrack shown={tracked} mark={live.mark}>
          <Slider
            aria-label={shown.full}
            {...paintedTrack(track, thumb)}
            {...along}
            {...slider.handlers}
            onDoubleClick={resetOnDoubleClick(reset)}
          />
        </LiveTrack>
        {switched && (
          <CurveSwitch
            setting={shown.full}
            curve={curve.curve}
            onChange={switched}
          />
        )}
        {box.input}
        <DrivingRow value={live.driving}>{actions}</DrivingRow>
        <LiveNumber held={live.held} format={format} unit={shown.unit} />
      </div>
      {box.problem}
      {slider.refused !== undefined && (
        <p className="field-problem" role="alert">
          {slider.refused}
        </p>
      )}
      <NoReset>{children}</NoReset>
    </div>
  );
}

function LiveTrack({
  shown,
  mark,
  children,
}: {
  shown: boolean;
  mark: React.RefObject<HTMLSpanElement | null>;
  children: ReactNode;
}) {
  if (!shown) return children;
  return (
    <span className="live-track">
      {children}
      <span ref={mark} className="live-mark" aria-hidden="true" hidden />
    </span>
  );
}

function resetOnDoubleClick(
  reset: ReturnType<typeof useSettingReset>,
): (() => void) | undefined {
  if (!reset?.edited) return undefined;
  return () => {
    reset.reset();
  };
}

function LiveNumber({
  held,
  format,
  unit,
}: {
  held: LiveReading | undefined;
  format: FieldFormat<number>;
  unit: string | undefined;
}) {
  if (!held || typeof held.value !== 'number') return null;
  return (
    <LiveLine reading={held}>
      {readingText(format.format(held.value))}
      {unit === undefined ? '' : ` ${unit}`}
    </LiveLine>
  );
}

export function SwitchRow({
  label,
  checked,
  onChange,
  actions,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const { shown: held, driving } = useLiveRow(checked);
  return (
    <div className="setting">
      <div className="setting-row setting-switch">
        <SettingName
          className="setting-label"
          htmlFor={id}
          name={label}
          full={label}
          double={false}
        />
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        <DrivingRow value={driving}>{actions}</DrivingRow>
        {held && (
          <LiveLine reading={held}>
            {text(held.value === true ? 'timeline.on' : 'timeline.off')}
          </LiveLine>
        )}
      </div>
      <NoReset>{children}</NoReset>
    </div>
  );
}

type OpenPanel = readonly [
  string | undefined,
  (id: string | undefined) => void,
];

const Panels = createContext<OpenPanel | undefined>(undefined);

export function RowPanels({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<string>();
  const value = useMemo(() => [open, setOpen] as const, [open]);
  return <Panels.Provider value={value}>{children}</Panels.Provider>;
}

export function useRowPanel(id: string) {
  const own = useState<string>();
  const [open, setOpen] = useContext(Panels) ?? own;
  return useMemo(
    () => ({
      open: open === id,
      show: () => {
        setOpen(id);
      },
      close: () => {
        setOpen(undefined);
      },
      toggle: () => {
        setOpen(open === id ? undefined : id);
      },
    }),
    [open, setOpen, id],
  );
}
