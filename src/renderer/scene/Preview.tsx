import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type { RenderSnapshot } from '../../domain/render-snapshot';
import {
  NOTHING_DRAWN,
  type PreviewStatus,
  type RenderClient,
} from '../render-client';
import { text } from '../../domain/strings';
import { fit, useBox } from '../ui/fit-box';
import { useWorkerCanvas } from '../worker-canvas';

function statusMessage(
  status: PreviewStatus,
): { title: string; detail?: string } | undefined {
  switch (status.state) {
    case 'ready':
      return undefined;
    case 'checking':
      return { title: text('preview.checking') };
    case 'unavailable':
      return {
        title: text('preview.unavailable'),
        detail: text('preview.unavailable.detail'),
      };
    case 'failed':
      return { title: text('preview.failed'), detail: status.detail };
  }
}

export interface PreviewProps {
  sceneName: string;
  snapshot: RenderSnapshot;
  client: RenderClient;
  plain?: boolean;
  cover?: string | undefined;
}

export function Preview({
  sceneName,
  snapshot,
  client,
  plain = false,
  cover,
}: PreviewProps) {
  const canvasRef = useWorkerCanvas(client);
  const area = useBox<HTMLElement>();
  const [status, setStatus] = useState<PreviewStatus>({ state: 'checking' });
  const drawn = useStore(client.drawn ?? NOTHING_DRAWN);

  useEffect(() => client.onStatus(setStatus), [client]);

  const message = statusMessage(status);
  const { width, height } = snapshot.extent;
  const shown = fit(area.box, width / height);
  const size = {
    width: `${String(shown.width)}px`,
    height: `${String(shown.height)}px`,
  };
  return (
    <section className={plain ? 'preview' : 'preview module'} ref={area.ref}>
      <canvas
        ref={canvasRef}
        className="preview-canvas"
        style={size}
        role="img"
        aria-label={text('preview.label', { scene: sceneName })}
        data-drawn={drawn}
      />
      {cover !== undefined && (
        <img
          className="preview-canvas preview-cover"
          style={size}
          src={cover}
          alt=""
        />
      )}
      {message && (
        <div className="preview-status" role="status">
          <strong>{message.title}</strong>
          {message.detail !== undefined && <p>{message.detail}</p>}
        </div>
      )}
    </section>
  );
}
