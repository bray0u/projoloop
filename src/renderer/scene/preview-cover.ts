import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useStore } from 'zustand';
import type { Project } from '../../domain/project';
import { createTrialMemo } from '../../domain/trial';
import type { SessionStore } from '../app/session-store';
import type { RenderClient } from '../render-client';

const COVER_WIDTH = 960;

const FRAMES_AFTER = 3;

function afterFrames(frames: number, run: () => void): void {
  requestAnimationFrame(() => {
    if (frames <= 1) run();
    else afterFrames(frames - 1, run);
  });
}

type Kept = { picture: string | undefined };

function keepStill(
  client: Pick<RenderClient, 'still'>,
  previewKey: string,
  keep: Dispatch<SetStateAction<Kept | undefined>>,
): () => void {
  let live = true;
  let mine: Kept | undefined;
  void client
    .still(previewKey, COVER_WIDTH)
    .catch(() => undefined)
    .then((still) => {
      if (!live) return;
      mine = { picture: still && URL.createObjectURL(still) };
      keep(mine);
    });
  return () => {
    live = false;
    const gone = mine;
    if (!gone) return;
    afterFrames(FRAMES_AFTER, () => {
      if (gone.picture !== undefined) URL.revokeObjectURL(gone.picture);
      keep((now) => (now === gone ? undefined : now));
    });
  };
}

export function usePreviewCover(
  client: Pick<RenderClient, 'still'>,
  previewKey: string | undefined,
  open: boolean,
): { ready: boolean; picture: string | undefined } {
  const [taken, setTaken] = useState<Kept>();
  useEffect(
    () =>
      open && previewKey !== undefined
        ? keepStill(client, previewKey, setTaken)
        : undefined,
    [client, previewKey, open],
  );
  return { ready: !open || taken !== undefined, picture: taken?.picture };
}

export function useTriedProject(
  session: SessionStore,
  client: Pick<RenderClient, 'still'>,
  previewKey: string | undefined,
  project: Project,
): {
  tried: Project | undefined;
  cover: { ready: boolean; picture: string | undefined };
} {
  const trial = useStore(session, (state) => state.trial);
  const cover = usePreviewCover(client, previewKey, trial?.modal === true);
  const [memo] = useState(createTrialMemo);
  const tried = trial && cover.ready ? memo(project, trial.edit) : undefined;
  return { tried, cover };
}
