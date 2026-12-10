import { dropLostClips } from './arrangements';
import type { Draft } from 'immer';
import { dropLostBindings } from './delete-losses';
import { defaultBlend, type BlendEdge, type EdgeBlend } from './edge-blend';
import { uniqueName, type Edit, type EditLabel } from './edits';
import { dropLostPlaces } from './stage';
import type { Project } from './project';
import {
  fullFrame,
  type Corners,
  type MappingSurface,
  type MappingSurfaceId,
  type Mesh,
  type OutputDestinationId,
  type OutputMask,
  type OutputMaskId,
  type Point,
  type Size,
} from './projection';

type Arrangement = Draft<Project['projectionArrangement']>;

const copyPoints = (points: readonly Point[]): Point[] =>
  points.map(([x, y]): Point => [x, y]);

const copyBlend = (blend: EdgeBlend): EdgeBlend => ({
  gamma: blend.gamma,
  left: { ...blend.left },
  right: { ...blend.right },
  top: { ...blend.top },
  bottom: { ...blend.bottom },
});

function nextName(base: string, names: readonly string[]): string {
  return uniqueName(`${base} ${String(names.length + 1)}`, names);
}

function newSurface(
  arrangement: Arrangement,
  id: MappingSurfaceId,
  outputDestinationId: OutputDestinationId,
): MappingSurface {
  return {
    id,
    name: nextName(
      'Surface',
      arrangement.mappingSurfaces.map((surface) => surface.name),
    ),
    outputDestinationId,
    corners: fullFrame(),
    scene: null,
    opacity: 1,
  };
}

function onArrangement(
  label: EditLabel,
  change: (arrangement: Arrangement) => void,
): Edit {
  return {
    label,
    change(project) {
      change(project.projectionArrangement);
    },
  };
}

function onItemOf<List extends 'mappingSurfaces' | 'outputMasks'>(list: List) {
  return (
    label: EditLabel,
    id: string,
    change: (item: Arrangement[List][number]) => void,
  ): Edit =>
    onArrangement(label, (arrangement) => {
      const items: readonly Arrangement[List][number][] = arrangement[list];
      const item = items.find((candidate) => candidate.id === id);
      if (item) change(item);
    });
}

const onSurface = onItemOf('mappingSurfaces');

export function addOutput(
  id: OutputDestinationId,
  surfaceId: MappingSurfaceId,
): Edit {
  return onArrangement('output.add', (arrangement) => {
    arrangement.outputDestinations.push({
      id,
      name: nextName(
        'Output',
        arrangement.outputDestinations.map((output) => output.name),
      ),
      keepShape: true,
    });
    arrangement.mappingSurfaces.push(newSurface(arrangement, surfaceId, id));
  });
}

export function renameOutput(id: OutputDestinationId, name: string): Edit {
  return onArrangement('output.name', (arrangement) => {
    const output = arrangement.outputDestinations.find(
      (candidate) => candidate.id === id,
    );
    if (output) output.name = name;
  });
}

export function deleteOutput(id: OutputDestinationId): Edit {
  return {
    label: 'output.delete',
    change(project) {
      dropLostBindings(project, { kind: 'output', id });
      const arrangement = project.projectionArrangement;
      const gone = arrangement.mappingSurfaces
        .filter((surface) => surface.outputDestinationId === id)
        .map((surface) => surface.id);
      dropLostClips(project, { kind: 'surface', ids: gone });
      dropLostPlaces(project, gone);
      arrangement.outputDestinations = arrangement.outputDestinations.filter(
        (output) => output.id !== id,
      );
      arrangement.mappingSurfaces = arrangement.mappingSurfaces.filter(
        (surface) => surface.outputDestinationId !== id,
      );
      arrangement.outputMasks = arrangement.outputMasks.filter(
        (mask) => mask.outputDestinationId !== id,
      );
    },
  };
}

function surfaceCopy(
  arrangement: Arrangement,
  source: MappingSurface,
  id: MappingSurfaceId,
  outputDestinationId: OutputDestinationId,
  corners: Corners,
): MappingSurface {
  return {
    ...source,
    id,
    name: uniqueName(
      `${source.name} copy`,
      arrangement.mappingSurfaces.map((surface) => surface.name),
    ),
    outputDestinationId,
    corners,
  };
}

export function duplicateOutput(
  sourceId: OutputDestinationId,
  id: OutputDestinationId,
  surfaceIds: readonly MappingSurfaceId[],
  maskIds: readonly OutputMaskId[] = [],
): Edit {
  return onArrangement('output.duplicate', (arrangement) => {
    const source = arrangement.outputDestinations.find(
      (output) => output.id === sourceId,
    );
    const surfaces = arrangement.mappingSurfaces.filter(
      (surface) => surface.outputDestinationId === sourceId,
    );
    const copies = surfaces.flatMap((surface, index) => {
      const copyId = surfaceIds[index];
      return copyId === undefined ? [] : [{ surface, copyId }];
    });
    const masks = arrangement.outputMasks.filter(
      (mask) => mask.outputDestinationId === sourceId,
    );
    if (
      !source ||
      copies.length < surfaces.length ||
      maskIds.length < masks.length
    )
      return;
    arrangement.outputDestinations.push({
      ...source,
      ...(source.renderSize && { renderSize: { ...source.renderSize } }),
      ...(source.blend && { blend: copyBlend(source.blend) }),
      id,
      name: uniqueName(
        `${source.name} copy`,
        arrangement.outputDestinations.map((output) => output.name),
      ),
    });
    for (const { surface, copyId } of copies) {
      arrangement.mappingSurfaces.push(
        surfaceCopy(arrangement, surface, copyId, id, [
          ...surface.corners,
        ] as Corners),
      );
    }
    masks.forEach((mask, index) => {
      arrangement.outputMasks.push({
        ...mask,
        points: copyPoints(mask.points),
        id: maskIds[index] ?? mask.id,
        outputDestinationId: id,
      });
    });
  });
}

export function addSurface(
  outputId: OutputDestinationId,
  id: MappingSurfaceId,
): Edit {
  return onArrangement('surface.add', (arrangement) => {
    if (
      !arrangement.outputDestinations.some((output) => output.id === outputId)
    )
      return;
    arrangement.mappingSurfaces.push(newSurface(arrangement, id, outputId));
  });
}

function surfaceSetting<Key extends 'name' | 'scene' | 'opacity'>(
  label: EditLabel,
  key: Key,
) {
  return (id: MappingSurfaceId, value: MappingSurface[Key]): Edit =>
    onSurface(label, id, (surface) => {
      surface[key] = value;
    });
}

export const renameSurface = surfaceSetting('surface.name', 'name');

export function deleteSurface(id: MappingSurfaceId): Edit {
  return {
    label: 'surface.delete',
    change(project) {
      dropLostBindings(project, { kind: 'surface', id });
      dropLostClips(project, { kind: 'surface', ids: [id] });
      dropLostPlaces(project, [id]);
      const arrangement = project.projectionArrangement;
      arrangement.mappingSurfaces = arrangement.mappingSurfaces.filter(
        (surface) => surface.id !== id,
      );
    },
  };
}

export function duplicateSurface(
  sourceId: MappingSurfaceId,
  id: MappingSurfaceId,
  corners: Corners,
): Edit {
  return onArrangement('surface.duplicate', (arrangement) => {
    const source = arrangement.mappingSurfaces.find(
      (surface) => surface.id === sourceId,
    );
    if (!source) return;
    arrangement.mappingSurfaces.push(
      surfaceCopy(arrangement, source, id, source.outputDestinationId, corners),
    );
  });
}

export function setCorners(id: MappingSurfaceId, corners: Corners): Edit {
  return onSurface('surface.corners', id, (surface) => {
    surface.corners = corners;
  });
}

export function resetSurface(id: MappingSurfaceId): Edit {
  return onSurface('surface.reset', id, (surface) => {
    surface.corners = fullFrame();
    delete surface.mesh;
  });
}

export function setMesh(id: MappingSurfaceId, mesh: Mesh | undefined): Edit {
  return onSurface('surface.mesh', id, (surface) => {
    if (mesh) surface.mesh = { ...mesh, points: copyPoints(mesh.points) };
    else delete surface.mesh;
  });
}

export const setSurfaceScene = surfaceSetting('surface.scene', 'scene');

export const setSurfaceOpacity = surfaceSetting('surface.opacity', 'opacity');

function onOutput(
  label: EditLabel,
  id: OutputDestinationId,
  change: (
    output: Draft<
      Project['projectionArrangement']['outputDestinations'][number]
    >,
  ) => void,
): Edit {
  return onArrangement(label, (arrangement) => {
    const output = arrangement.outputDestinations.find(
      (candidate) => candidate.id === id,
    );
    if (output) change(output);
  });
}

export function setRenderSize(
  id: OutputDestinationId,
  size: Size | undefined,
): Edit {
  return onOutput('output.render.size', id, (output) => {
    if (size) output.renderSize = { width: size.width, height: size.height };
    else delete output.renderSize;
  });
}

export function setKeepShape(id: OutputDestinationId, on: boolean): Edit {
  return onOutput('output.render.shape', id, (output) => {
    output.keepShape = on;
  });
}

function onBlend(
  id: OutputDestinationId,
  change: (blend: Draft<EdgeBlend>) => void,
): Edit {
  return onOutput('output.blend', id, (output) => {
    output.blend ??= defaultBlend();
    change(output.blend);
  });
}

function edgeSetting(key: 'widthPx' | 'power') {
  return (id: OutputDestinationId, edge: BlendEdge, value: number): Edit =>
    onBlend(id, (blend) => {
      blend[edge][key] = value;
    });
}

export const setBlendWidth = edgeSetting('widthPx');

export const setBlendPower = edgeSetting('power');

export function setBlendGamma(id: OutputDestinationId, gamma: number): Edit {
  return onBlend(id, (blend) => {
    blend.gamma = gamma;
  });
}

export function setSurfaceShape(
  id: MappingSurfaceId,
  squareShape: readonly Point[] | undefined,
): Edit {
  return onSurface('surface.shape', id, (surface) => {
    if (squareShape) surface.shape = copyPoints(squareShape);
    else delete surface.shape;
  });
}

export function addMask(
  outputId: OutputDestinationId,
  id: OutputMaskId,
  points: readonly Point[],
): Edit {
  return onArrangement('outputMask.add', (arrangement) => {
    if (
      !arrangement.outputDestinations.some((output) => output.id === outputId)
    )
      return;
    arrangement.outputMasks.push({
      id,
      name: nextName(
        'Mask',
        arrangement.outputMasks.map((mask) => mask.name),
      ),
      outputDestinationId: outputId,
      points: copyPoints(points),
      featherPx: 0,
      invert: false,
    });
  });
}

const onMask = onItemOf('outputMasks');

function maskSetting<Key extends 'name' | 'featherPx' | 'invert'>(
  label: EditLabel,
  key: Key,
) {
  return (id: OutputMaskId, value: OutputMask[Key]): Edit =>
    onMask(label, id, (mask) => {
      mask[key] = value;
    });
}

export const renameMask = maskSetting('outputMask.name', 'name');

export function setMaskPoints(
  id: OutputMaskId,
  points: readonly Point[],
): Edit {
  return onMask('outputMask.points', id, (mask) => {
    mask.points = copyPoints(points);
  });
}

export const setMaskFeather = maskSetting('outputMask.feather', 'featherPx');

export const setMaskInvert = maskSetting('outputMask.invert', 'invert');

export function deleteMask(id: OutputMaskId): Edit {
  return onArrangement('outputMask.delete', (arrangement) => {
    arrangement.outputMasks = arrangement.outputMasks.filter(
      (mask) => mask.id !== id,
    );
  });
}
