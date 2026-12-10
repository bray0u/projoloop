import {
  deleteMask,
  renameMask,
  setMaskFeather,
  setMaskInvert,
} from '../../domain/map-edits';
import type { ProjectStore } from '../../domain/project-store';
import {
  FEATHER_PX_RANGE,
  type OutputDestination,
  type OutputMask,
} from '../../domain/projection';
import { isShapeValid } from '../../domain/shape';
import { text } from '../../domain/strings';
import { nameFormat } from '../ui/field-formats';
import { DeleteIcon } from '../ui/icons';
import { PanelHead } from '../ui/PanelHead';
import { NumberRow, SwitchRow } from '../ui/SettingRow';
import { ValueField } from '../ui/ValueField';
import { canAlign, Guarded, useMapGuard } from './map-guard';
import { Hint } from '../ui/Hint';

export interface MaskPanelProps {
  mask: OutputMask;
  output: OutputDestination;
  store: ProjectStore;
  onRemoved: () => void;
}

export function MaskPanel({ mask, output, store, onRemoved }: MaskPanelProps) {
  const guard = useMapGuard();
  return (
    <section className="map-block">
      <PanelHead
        title={text('map.mask.title', { mask: mask.name, output: output.name })}
        menu={{
          label: text('map.mask.actions', { mask: mask.name }),
          items: [
            {
              label: text('map.mask.delete'),
              icon: <DeleteIcon />,
              danger: true,
              unavailable: guard.onAir ? text('map.offair.only') : undefined,
              onRun: () => {
                store.commit(deleteMask(mask.id));
                onRemoved();
              },
            },
          ],
        }}
      />
      <Guarded allowed={!guard.onAir}>
        <ValueField
          label={text('map.mask.name')}
          value={mask.name}
          format={nameFormat}
          problem={text('field.name')}
          onCommit={(name) => store.commit(renameMask(mask.id, name))}
        />
      </Guarded>
      <Guarded allowed={canAlign(guard, output.id)}>
        <NumberRow
          label={text('map.mask.feather')}
          value={mask.featherPx}
          range={FEATHER_PX_RANGE}
          whole
          onCommit={(feather, gesture) =>
            store.commit(setMaskFeather(mask.id, feather), gesture)
          }
        />
        <SwitchRow
          label={text('map.mask.invert')}
          checked={mask.invert}
          onChange={(invert) => {
            store.commit(setMaskInvert(mask.id, invert));
          }}
        />
      </Guarded>
      {isShapeValid(mask.points) ? (
        <Hint className="note shape-valid">
          <span aria-hidden="true">✓</span> {text('map.valid')}
        </Hint>
      ) : (
        <Hint className="note problem-text">{text('map.mask.invalid')}</Hint>
      )}
    </section>
  );
}
