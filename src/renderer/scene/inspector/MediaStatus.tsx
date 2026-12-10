import { useSyncExternalStore } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import type { SourceId } from '../../../domain/project';
import { text } from '../../../domain/strings';
import type { GroupAction } from '../../ui/ButtonGroup';
import { LoadingIcon, PlayIcon, StopIcon } from '../../ui/icons';
import type { MediaRuntime } from '../../media/media-runtime';
import type { PlayerStatus } from '../../media/players';

export function useOfSource<Value>(
  store:
    | Pick<
        StoreApi<Readonly<Record<SourceId, Value>>>,
        'getState' | 'subscribe'
      >
    | undefined,
  sourceId: SourceId,
): Value | undefined {
  return useSyncExternalStore(
    (listener) => store?.subscribe(listener) ?? (() => undefined),
    () => store?.getState()[sourceId],
  );
}

export function useStatus(
  runtime: MediaRuntime | undefined,
  sourceId: SourceId,
): PlayerStatus | undefined {
  return useOfSource(runtime?.statuses, sourceId);
}

export function StatusLine({ status }: { status: PlayerStatus | undefined }) {
  const parts = status
    ? [
        text(`readiness.${status.readiness}`) +
          (status.detail ? ` · ${text(`detail.${status.detail}`)}` : ''),
        status.transport && text(`transport.${status.transport}`),
        status.picture && text(`picture.${status.picture}`),
      ].filter(Boolean)
    : [text('readiness.loading')];
  return (
    <p className="media-status" role="status" aria-label={text('media.state')}>
      {parts.join(' · ')}
    </p>
  );
}

export interface CaptureWords {
  start: string;
  stop: string;
  starting: string;
  none: string;
}

export function captureWords(kind: 'camera' | 'screen'): CaptureWords {
  return {
    start: text(`${kind}.start`),
    stop: text(`${kind}.stop`),
    starting: text(`${kind}.starting`),
    none: text(`${kind}.none`),
  };
}

export function captureAction(
  status: PlayerStatus | undefined,
  chosen: boolean,
  words: CaptureWords,
  run: (command: 'start' | 'stop') => void,
): GroupAction {
  if (status?.transport === 'capturing') {
    return {
      label: words.stop,
      icon: <StopIcon />,
      lit: true,
      onRun: () => {
        run('stop');
      },
    };
  }
  const starting = status?.readiness === 'loading';
  const why = starting ? words.starting : chosen ? undefined : words.none;
  return {
    label: words.start,
    icon: starting ? <LoadingIcon /> : <PlayIcon />,
    unavailable: why,
    onRun: () => {
      run('start');
    },
  };
}
