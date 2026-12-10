import { useState } from 'react';
import type { CapturePick, PreflightResult } from '../../domain/preflight';
import { text } from '../../domain/strings';
import { SurfacePicker } from '../scene/inspector/SurfacePicker';
import { Button } from '../ui/Button';
import { CameraPick } from './CameraPick';
import type { Captures } from './services';

function PickDialog({
  pick,
  captures,
  onClose,
}: {
  pick: CapturePick;
  captures: Captures;
  onClose: () => void;
}) {
  if (pick.kind === 'camera') {
    return (
      <CameraPick pick={pick} runtime={captures.runtime} onClose={onClose} />
    );
  }
  return (
    <SurfacePicker
      media={captures.api}
      current={captures.runtime.screens.getState()[pick.sourceId]?.id}
      onChoose={(surface) => {
        captures.runtime.pickScreen(pick.sourceId, surface);
        onClose();
      }}
      onCancel={onClose}
    />
  );
}

const keyOf = ({ condition, values }: PreflightResult) =>
  `${condition}/${values.scene ?? ''}/${values.name ?? ''}`;

export function InputLines({
  results,
  captures,
}: {
  results: readonly PreflightResult[];
  captures: Captures | undefined;
}) {
  const [picking, setPicking] = useState<CapturePick>();
  const close = () => {
    setPicking(undefined);
  };
  return (
    <>
      <ul>
        {results.map((result) => (
          <li key={keyOf(result)} className="input-line">
            <span>{text(result.condition, result.values)}</span>
            {result.pick && captures && (
              <Button
                tone="link"
                onClick={() => {
                  setPicking(result.pick);
                }}
              >
                {text('diag.pick')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {picking && captures && (
        <PickDialog pick={picking} captures={captures} onClose={close} />
      )}
    </>
  );
}
