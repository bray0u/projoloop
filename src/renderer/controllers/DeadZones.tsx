import type { Controller } from '../../domain/definitions/controls';
import {
  deadZoneOf,
  MAX_DEAD_ZONE,
  setDeadZone,
  type ZonedControl,
} from '../../domain/dead-zones';
import type { ProjectStore } from '../../domain/project-store';
import { text, type StringId } from '../../domain/strings';
import { NumberRow } from '../ui/SettingRow';
import { Hint } from '../ui/Hint';

type Zoned = readonly [ZonedControl, ...ZonedControl[]];

const STANDARD = [
  {
    name: 'controller.deadzone.left-stick',
    controls: [
      { type: 'axis', index: 0 },
      { type: 'axis', index: 1 },
    ],
  },
  {
    name: 'controller.deadzone.right-stick',
    controls: [
      { type: 'axis', index: 2 },
      { type: 'axis', index: 3 },
    ],
  },
  {
    name: 'controller.deadzone.left-trigger',
    controls: [{ type: 'button', index: 6 }],
  },
  {
    name: 'controller.deadzone.right-trigger',
    controls: [{ type: 'button', index: 7 }],
  },
] as const satisfies readonly { name: StringId; controls: Zoned }[];

export function zoneRows(
  standard: boolean,
  axes: readonly number[],
): { name: string; controls: Zoned }[] {
  if (standard) {
    return STANDARD.map(({ name, controls }) => ({
      name: text(name),
      controls,
    }));
  }
  return axes.map((index) => ({
    name: text('controller.deadzone.axis', { number: String(index + 1) }),
    controls: [{ type: 'axis', index }],
  }));
}

export function DeadZones({
  store,
  controller,
  standard,
  axes,
}: {
  store: ProjectStore;
  controller: Controller;
  standard: boolean;
  axes: readonly number[];
}) {
  const rows = zoneRows(standard, axes);
  return (
    <section className="dead-zones" aria-label={text('controller.deadzones')}>
      {rows.length === 0 && <Hint>{text('controller.deadzones.none')}</Hint>}
      {rows.map(({ name, controls }) => (
        <NumberRow
          key={name}
          label={text('controller.deadzone', { control: name })}
          value={deadZoneOf(controller, controls[0])}
          range={{ min: 0, max: MAX_DEAD_ZONE }}
          scale={100}
          whole
          problem={text('controller.deadzone.problem')}
          onCommit={(zone, gesture) =>
            store.commit(setDeadZone(controller.id, controls, zone), gesture)
          }
        />
      ))}
    </section>
  );
}
