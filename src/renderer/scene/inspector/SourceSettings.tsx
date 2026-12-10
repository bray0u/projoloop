import {
  GRADIENT_ANGLE_RANGE,
  GRADIENT_RADIUS_RANGE,
  GRADIENT_REPEATS,
  GRADIENT_TYPES,
  defaultGradientParameters,
  gradientUses,
} from '../../../domain/definitions/gradient';
import { defaultSolidColorParameters } from '../../../domain/definitions/solid-color';
import { OrderedRows, type OrderRow } from './row-order';
import {
  setGradientParameter,
  setSolidAlpha,
  setSolidColor,
} from '../../../domain/edits';
import type { Source } from '../../../domain/project';
import type { Edit } from '../../../domain/edits';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { UNIT_RANGE } from '../../../domain/values';
import { SelectField } from '../../ui/SelectField';
import { ReactiveField } from './Reactions';
import { SOLID_COLOR_KEY } from '../../../domain/colors';
import { ColorRow } from '../../color/ColorSetting';
import { GradientStops } from '../../color/GradientStops';
import { ShaderSettings } from './ShaderSettings';
import { TextSettings } from './TextSettings';
import type { TextRuntime } from './use-font-preview';

type GradientSource = Extract<Source, { definitionId: 'generated.gradient' }>;
type SolidColorSource = Extract<
  Source,
  { definitionId: 'generated.solid-color' }
>;

function GradientSettings({
  source,
  store,
}: {
  source: GradientSource;
  store: ProjectStore;
}) {
  const { type, angle, center, radius, repeat } = source.parameters;
  const [centerX, centerY] = center;
  const fallback = defaultGradientParameters();
  const facts = (key: string, value: unknown, given: unknown, reset: Edit) => ({
    owner: source.id,
    key,
    value,
    fallback: given,
    reset: () => {
      store.commit(reset);
    },
  });
  const rows: OrderRow[] = [
    {
      id: 'type',
      facts: facts(
        'type',
        type,
        fallback.type,
        setGradientParameter(source.id, 'type', fallback.type),
      ),
      node: (
        <SelectField
          label={text('gradient.type')}
          value={type}
          choices={GRADIENT_TYPES}
          name={(choice) => text(`gradient.type.${choice}`)}
          onChange={(choice) => {
            store.commit(setGradientParameter(source.id, 'type', choice));
          }}
        />
      ),
    },
  ];
  if (gradientUses(type, 'angle')) {
    rows.push({
      id: 'angle',
      facts: facts(
        'angle',
        angle,
        fallback.angle,
        setGradientParameter(source.id, 'angle', fallback.angle),
      ),
      node: (
        <ReactiveField
          setting="angle"
          label={text('gradient.angle')}
          value={angle}
          range={GRADIENT_ANGLE_RANGE}
          onCommit={(value, gesture) =>
            store.commit(
              setGradientParameter(source.id, 'angle', value),
              gesture,
            )
          }
        />
      ),
    });
  }
  if (gradientUses(type, 'center')) {
    rows.push(
      {
        id: 'center-x',
        facts: facts(
          'center-x',
          centerX,
          fallback.center[0],
          setGradientParameter(source.id, 'center', [
            fallback.center[0],
            centerY,
          ]),
        ),
        node: (
          <ReactiveField
            setting="center-x"
            label={text('gradient.center.x')}
            value={centerX}
            range={UNIT_RANGE}
            onCommit={(x, gesture) =>
              store.commit(
                setGradientParameter(source.id, 'center', [x, centerY]),
                gesture,
              )
            }
          />
        ),
      },
      {
        id: 'center-y',
        facts: facts(
          'center-y',
          centerY,
          fallback.center[1],
          setGradientParameter(source.id, 'center', [
            centerX,
            fallback.center[1],
          ]),
        ),
        node: (
          <ReactiveField
            setting="center-y"
            label={text('gradient.center.y')}
            value={centerY}
            range={UNIT_RANGE}
            onCommit={(y, gesture) =>
              store.commit(
                setGradientParameter(source.id, 'center', [centerX, y]),
                gesture,
              )
            }
          />
        ),
      },
    );
  }
  if (gradientUses(type, 'radius')) {
    rows.push({
      id: 'radius',
      facts: facts(
        'radius',
        radius,
        fallback.radius,
        setGradientParameter(source.id, 'radius', fallback.radius),
      ),
      node: (
        <ReactiveField
          setting="radius"
          label={text('gradient.radius')}
          value={radius}
          range={GRADIENT_RADIUS_RANGE}
          onCommit={(value, gesture) =>
            store.commit(
              setGradientParameter(source.id, 'radius', value),
              gesture,
            )
          }
        />
      ),
    });
  }
  rows.push({
    id: 'repeat',
    facts: facts(
      'repeat',
      repeat,
      fallback.repeat,
      setGradientParameter(source.id, 'repeat', fallback.repeat),
    ),
    node: (
      <SelectField
        label={text('gradient.repeat')}
        value={repeat}
        choices={GRADIENT_REPEATS}
        name={(choice) => text(`gradient.repeat.${choice}`)}
        onChange={(choice) => {
          store.commit(setGradientParameter(source.id, 'repeat', choice));
        }}
      />
    ),
  });
  return (
    <>
      <OrderedRows rows={rows} />
      <GradientStops key={source.id} source={source} store={store} />
    </>
  );
}

function SolidColorSettings({
  source,
  store,
}: {
  source: SolidColorSource;
  store: ProjectStore;
}) {
  const { color } = source.parameters;
  const [r, g, b, a] = defaultSolidColorParameters().color;
  return (
    <OrderedRows
      rows={[
        {
          id: 'color',
          facts: {
            owner: source.id,
            key: SOLID_COLOR_KEY,
            value: color.slice(0, 3),
            fallback: [r, g, b],
            reset: () => {
              store.commit(setSolidColor(source.id, [r, g, b]));
            },
          },
          node: (
            <ColorRow
              label={text('solid.color')}
              color={color}
              setting={{ owner: source.id, key: SOLID_COLOR_KEY }}
              onCommit={(rgb, gesture) =>
                store.commit(setSolidColor(source.id, rgb), gesture)
              }
            />
          ),
        },
        {
          id: 'alpha',
          facts: {
            owner: source.id,
            key: 'alpha',
            value: color[3],
            fallback: a,
            reset: () => {
              store.commit(setSolidAlpha(source.id, a));
            },
          },
          node: (
            <ReactiveField
              setting="alpha"
              label={text('solid.alpha')}
              value={color[3]}
              range={UNIT_RANGE}
              scale={100}
              onCommit={(value, gesture) =>
                store.commit(setSolidAlpha(source.id, value), gesture)
              }
            />
          ),
        },
      ]}
    />
  );
}

export function SourceSettings({
  source,
  store,
  runtime,
}: {
  source: Source;
  store: ProjectStore;
  runtime?: TextRuntime | undefined;
}) {
  switch (source.definitionId) {
    case 'generated.text':
      return <TextSettings source={source} store={store} runtime={runtime} />;
    case 'generated.shader':
      return <ShaderSettings source={source} store={store} />;
    case 'generated.gradient':
      return <GradientSettings source={source} store={store} />;
    case 'generated.solid-color':
      return <SolidColorSettings source={source} store={store} />;
    default:
      return null;
  }
}
