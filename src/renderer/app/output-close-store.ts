import { createContext, useContext } from 'react';
import type { OutputCloseApi } from '../../domain/bridge';
import {
  OUTPUTS_CLOSABLE_DEFAULT,
  refusesClose,
} from '../../domain/output-close';
import { createKeptStore, type KeptStore } from './kept-store';

export type OutputCloseStore = KeptStore<boolean>;

export function createOutputCloseStore(api?: OutputCloseApi): OutputCloseStore {
  return createKeptStore(
    OUTPUTS_CLOSABLE_DEFAULT,
    api && {
      load: () => api.outputsClosable(),
      save: (on) => api.saveOutputsClosable(on),
    },
  );
}

export function closeRefuser(
  run: { getState(): { onAir: boolean } } | undefined,
  closable: Pick<OutputCloseStore, 'getState'>,
): () => boolean {
  return () =>
    refusesClose(run?.getState().onAir ?? false, closable.getState());
}

const OutputCloseContext = createContext<OutputCloseStore | undefined>(
  undefined,
);

export const OutputCloseProvider = OutputCloseContext.Provider;

const FALLBACK = createOutputCloseStore();

export function useOutputCloseStore(): OutputCloseStore {
  return useContext(OutputCloseContext) ?? FALLBACK;
}
