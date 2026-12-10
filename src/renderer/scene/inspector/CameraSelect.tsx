import { useEffect, useState } from 'react';
import { text } from '../../../domain/strings';
import { ListField } from '../../ui/SelectField';

export function useCameras(refresh: unknown): MediaDeviceInfo[] {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const devices =
      typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!devices) return undefined;
    const list = () => {
      void devices.enumerateDevices().then((all) => {
        setCameras(all.filter((device) => device.kind === 'videoinput'));
      });
    };
    list();
    devices.addEventListener('devicechange', list);
    return () => {
      devices.removeEventListener('devicechange', list);
    };
  }, [refresh]);
  return cameras;
}

function noneLine(paired: string | undefined, again: boolean) {
  const name = text('camera.device.none');
  if (!again) return { name };
  return paired === undefined ? { name, disabled: true } : undefined;
}

export function CameraSelect({
  cameras,
  paired,
  disabled = false,
  again = false,
  onPick,
}: {
  cameras: MediaDeviceInfo[];
  paired: string | undefined;
  disabled?: boolean;
  again?: boolean;
  onPick: (device: MediaDeviceInfo) => void;
}) {
  const listed = cameras.some((device) => device.deviceId === paired);
  return (
    <ListField
      label={text('camera.device')}
      value={paired ?? ''}
      disabled={disabled}
      first={noneLine(paired, again)}
      repick={again}
      choices={[
        ...(paired !== undefined && !listed
          ? [{ value: paired, name: text('camera.device.paired') }]
          : []),
        ...cameras
          .filter((device) => device.deviceId !== '')
          .map((device, index) => ({
            value: device.deviceId,
            name:
              device.label ||
              text('camera.device.unnamed', { number: String(index + 1) }),
          })),
      ]}
      onChange={(chosen) => {
        const device = cameras.find((entry) => entry.deviceId === chosen);
        if (device) onPick(device);
      }}
    />
  );
}
