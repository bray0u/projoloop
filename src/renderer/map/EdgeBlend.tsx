import type { ReactNode } from 'react';
import {
  BLEND_EDGES,
  BLEND_GAMMA_RANGE,
  BLEND_POWER_RANGE,
  BLEND_START_WIDTH,
  BLEND_WIDTH_PX_RANGE,
  defaultBlend,
  type BlendEdge,
} from '../../domain/edge-blend';
import {
  setBlendGamma,
  setBlendPower,
  setBlendWidth,
} from '../../domain/map-edits';
import type { ProjectStore } from '../../domain/project-store';
import type { OutputDestination } from '../../domain/projection';
import { text } from '../../domain/strings';
import { AddButton } from '../ui/AddButton';
import { ButtonGroup } from '../ui/ButtonGroup';
import { Hint } from '../ui/Hint';
import { CloseIcon } from '../ui/icons';
import { RegionHeading } from '../ui/RegionHeading';
import { NumberRow } from '../ui/SettingRow';
import { canAlign, Guarded, useMapGuard } from './map-guard';

type Commit = ProjectStore['commit'];

const nameOf = (edge: BlendEdge) => text(`map.blend.edge.${edge}`);

export function EdgeBlend({
  output,
  store,
}: {
  output: OutputDestination;
  store: ProjectStore;
}) {
  const guard = useMapGuard();
  const blend = output.blend ?? defaultBlend();
  const on = BLEND_EDGES.filter((edge) => blend[edge].widthPx > 0);
  const off = BLEND_EDGES.filter((edge) => blend[edge].widthPx === 0);
  const commit: Commit = (edit, gesture) => store.commit(edit, gesture);
  return (
    <Guarded allowed={canAlign(guard, output.id)}>
      <div className="map-blend">
        <RegionHeading level={4}>{text('map.blend')}</RegionHeading>
        {on.map((edge) => (
          <EdgeRows key={edge} edge={edge} {...{ output, commit }} />
        ))}
        {on.length > 0 && (
          <NumberRow
            label={text('map.blend.gamma')}
            value={blend.gamma}
            range={BLEND_GAMMA_RANGE}
            step={0.1}
            onCommit={(gamma, gesture) =>
              commit(setBlendGamma(output.id, gamma), gesture)
            }
          />
        )}
        {off.length > 0 && (
          <Off
            none={on.length === 0}
            edges={off}
            onAdd={(edge) =>
              commit(setBlendWidth(output.id, edge, BLEND_START_WIDTH))
            }
          />
        )}
      </div>
    </Guarded>
  );
}

function EdgeRows({
  edge,
  output,
  commit,
}: {
  edge: BlendEdge;
  output: OutputDestination;
  commit: Commit;
}) {
  const blend = output.blend ?? defaultBlend();
  const values = { edge: nameOf(edge).toLowerCase() };
  return (
    <div
      className="map-blend-edge"
      role="group"
      aria-label={text('map.blend.group', values)}
    >
      <RegionHeading level={5}>{nameOf(edge)}</RegionHeading>
      <NumberRow
        label={text('map.blend.width')}
        value={blend[edge].widthPx}
        range={{ ...BLEND_WIDTH_PX_RANGE, min: 1 }}
        whole
        actions={
          <ButtonGroup
            label={text('map.blend.remove', values)}
            items={[
              {
                label: text('map.blend.remove', values),
                icon: <CloseIcon />,
                onRun: () => commit(setBlendWidth(output.id, edge, 0)),
              },
            ]}
          />
        }
        onCommit={(width, gesture) =>
          commit(setBlendWidth(output.id, edge, width), gesture)
        }
      />
      <NumberRow
        label={text('map.blend.power')}
        value={blend[edge].power}
        range={BLEND_POWER_RANGE}
        step={0.1}
        onCommit={(power, gesture) =>
          commit(setBlendPower(output.id, edge, power), gesture)
        }
      />
    </div>
  );
}

function Off({
  none,
  edges,
  onAdd,
}: {
  none: boolean;
  edges: readonly BlendEdge[];
  onAdd: (edge: BlendEdge) => void;
}): ReactNode {
  return (
    <div className="map-blend-off">
      <Hint className="note">
        {text(none ? 'map.blend.none' : 'map.blend.off')}
      </Hint>
      <div className="map-adds">
        {edges.map((edge) => (
          <AddButton
            key={edge}
            under
            aria-label={text('map.blend.add.to', {
              edge: nameOf(edge).toLowerCase(),
            })}
            onClick={() => {
              onAdd(edge);
            }}
          >
            {text('map.blend.add', { edge: nameOf(edge) })}
          </AddButton>
        ))}
      </div>
    </div>
  );
}
