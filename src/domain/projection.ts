import { z } from 'zod';
import { edgeBlendSchema } from './edge-blend';
import { numberIn, UNIT_RANGE } from './values';

const outputDestinationIdSchema = z.uuid().brand<'OutputDestinationId'>();
const mappingSurfaceIdSchema = z.uuid().brand<'MappingSurfaceId'>();
const outputMaskIdSchema = z.uuid().brand<'OutputMaskId'>();
export type OutputDestinationId = z.infer<typeof outputDestinationIdSchema>;
export type MappingSurfaceId = z.infer<typeof mappingSurfaceIdSchema>;
export type OutputMaskId = z.infer<typeof outputMaskIdSchema>;

export const CORNER_RANGE = { min: -4, max: 5 } as const;
const coordinate = numberIn(CORNER_RANGE);
const pointSchema = z.tuple([coordinate, coordinate]);
export type Point = z.infer<typeof pointSchema>;

export const cornersSchema = z.tuple([
  pointSchema,
  pointSchema,
  pointSchema,
  pointSchema,
]);
export type Corners = z.infer<typeof cornersSchema>;

export const CORNER_NAMES = [
  'top-left',
  'top-right',
  'bottom-right',
  'bottom-left',
] as const;
export type CornerName = (typeof CORNER_NAMES)[number];

export function fullFrame(): Corners {
  return [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
}

const nameSchema = z.string().min(1);

const meshSide = z.int().min(1).max(8);

const meshSchema = z
  .strictObject({
    columns: meshSide,
    rows: meshSide,
    points: z.array(pointSchema),
  })
  .refine(
    ({ columns, rows, points }) =>
      points.length === (columns + 1) * (rows + 1) &&
      [
        [0, 0, 0],
        [columns, 1, 0],
        [(columns + 1) * (rows + 1) - 1, 1, 1],
        [(columns + 1) * rows, 0, 1],
      ].every(
        ([index, x, y]) =>
          points[index ?? 0]?.[0] === x && points[index ?? 0]?.[1] === y,
      ),
    {
      message:
        'A mesh has one point per grid crossing, its corners at the square’s corners.',
    },
  );
export type Mesh = z.infer<typeof meshSchema>;

export const SHAPE_POINTS = 32;

const shapeSchema = z.array(pointSchema).min(3).max(SHAPE_POINTS);
export type Shape = Point[];

export const FEATHER_PX_RANGE = { min: 0, max: 200 } as const;

const outputMaskSchema = z.strictObject({
  id: outputMaskIdSchema,
  name: z.string().min(1),
  outputDestinationId: outputDestinationIdSchema,
  points: shapeSchema,
  featherPx: z.int().min(FEATHER_PX_RANGE.min).max(FEATHER_PX_RANGE.max),
  invert: z.boolean(),
});
export type OutputMask = z.infer<typeof outputMaskSchema>;

export const RENDER_LIMIT = { width: 7680, height: 4320 } as const;

export const RENDER_MIN = 64;

export interface Size {
  width: number;
  height: number;
}

const renderSizeSchema = z.strictObject({
  width: z.int().min(RENDER_MIN).max(RENDER_LIMIT.width),
  height: z.int().min(RENDER_MIN).max(RENDER_LIMIT.height),
});

const outputDestinationSchema = z.strictObject({
  id: outputDestinationIdSchema,
  name: nameSchema,
  renderSize: renderSizeSchema.optional(),
  keepShape: z.boolean().default(true),
  blend: edgeBlendSchema.optional(),
});
export type OutputDestination = z.infer<typeof outputDestinationSchema>;

const mappingSurfaceSchema = z.strictObject({
  id: mappingSurfaceIdSchema,
  name: nameSchema,
  outputDestinationId: outputDestinationIdSchema,
  corners: cornersSchema,
  scene: z.uuid().nullable(),
  opacity: numberIn(UNIT_RANGE),
  mesh: meshSchema.optional(),
  shape: shapeSchema.optional(),
});
export type MappingSurface = z.infer<typeof mappingSurfaceSchema>;

export const projectionArrangementSchema = z.strictObject({
  outputDestinations: z.array(outputDestinationSchema),
  mappingSurfaces: z.array(mappingSurfaceSchema),
  outputMasks: z.array(outputMaskSchema).default([]),
});
export type ProjectionArrangement = z.infer<typeof projectionArrangementSchema>;

export function arrangementIds(arrangement: ProjectionArrangement): string[] {
  return [
    ...arrangement.outputDestinations.map((destination) => destination.id),
    ...arrangement.mappingSurfaces.map((surface) => surface.id),
    ...arrangement.outputMasks.map((mask) => mask.id),
  ];
}

export function arrangementProblems(
  arrangement: ProjectionArrangement,
  sceneIds: ReadonlySet<string>,
): string[] {
  const destinations = new Set<string>(
    arrangement.outputDestinations.map((destination) => destination.id),
  );
  const masks = arrangement.outputMasks.flatMap((mask) =>
    destinations.has(mask.outputDestinationId)
      ? []
      : [
          `Mask ${mask.name} belongs to an output destination the project does not have.`,
        ],
  );
  const surfaces = arrangement.mappingSurfaces.flatMap((surface) => [
    ...(destinations.has(surface.outputDestinationId)
      ? []
      : [
          `Mapping surface ${surface.name} belongs to an output destination the project does not have.`,
        ]),
    ...(surface.scene === null || sceneIds.has(surface.scene)
      ? []
      : [
          `Mapping surface ${surface.name} starts with a scene the project does not have.`,
        ]),
  ]);
  return [...surfaces, ...masks];
}

export function defaultArrangement(
  ids: { destination: string; surface: string },
  sceneId: string | undefined,
): unknown {
  return {
    outputDestinations: [
      { id: ids.destination, name: 'Output 1', keepShape: true },
    ],
    mappingSurfaces: [
      {
        id: ids.surface,
        name: 'Surface 1',
        outputDestinationId: ids.destination,
        corners: fullFrame(),
        scene: sceneId ?? null,
        opacity: 1,
      },
    ],
    outputMasks: [],
  };
}
