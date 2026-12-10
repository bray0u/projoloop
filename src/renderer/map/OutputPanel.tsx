import { useId, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  deleteOutput,
  duplicateOutput,
  renameOutput,
  setKeepShape,
  setRenderSize,
} from '../../domain/map-edits';
import type { ProjectStore } from '../../domain/project-store';
import {
  RENDER_MIN,
  type MappingSurfaceId,
  type OutputDestination,
  type OutputDestinationId,
  type OutputMaskId,
  type Size,
} from '../../domain/projection';
import {
  NO_DISPLAY,
  ratioOf,
  renderLimitOf,
  renderSizeOf,
  resizedRender,
  savedRender,
  shapeOf,
} from '../../domain/scene-extents';
import { text } from '../../domain/strings';
import { useDeleteConfirmation } from '../app/DeleteConfirmation';
import { nameFormat } from '../ui/field-formats';
import { displayOption } from '../output/labels';
import type { ProjectionRuntime } from '../output/projection-runtime';
import { ButtonGroup } from '../ui/ButtonGroup';
import { PanelHead, type HeadMenu } from '../ui/PanelHead';
import { DeleteIcon, DuplicateIcon, LinkIcon } from '../ui/icons';
import { Select } from '../ui/Select';
import { ValueField } from '../ui/ValueField';
import { RowScope } from '../ui/setting-reset';
import { NumberRow } from '../ui/SettingRow';
import { canAlign, Guarded, useImpact, useMapGuard } from './map-guard';
import { masksOf, surfacesOf, type MapSelection } from './map-model';
import { RegionHeading } from '../ui/RegionHeading';
import { Hint } from '../ui/Hint';
import { EdgeBlend } from './EdgeBlend';

export interface OutputPanelProps {
  output: OutputDestination;
  store: ProjectStore;
  runtime: ProjectionRuntime;
  newId: () => string;
  onSelect: (selection: MapSelection) => void;
  onRemoved: () => void;
}

export function OutputPanel(props: OutputPanelProps) {
  const { output, store, runtime } = props;
  const arrangement = useStore(
    store,
    (state) => state.project.projectionArrangement,
  );
  const guard = useMapGuard();
  const display = useStore(runtime, (state) => state.assignments[output.id]);
  const menu = useOutputMenu(props);
  return (
    <section className="map-block">
      {menu.dialog}
      <PanelHead title={output.name} menu={menu.head} />
      {surfacesOf(arrangement, output.id).length === 0 && (
        <Hint className="note">{text('map.output.empty')}</Hint>
      )}
      <Guarded allowed={!guard.onAir}>
        <ValueField
          label={text('map.output.name')}
          value={output.name}
          format={nameFormat}
          problem={text('field.name')}
          onCommit={(name) => store.commit(renameOutput(output.id, name))}
        />
      </Guarded>
      <DisplayChoice
        output={output}
        runtime={runtime}
        outputs={arrangement.outputDestinations}
      />
      <RenderSize
        output={output}
        store={store}
        display={display && { width: display.width, height: display.height }}
      />
      <EdgeBlend output={output} store={store} />
    </section>
  );
}

function useOutputMenu({
  output,
  store,
  newId,
  onSelect,
  onRemoved,
}: OutputPanelProps): { dialog: ReactNode; head: HeadMenu } {
  const guard = useMapGuard();
  const unavailable = guard.onAir ? text('map.offair.only') : undefined;
  const confirmation = useDeleteConfirmation(store);
  return {
    dialog: confirmation.dialog,
    head: {
      label: text('map.output.actions', { output: output.name }),
      items: [
        {
          label: text('map.output.duplicate'),
          icon: <DuplicateIcon />,
          unavailable,
          onRun: () => {
            const id = newId() as OutputDestinationId;
            const surfaces = surfacesOf(
              store.getState().project.projectionArrangement,
              output.id,
            ).map(() => newId() as MappingSurfaceId);
            const masks = masksOf(
              store.getState().project.projectionArrangement,
              output.id,
            ).map(() => newId() as OutputMaskId);
            if (
              store.commit(duplicateOutput(output.id, id, surfaces, masks)).ok
            ) {
              const [first] = surfaces;
              onSelect(
                first
                  ? { kind: 'surface', id: first, outputId: id }
                  : { kind: 'output', id },
              );
            }
          },
        },
        {
          label: text('map.output.delete'),
          icon: <DeleteIcon />,
          danger: true,
          unavailable,
          ...confirmation.deletion({
            doomed: { kind: 'output', id: output.id },
            title: text('delete.title', { name: output.name }),
            confirm: text('delete.confirm'),
            run: () => {
              store.commit(deleteOutput(output.id));
              onRemoved();
            },
          }),
        },
      ],
    },
  };
}

export function otherUser(
  outputs: readonly OutputDestination[],
  assignments: Readonly<Record<string, { displayId: string }>>,
  outputId: string,
  displayId: string,
): OutputDestination | undefined {
  return outputs.find(
    (other) =>
      other.id !== outputId && assignments[other.id]?.displayId === displayId,
  );
}

function DisplayChoice({
  output,
  runtime,
  outputs,
}: {
  output: OutputDestination;
  runtime: ProjectionRuntime;
  outputs: readonly OutputDestination[];
}) {
  const displays = useStore(runtime, (state) => state.displays);
  const assignments = useStore(runtime, (state) => state.assignments);
  const assigned = assignments[output.id];
  const id = useId();
  const guard = useMapGuard();
  const impact = useImpact();
  const listed = displays.some((display) => display.id === assigned?.displayId);
  const values = { output: output.name };
  return (
    <div className="field">
      {impact.dialog}
      <label htmlFor={id}>{text('map.display')}</label>
      <Select
        id={id}
        value={assigned?.displayId ?? ''}
        disabled={!canAlign(guard, output.id)}
        first={{ name: text('map.display.none') }}
        choices={[
          ...(assigned && !listed
            ? [
                {
                  value: assigned.displayId,
                  name: text('connection.missing', { name: assigned.label }),
                  disabled: true,
                },
              ]
            : []),
          ...displays.map((display) => {
            const other = otherUser(
              outputs,
              assignments,
              output.id,
              display.id,
            );
            return {
              value: display.id,
              name: displayOption(display, other?.name),
              disabled: !!other,
            };
          }),
        ]}
        onChange={(chosen) => {
          const display = displays.find((entry) => entry.id === chosen);
          impact.ask({
            title: text('map.impact.display.title', values),
            body: text('map.impact.display.body', values),
            confirm: text('map.impact.display.confirm'),
            run: () => {
              void runtime.assign(output.id, display ?? null);
            },
          });
        }}
      />
    </div>
  );
}

function RenderSize({
  output,
  store,
  display,
}: {
  output: OutputDestination;
  store: ProjectStore;
  display: Size | undefined;
}) {
  const guard = useMapGuard();
  const size = renderSizeOf(output, display);
  const limit = renderLimitOf(display);
  const own = display ?? NO_DISPLAY;
  const commit = (side: keyof Size, value: number, gesture?: object) =>
    store.commit(
      setRenderSize(
        output.id,
        savedRender(
          resizedRender(size, side, value, {
            keepShape: output.keepShape,
            display,
          }),
          display,
        ),
      ),
      gesture,
    );
  const row = (side: keyof Size) => (
    <RowScope
      value={{
        owner: output.id,
        key: `render.${side}`,
        reset: {
          edited: size[side] !== own[side],
          reset: () => commit(side, own[side]),
        },
      }}
    >
      <NumberRow
        label={text(`map.render.${side}`)}
        value={size[side]}
        range={{ min: RENDER_MIN, max: limit[side] }}
        whole
        onCommit={(value, gesture) => commit(side, value, gesture)}
      />
    </RowScope>
  );
  return (
    <Guarded allowed={!guard.onAir}>
      <div className="map-render">
        <div className="map-corners-head">
          <RegionHeading level={4}>{text('map.render')}</RegionHeading>
          <ButtonGroup
            label={text('map.render')}
            items={[
              {
                label: text('map.render.shape', {
                  ratio: ratioOf(shapeOf(display)),
                }),
                icon: <LinkIcon />,
                pressed: output.keepShape,
                onRun: () => {
                  store.commit(setKeepShape(output.id, !output.keepShape));
                },
              },
            ]}
          />
        </div>
        {row('width')}
        {row('height')}
      </div>
    </Guarded>
  );
}
