import { useEffect, useState } from 'react';
import type { CapturePick } from '../../domain/preflight';
import { text } from '../../domain/strings';
import { CameraSelect, useCameras } from '../scene/inspector/CameraSelect';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import type { Captures } from './services';

export function CameraPick({
  pick,
  runtime,
  onClose,
}: {
  pick: CapturePick;
  runtime: Captures['runtime'];
  onClose: () => void;
}) {
  const [paired, setPaired] = useState<string>();
  useEffect(() => {
    void runtime.cameraPairing(pick.sourceId).then(setPaired);
  }, [runtime, pick.sourceId]);
  const cameras = useCameras(paired);
  return (
    <Dialog
      title={text('diag.pick.camera', { layer: pick.layer })}
      className="camera-pick"
      small
      onClose={onClose}
    >
      <CameraSelect
        cameras={cameras}
        paired={paired}
        again
        onPick={(device) => {
          void runtime.pickCamera(pick.sourceId, device.deviceId, device.label);
          onClose();
        }}
      />
      <div className="dialog-actions">
        <Button onClick={onClose}>{text('diag.pick.cancel')}</Button>
      </div>
    </Dialog>
  );
}
