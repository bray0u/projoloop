import { useStore } from 'zustand';
import { OSC_PORTS } from '../../domain/osc';
import { text } from '../../domain/strings';
import type { OscStore } from '../app/osc-store';
import type { TestRow } from '../controls/controls-runtime';
import { controlName } from '../controls/readings';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { Hint } from '../ui/Hint';
import { NumberField } from '../ui/ValueField';

const SWITCH = ['off', 'on'] as const;

function lastText(last: TestRow | undefined): string {
  if (!last) return text('controllers.osc.last.none');
  return `${controlName(last.control)} · ${last.raw.toFixed(2)}`;
}

export function OscSettings({
  osc,
  disabled,
}: {
  osc: OscStore;
  disabled: boolean;
}) {
  const status = useStore(osc);
  const { on, port } = status;
  return (
    <fieldset className="plain-fieldset osc-panel" disabled={disabled}>
      <ChoiceButtons
        label={text('settings.osc.switch')}
        value={on ? 'on' : 'off'}
        choices={SWITCH}
        name={(choice) => text(`settings.osc.${choice}`)}
        onChange={(choice) => {
          osc.set({ on: choice === 'on', port });
        }}
      />
      <NumberField
        label={text('settings.osc.port')}
        value={port}
        range={OSC_PORTS}
        onCommit={(value) => {
          if (!Number.isInteger(value) || value < OSC_PORTS.min) {
            return { ok: false, reasons: [] };
          }
          if (value > OSC_PORTS.max) return { ok: false, reasons: [] };
          osc.set({ on, port: value });
          return { ok: true };
        }}
      />
      {status.state === 'busy' && (
        <p className="field-problem" role="alert">
          {text('settings.osc.busy', { port: String(port) })}
        </p>
      )}
      {on && status.address !== null && (
        <div className="choice-row">
          <span className="choice-label">{text('settings.osc.sendto')}</span>
          <span>{`${status.address}:${String(port)}`}</span>
        </div>
      )}
      {on && <Hint>{text('settings.osc.network')}</Hint>}
    </fieldset>
  );
}

export function OscLast({
  osc,
  last,
}: {
  osc: OscStore;
  last: TestRow | undefined;
}) {
  const on = useStore(osc, (status) => status.on);
  if (!on) return <Hint>{text('controllers.osc.off.where')}</Hint>;
  return (
    <dl className="controller-state">
      <dt>{text('controllers.osc.last')}</dt>
      <dd>{lastText(last)}</dd>
    </dl>
  );
}
