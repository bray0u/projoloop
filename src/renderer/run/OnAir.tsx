import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import {
  reviewKey,
  outputReview,
  verdict,
  type PreflightResult,
} from '../../domain/preflight';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Dialog, useLetOpenerGo } from '../ui/Dialog';
import { BoundGlyph } from '../bindings/BindingGlyph';
import { BindingsDialog } from './BindControls';
import { LEVEL_SHAPES, ordered, scopeLabel } from './health';
import { usePreflight, type ShowServices } from './services';

function ResultRow({
  result,
  services,
  onClose,
}: {
  result: PreflightResult;
  services: ShowServices;
  onClose: () => void;
}) {
  const { repair } = result;
  return (
    <li className={`preflight-result ${result.level}`}>
      <span aria-hidden="true">{LEVEL_SHAPES[result.level]}</span>{' '}
      <strong>{text(`preflight.level.${result.level}`)}</strong>
      {' · '}
      {scopeLabel(result.scope)}
      {' · '}
      {text(result.condition, result.values)}
      {repair && (
        <Button
          tone="link"
          onClick={() => {
            if (repair === 'save') {
              void services.autosave.save();
              return;
            }
            onClose();
            services.go(repair);
          }}
        >
          {text(`preflight.repair.${repair}`)}
        </Button>
      )}
    </li>
  );
}

function PreflightDialog({
  services,
  onClose,
}: {
  services: ShowServices;
  onClose: () => void;
}) {
  const results = usePreflight(services);
  const level = verdict(results);
  const warnings = results.filter((result) => result.level === 'warning');
  const key = reviewKey(results);
  const arm = () => {
    services.run.setOnAir(true);
    onClose();
  };
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    first.current?.querySelector<HTMLElement>('button')?.focus();
  }, [key]);
  useEffect(() => {
    services.run.setArming(true);
    return () => {
      services.run.setArming(false);
    };
  }, [services.run]);
  return (
    <Dialog
      title={text('preflight.title')}
      className="preflight-dialog"
      small
      onClose={onClose}
    >
      <div ref={first}>
        <p>
          {level === 'critical'
            ? text('preflight.blocked')
            : level === 'warning'
              ? text('preflight.warnings', { count: String(warnings.length) })
              : text('preflight.healthy')}
        </p>
        <ul className="preflight-results">
          {ordered(results).map((result, index) => (
            <ResultRow
              key={index}
              result={result}
              services={services}
              onClose={onClose}
            />
          ))}
        </ul>
        <div className="dialog-actions">
          <Button onClick={onClose}>{text('preflight.cancel')}</Button>
          {level !== 'critical' && (
            <Button tone="primary" onClick={arm}>
              {level === 'warning'
                ? text('preflight.arm.warnings')
                : text('preflight.arm')}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function RestoreDialog({
  services,
  onClose,
}: {
  services: ShowServices;
  onClose: () => void;
}) {
  const results = outputReview(usePreflight(services));
  const level = verdict(results);
  return (
    <Dialog
      title={text('restore.title')}
      className="preflight-dialog"
      small
      onClose={onClose}
    >
      <p>{text('restore.intro')}</p>
      <ul className="preflight-results">
        {ordered(results).map((result, index) => (
          <ResultRow
            key={index}
            result={result}
            services={services}
            onClose={onClose}
          />
        ))}
      </ul>
      {level === 'critical' && <p>{text('preflight.blocked')}</p>}
      <div className="dialog-actions">
        <Button onClick={onClose}>{text('restore.cancel')}</Button>
        {level !== 'critical' && (
          <RestoreButton
            services={services}
            warned={level === 'warning'}
            onClose={onClose}
          />
        )}
      </div>
    </Dialog>
  );
}

function RestoreButton({
  services,
  warned,
  onClose,
}: {
  services: ShowServices;
  warned: boolean;
  onClose: () => void;
}) {
  const letOpenerGo = useLetOpenerGo();
  return (
    <Button
      tone="primary"
      onClick={() => {
        letOpenerGo();
        services.run.setBlackout(false);
        onClose();
      }}
    >
      {text(warned ? 'restore.restore.warnings' : 'restore.restore')}
    </Button>
  );
}

const BLACKOUT = { kind: 'blackout' } as const;

export function OnAirStatus({ services }: { services: ShowServices }) {
  const { run } = services;
  const blackout = useStore(run, (state) => state.blackout);
  const onAir = useStore(run, (state) => state.onAir);
  const [reviewing, setReviewing] = useState(false);
  return (
    <div
      className="tray joined on-air-status"
      role="group"
      aria-label={text('run.status')}
    >
      <OnAirControl services={services} />
      {blackout ? (
        <Button
          recess="none"
          className="blackout-control on"
          aria-pressed
          onClick={() => {
            setReviewing(true);
          }}
        >
          {text('run.review')}
        </Button>
      ) : (
        <Button
          recess="none"
          tone="danger"
          className="blackout-control"
          data-tip={onAir ? undefined : text('run.blackout.bind')}
          onClick={() => {
            run.setBlackout(true);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            run.showBindings(BLACKOUT);
          }}
        >
          {text('run.blackout')}
          <BoundGlyph target={BLACKOUT} size="tile" />
        </Button>
      )}
      <BindingsDialog services={services} />
      {reviewing && (
        <RestoreDialog
          services={services}
          onClose={() => {
            setReviewing(false);
          }}
        />
      )}
    </div>
  );
}

function onAirWords(
  onAir: boolean,
  blackout: boolean,
): { state: string; action: string } {
  if (!onAir) return { state: text('run.offair'), action: text('run.arm') };
  return {
    state: text(blackout ? 'run.live.blackout' : 'run.live'),
    action: text('run.leave'),
  };
}

function OnAirControl({ services }: { services: ShowServices }) {
  const onAir = useStore(services.run, (state) => state.onAir);
  const blackout = useStore(services.run, (state) => state.blackout);
  const [checking, setChecking] = useState(false);
  const control = useRef<HTMLButtonElement>(null);
  const words = onAirWords(onAir, blackout);
  return (
    <>
      <Button
        recess="none"
        ref={control}
        className={onAir ? 'on-air-control live' : 'on-air-control'}
        aria-expanded={onAir ? undefined : checking}
        onClick={() => {
          if (onAir) services.run.setOnAir(false);
          else setChecking(true);
        }}
      >
        <span className="on-air-state">{words.state}</span>
        <span className="on-air-action">{words.action}</span>
      </Button>
      {checking && !onAir && (
        <PreflightDialog
          services={services}
          onClose={() => {
            setChecking(false);
            control.current?.focus();
          }}
        />
      )}
    </>
  );
}
