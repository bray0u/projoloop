import { useState } from 'react';
import { useStore } from 'zustand';
import { qrCode, type QrCode } from '../../domain/qr';
import { PAD_RATE_RANGE, padRateSchema } from '../../domain/remote';
import { text } from '../../domain/strings';
import type { OscStore } from '../app/osc-store';
import type { RemoteStore } from '../app/remote-store';
import { OscSettings } from '../controllers/OscPanel';
import { Button } from '../ui/Button';
import { ChoiceButtons } from '../ui/ChoiceButtons';
import { Hint } from '../ui/Hint';
import { KeptNumberRow } from './KeptNumberRow';

const SWITCH = ['off', 'on'] as const;

const QUIET = 4;

function modulesPath(code: QrCode): string {
  return code
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : '')),
    )
    .join('');
}

function RemoteCode({ address }: { address: string | null }) {
  const code = address === null ? undefined : qrCode(address);
  if (address === null || !code) {
    return <Hint>{text('settings.remote.noNetwork')}</Hint>;
  }
  const size = code.length + 2 * QUIET;
  return (
    <div className="phone-code">
      <svg
        className="phone-qr"
        viewBox={`${String(-QUIET)} ${String(-QUIET)} ${String(size)} ${String(size)}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label={text('settings.remote.code')}
      >
        <path d={modulesPath(code)} fill="var(--black)" />
      </svg>
      <span className="phone-address">{address}</span>
    </div>
  );
}

export function RemoteSection({
  remote,
  osc,
  onAir,
}: {
  remote: RemoteStore;
  osc: OscStore;
  onAir: boolean;
}) {
  const status = useStore(remote);
  const [shown, setShown] = useState(false);
  return (
    <div className="settings-section">
      <div className="settings-head">
        <h4>{text('settings.section.remote')}</h4>
        <p>{text('settings.computer')}</p>
      </div>
      <ChoiceButtons
        label={text('settings.remote.switch')}
        value={status.on ? 'on' : 'off'}
        choices={SWITCH}
        name={(choice) => text(`settings.remote.${choice}`)}
        onChange={(choice) => {
          setShown(false);
          remote.set(choice === 'on');
        }}
      />
      {status.on ? (
        <>
          <div className="choice-row">
            <span className="choice-label">
              {text('settings.remote.phones')}
            </span>
            <span className="phones-count">
              {status.phones === 0
                ? text('settings.remote.none')
                : String(status.phones)}
            </span>
          </div>
          <div className="phone-actions">
            <Button
              aria-pressed={shown}
              onClick={() => {
                setShown(!shown);
              }}
            >
              {text(shown ? 'settings.remote.hide' : 'settings.remote.show')}
            </Button>
            <Button
              onClick={() => {
                remote.disconnectAll();
              }}
            >
              {text('settings.remote.disconnect')}
            </Button>
          </div>
          {shown && (
            <div className="settings-well">
              <RemoteCode address={status.address} />
            </div>
          )}
          <KeptNumberRow
            kept={remote.padRate}
            label={text('settings.remote.padRate')}
            unit={text('settings.remote.padRate.unit')}
            range={PAD_RATE_RANGE}
            schema={padRateSchema}
            note={text('settings.remote.padRate.note')}
          />
          <Hint>{text('settings.remote.network')}</Hint>
          {status.phones === 0 && (
            <Hint>{text('settings.remote.firewall')}</Hint>
          )}
        </>
      ) : (
        <Hint>{text('settings.remote.off.note')}</Hint>
      )}
      <OscSettings osc={osc} disabled={onAir} />
    </div>
  );
}
