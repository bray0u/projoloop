import {
  useEffect,
  useRef,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { useStore } from 'zustand';
import { COLOR_COMPONENT_SPEC } from '../../domain/bindings';
import {
  colorComponent,
  colorKey,
  hsbColor,
  withColorComponent,
} from '../../domain/colors';
import type { ColorComponent } from '../../domain/definitions/controls';
import type { CommitResult } from '../../domain/project-store';
import { text } from '../../domain/strings';
import type { Color } from '../../domain/values';
import { BindButton, BindPanel } from '../bindings/Bindings';
import { useControls, type ControlsScope } from '../bindings/controls-scope';
import { hexColorFormat, type Rgb } from '../ui/field-formats';
import { usePicker } from './PickColor';
import { Button } from '../ui/Button';
import { PickIcon } from '../ui/icons';
import { RowBindings } from '../bindings/RowBindings';
import { NumberRow, RowPanels, useRowPanel } from '../ui/SettingRow';
import { NoReset, SettingName } from '../ui/setting-reset';
import { LiveLine, useHeldLive, useLiveRow } from '../ui/live-reading';
import { ValueBox } from '../ui/ValueField';

export interface ColorSettingRef {
  owner: string;
  key: string;
}

const PANEL_PARTS: readonly ColorComponent[] = [
  'hue',
  'saturation',
  'brightness',
  'red',
  'green',
  'blue',
];

const rgbOf = ([r, g, b]: Color): Rgb => [r, g, b];

export const cssColor = ([r, g, b]: readonly number[]) =>
  `rgb(${[r, g, b].map((value = 0) => String(Math.round(value * 255))).join(' ')})`;

export function wheelPoint(color: Color): { x: number; y: number } {
  const hue = (colorComponent(color, 'hue') * Math.PI) / 180;
  const reach = colorComponent(color, 'saturation') / 2;
  return { x: 0.5 + reach * Math.sin(hue), y: 0.5 - reach * Math.cos(hue) };
}

export function wheelColor(
  color: Color,
  point: { x: number; y: number },
): Color {
  const dx = point.x - 0.5;
  const dy = point.y - 0.5;
  const turn = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const saturation = Math.min(1, Math.hypot(dx, dy) * 2);
  return hsbColor(
    (turn + 360) % 360,
    saturation,
    colorComponent(color, 'brightness'),
    color[3],
  );
}

function partTrack(color: Color, part: ColorComponent): string {
  const { min, max } = COLOR_COMPONENT_SPEC[part].range;
  const steps = Array.from({ length: 7 }, (_, index) =>
    cssColor(withColorComponent(color, part, min + ((max - min) * index) / 6)),
  );
  return `linear-gradient(to right, ${steps.join(', ')})`;
}

function LiveMark({
  scope,
  setting,
}: {
  scope: ControlsScope;
  setting: ColorSettingRef;
}) {
  useStore(scope.runtime.state, (state) => state.liveVersion);
  const project = useStore(scope.store, (state) => state.project);
  const live = (useHeldLive() ?? scope.runtime.engine.live(project)).colors[
    colorKey(setting)
  ];
  if (!live) return null;
  const { x, y } = wheelPoint(live);
  return (
    <span
      className="color-wheel-mark live"
      style={{ left: `${String(x * 100)}%`, top: `${String(y * 100)}%` }}
    />
  );
}

function ColorWheel({
  color,
  setting,
  onChange,
}: {
  color: Color;
  setting: ColorSettingRef;
  onChange: (color: Color, gesture: object) => void;
}) {
  const scope = useControls();
  const gesture = useRef<object | undefined>(undefined);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    gesture.current ??= {};
    onChange(
      wheelColor(color, {
        x: (event.clientX - box.left) / box.width,
        y: (event.clientY - box.top) / box.height,
      }),
      gesture.current,
    );
  };
  const { x, y } = wheelPoint(color);
  const dim = 1 - colorComponent(color, 'brightness');
  return (
    <div
      className="color-wheel"
      role="img"
      aria-label={text('color.wheel')}
      style={{ '--dim': String(dim) } as CSSProperties}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event);
      }}
      onPointerMove={(event) => {
        if (gesture.current) pick(event);
      }}
      onPointerUp={() => {
        gesture.current = undefined;
      }}
      onPointerCancel={() => {
        gesture.current = undefined;
      }}
    >
      <span className="color-wheel-dim" />
      <span
        className="color-wheel-mark"
        style={{ left: `${String(x * 100)}%`, top: `${String(y * 100)}%` }}
      />
      {scope && <LiveMark scope={scope} setting={setting} />}
    </div>
  );
}

function PartRow({
  fixed,
  part,
  color,
  setting,
  onCommit,
}: {
  fixed: boolean;
  part: ColorComponent;
  color: Color;
  setting: ColorSettingRef;
  onCommit: (rgb: Rgb, gesture?: object) => CommitResult;
}) {
  const { range, scale } = COLOR_COMPONENT_SPEC[part];
  const label = text(`binding.color.${part}`);
  const target = { kind: 'color', ...setting, component: part } as const;
  const bind = useRowPanel(`bind:${setting.owner}:${setting.key}:${part}`);
  return (
    <NumberRow
      label={label}
      unit={part === 'hue' ? '°' : undefined}
      value={colorComponent(color, part)}
      range={range}
      scale={scale}
      whole
      track={partTrack(color, part)}
      thumb={cssColor(color)}
      onCommit={(value, gesture) =>
        onCommit(rgbOf(withColorComponent(color, part, value)), gesture)
      }
      actions={
        !fixed && <BindButton target={target} label={label} panel={bind} />
      }
    >
      {bind.open && (
        <BindPanel target={target} label={label} onClose={bind.close} />
      )}
    </NumberRow>
  );
}

function PickButton({
  setting,
  onPick,
}: {
  setting: ColorSettingRef;
  onPick: (rgb: Rgb) => CommitResult;
}) {
  const picker = usePicker();
  const token = colorKey(setting);
  const latest = useRef(picker);
  latest.current = picker;
  useEffect(
    () => () => {
      if (latest.current?.picking === token) latest.current.cancel();
    },
    [token],
  );
  if (!picker) return null;
  const held = picker.picking === token;
  return (
    <Button
      className="color-pick"
      aria-label={text('color.pick')}
      data-tip={text('color.pick')}
      aria-pressed={held}
      onClick={() => {
        if (held) picker.cancel();
        else
          picker.start(setting, (rgb) => {
            onPick(rgb);
          });
      }}
    >
      <PickIcon />
    </Button>
  );
}

function ColorPanel({
  fixed,
  label,
  color,
  setting,
  onCommit,
}: {
  fixed: boolean;
  label: string;
  color: Color;
  setting: ColorSettingRef;
  onCommit: (rgb: Rgb, gesture?: object) => CommitResult;
}) {
  return (
    <RowPanels>
      <div
        className="row-panel color-panel"
        role="group"
        aria-label={text('color.panel', { color: label })}
      >
        <div className="color-panel-top">
          <ColorWheel
            color={color}
            setting={setting}
            onChange={(next, gesture) => onCommit(rgbOf(next), gesture)}
          />
          <PickButton setting={setting} onPick={onCommit} />
        </div>
        {PANEL_PARTS.map((part) => (
          <PartRow
            fixed={fixed}
            key={part}
            part={part}
            color={color}
            setting={setting}
            onCommit={onCommit}
          />
        ))}
      </div>
    </RowPanels>
  );
}

export function useShownColor(): ColorSettingRef | undefined {
  const scope = useControls();
  const id = scope?.shownBinding?.id;
  if (!scope || id === undefined) return undefined;
  const { bindings } = scope.store.getState().project;
  const target = bindings.find((binding) => binding.id === id)?.target;
  return target?.kind === 'color'
    ? { owner: target.owner, key: target.key }
    : undefined;
}

function LiveColor({ color }: { color: Color }) {
  const held = useLiveRow(rgbOf(color)).shown;
  if (!held || !Array.isArray(held.value)) return null;
  return (
    <LiveLine reading={held}>
      <span
        className="live-swatch"
        style={{ '--sample': cssColor(held.value) } as CSSProperties}
      />
      {hexColorFormat.format(rgbOf(held.value as unknown as Color))}
    </LiveLine>
  );
}

export function ColorRow({
  label,
  color,
  setting,
  fixed = false,
  onCommit,
}: {
  label: string;
  fixed?: boolean;
  color: Color;
  setting: ColorSettingRef;
  onCommit: (rgb: Rgb, gesture?: object) => CommitResult;
}) {
  const panel = useRowPanel(`color:${setting.owner}:${setting.key}`);
  const shown = useShownColor();
  const asked = shown?.owner === setting.owner && shown.key === setting.key;
  const show = useRef(panel.show);
  show.current = panel.show;
  useEffect(() => {
    if (asked) show.current();
  }, [asked]);
  return (
    <div className="setting color-setting">
      <div className="field field-actions color-row">
        <SettingName className="setting-label" name={label} full={label} />
        <span className="color-value">
          <button
            type="button"
            className="color-sample"
            aria-label={label}
            aria-expanded={panel.open}
            style={{ '--sample': cssColor(color) } as CSSProperties}
            onClick={panel.toggle}
          />
          <ValueBox
            name={label}
            value={rgbOf(color)}
            format={hexColorFormat}
            problem={text('field.color')}
            onCommit={(rgb) => onCommit(rgb)}
          />
        </span>
        <span className="color-row-end">
          {!panel.open && !fixed && (
            <RowBindings
              owners={[setting.owner]}
              name={label}
              only={({ target }) =>
                target.kind === 'color' && target.key === setting.key
              }
              onOpen={panel.show}
            />
          )}
        </span>
        <LiveColor color={color} />
      </div>
      {panel.open && (
        <NoReset>
          <ColorPanel
            fixed={fixed}
            label={label}
            color={color}
            setting={setting}
            onCommit={onCommit}
          />
        </NoReset>
      )}
    </div>
  );
}
