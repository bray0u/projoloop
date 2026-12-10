import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import {
  TEXT_PREVIEW_SOURCE_ID,
  type TextFont,
} from '../../../domain/definitions/text';
import { showTextPreview } from '../../../domain/edits';
import type { SourceId } from '../../../domain/project';
import type { MediaRuntime, MediaStatuses } from '../../media/media-runtime';
import { useTrialRoom } from '../trial-preview';
import { fontOf, fontValue } from './text-fonts';

export type TextRuntime = Pick<
  MediaRuntime,
  'fonts' | 'statuses' | 'previewText'
>;

const HELD_FRAMES = 3;

const NO_STATUSES = createStore<MediaStatuses>(() => ({}));

function afterFrames(frames: number, run: () => void): () => void {
  let waiting = requestAnimationFrame(function next() {
    frames -= 1;
    if (frames <= 0) run();
    else waiting = requestAnimationFrame(next);
  });
  return () => {
    cancelAnimationFrame(waiting);
  };
}

function useHeld(pointed: string | undefined): string | undefined {
  const [held, setHeld] = useState<string>();
  useEffect(() => {
    if (pointed !== undefined) {
      setHeld(pointed);
      return undefined;
    }
    return afterFrames(HELD_FRAMES, () => {
      setHeld(undefined);
    });
  }, [pointed]);
  return held;
}

function useSecondPicture(
  runtime: TextRuntime | undefined,
  sourceId: SourceId,
  held: string | undefined,
): boolean {
  const open = held !== undefined;
  useEffect(() => {
    if (held !== undefined) {
      runtime?.previewText({ sourceId, font: fontOf(held) });
    }
  }, [runtime, sourceId, held]);
  useEffect(() => {
    if (!open) return undefined;
    return () => runtime?.previewText(undefined);
  }, [runtime, sourceId, open]);
  return useStore(
    runtime?.statuses ?? NO_STATUSES,
    (statuses) =>
      statuses[TEXT_PREVIEW_SOURCE_ID as SourceId]?.readiness === 'ready',
  );
}

function useTried(
  held: string | undefined,
  chosen: string,
  drawn: boolean,
): boolean {
  const differs = held !== undefined && held !== chosen;
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (differs) setMoved(true);
    else if (held === undefined) setMoved(false);
  }, [differs, held]);
  return held !== undefined && drawn && (differs || moved);
}

export function useFontPreview(
  source: { id: SourceId; parameters: { font: TextFont } },
  runtime: TextRuntime | undefined,
): (value: string | undefined) => void {
  const session = useTrialRoom()?.session;
  const [pointed, setPointed] = useState<string>();
  const held = useHeld(pointed);
  const drawn = useSecondPicture(runtime, source.id, held);
  const shown = useTried(held, fontValue(source.parameters.font), drawn);
  useEffect(() => {
    if (!shown || !session) return undefined;
    session.setTrial({ edit: showTextPreview(source.id), modal: false });
    return () => {
      session.setTrial(undefined);
    };
  }, [shown, session, source.id]);
  return setPointed;
}
