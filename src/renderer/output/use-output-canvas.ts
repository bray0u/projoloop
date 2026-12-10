import { useMemo } from 'react';
import type { RenderClient } from '../render-client';
import { useWorkerCanvas } from '../worker-canvas';

export function useOutputCanvas(client: RenderClient, outputId: string) {
  const target = useMemo(
    () => ({ kind: 'output' as const, destinationId: outputId, monitor: true }),
    [outputId],
  );
  return useWorkerCanvas(client, target);
}
