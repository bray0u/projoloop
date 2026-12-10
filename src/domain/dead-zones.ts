import type { Edit } from './edits';
import type { Control, ControllerId, Controller } from './definitions/controls';

export const DEFAULT_DEAD_ZONE = { axis: 0.15, button: 0.05 } as const;

export const MAX_DEAD_ZONE = 0.5;

export type ZonedControl = Extract<Control, { type: 'axis' | 'button' }>;

export function deadZoneOf(
  controller: Pick<Controller, 'deadZones'> | undefined,
  control: ZonedControl,
): number {
  const saved = controller?.deadZones.find(
    (entry) => entry.type === control.type && entry.index === control.index,
  );
  return saved?.zone ?? DEFAULT_DEAD_ZONE[control.type];
}

export function setDeadZone(
  id: ControllerId,
  controls: readonly ZonedControl[],
  zone: number,
): Edit {
  return {
    label: 'controller.deadzone',
    change(project) {
      const controller = project.controllers.find((entry) => entry.id === id);
      if (!controller) return;
      const others = controller.deadZones.filter(
        (entry) =>
          !controls.some(
            (control) =>
              control.type === entry.type && control.index === entry.index,
          ),
      );
      controller.deadZones = [
        ...others,
        ...controls.map((control) => ({ ...control, zone })),
      ];
    },
  };
}
