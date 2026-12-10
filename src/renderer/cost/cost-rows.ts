import type { Project, Scene, SceneId, SourceId } from '../../domain/project';
import { maskLabel } from '../../domain/masks';
import { previewKeys } from '../../domain/render-snapshot';
import { text } from '../../domain/strings';
import { effectName } from '../../effects';
import { scopedId } from '../../runtime/apply-offsets';
import type { DrawOwner } from '../../runtime/frame-cost';
import { partOf, type Part } from './cost-charts';
import {
  ownerKey,
  type CaptureResult,
  type CostLine,
  type Measured,
  type MediaCost,
  type Stat,
} from './cost-model';

export function msText(ms: number): string {
  return ms < 0.1
    ? text('cost.ms.small')
    : text('cost.ms', { ms: ms.toFixed(1) });
}

export function framesText(ms: number, budget: number): string {
  return text('cost.behind.frames', { frames: (ms / budget).toFixed(1) });
}

export function shareText(ms: number, budget: number): string {
  return text('cost.share', { share: String(Math.round((ms / budget) * 100)) });
}

export function measuredText(value: Measured, budget: number): string {
  if (value === 'unavailable') return text('cost.unavailable');
  if (value === 'idle') return text('cost.idle');
  if (value === 'late') return text('cost.late');
  return `${msText(value)} · ${shareText(value, budget)}`;
}

export const budgetHz = (budget: number) => String(Math.round(1000 / budget));

export function sceneDraws(sceneId: SceneId): (owner: DrawOwner) => boolean {
  const keys = previewKeys(sceneId);
  const renders: string[] = [sceneId, keys.live, keys.inspect];
  return (owner) => owner.part !== 'canvas' && renders.includes(owner.render);
}

export function sourceLabel(
  project: Pick<Project, 'scenes'>,
  sourceId: SourceId,
): string {
  const layer = project.scenes
    .flatMap((scene) => scene.layers)
    .find((entry) => entry.source.id === sourceId);
  return layer?.name ?? text('cost.line.gone');
}

interface Leaf {
  id: string;
  path: string[];
  of: readonly string[];
  timed: { stat: Stat; part: Part } | undefined;
  covered?: true;
}

type CoverOf = (render: string, layerId: string) => string | undefined;

export interface CostRow {
  id: string;
  level: number;
  name: string;
  stat: Stat | undefined;
  part: Part | undefined;
  of: readonly string[];
  covered?: true;
}

type Take = (
  owner: DrawOwner,
  path: string[],
  of?: readonly string[],
) => Leaf[];

const sourceName = (definitionId: string) =>
  text(`source.${definitionId}` as 'source.generated.gradient');

function chainLeaves(
  holder: { id: string; effects: Scene['effects'] },
  at: { key: string; sceneId: string; path: (name: string) => string[] },
  take: Take,
): Leaf[] {
  return holder.effects.flatMap((effect) => {
    const effectId = scopedId(effect.id, at) as typeof effect.id;
    const name = effectName(effect.definitionId);
    const of = [holder.id, effect.id];
    return [
      ...take({ part: 'effect', render: at.key, effectId }, at.path(name), of),
      ...effect.masks.flatMap((mask, index) =>
        take(
          { part: 'mask', render: at.key, owner: effectId, index },
          at.path(
            text('mask.of', {
              effect: name,
              mask: maskLabel(effect.masks, mask),
            }),
          ),
          of,
        ),
      ),
    ];
  });
}

function coveredLeaf(
  scene: Scene,
  at: { key: string; sceneId: string; layerId: string },
  coverOf: CoverOf,
): (Omit<Leaf, 'path' | 'of'> & { layer: string }) | undefined {
  const by = coverOf(at.key, at.layerId);
  const layer = scene.layers.find((entry) => scopedId(entry.id, at) === by);
  if (!layer) return undefined;
  return {
    id: `covered/${at.key}/${at.layerId}`,
    layer: layer.name,
    timed: undefined,
    covered: true,
  };
}

function renderLeaves(
  scene: Scene,
  render: { key: string; name: string },
  take: Take,
  coverOf: CoverOf,
): Leaf[] {
  const scope = { key: render.key, sceneId: scene.id };
  return [
    ...take({ part: 'clear', render: render.key }, [
      render.name,
      text('cost.line.clear'),
    ]),
    ...chainLeaves(
      scene,
      {
        ...scope,
        path: (name) => [render.name, text('scene.effects.title'), name],
      },
      take,
    ),
    ...scene.layers.toReversed().flatMap((layer) => {
      const layerId = scopedId(layer.id, scope) as typeof layer.id;
      const path = (name: string) => [render.name, layer.name, name];
      return [
        ...take(
          { part: 'source', render: render.key, layerId },
          path(sourceName(layer.source.definitionId)),
          [layer.id],
        ),
        ...chainLeaves(layer, { ...scope, path }, take),
        ...layer.masks.flatMap((mask, index) =>
          take(
            { part: 'mask', render: render.key, owner: layerId, index },
            path(maskLabel(layer.masks, mask)),
            [layer.id],
          ),
        ),
        ...blendLeaves(
          take(
            { part: 'blend', render: render.key, layerId },
            path(text('cost.line.blend')),
            [layer.id],
          ),
          coveredLeaf(scene, { ...scope, layerId }, coverOf),
          { path, of: [layer.id] },
        ),
      ];
    }),
  ];
}

function blendLeaves(
  blend: Leaf[],
  covered: ReturnType<typeof coveredLeaf>,
  at: { path: (name: string) => string[]; of: readonly string[] },
): Leaf[] {
  if (blend.length > 0 || !covered) return blend;
  const { layer, ...leaf } = covered;
  return [
    { ...leaf, path: at.path(text('cost.line.covered', { layer })), of: at.of },
  ];
}

function sceneLeaves(
  scene: Scene,
  drawn: ReadonlySet<string>,
  at: { outputs: boolean; coverOf: CoverOf },
  take: Take,
): Leaf[] {
  const keys = previewKeys(scene.id);
  const values = { scene: scene.name };
  const renders = [
    { key: keys.live, name: text('cost.scene.preview', values) },
    { key: keys.inspect, name: text('cost.scene.preview', values) },
    {
      key: scene.id as string,
      name: text(
        at.outputs ? 'cost.scene.outputs' : 'cost.scene.picture',
        values,
      ),
    },
  ].filter(({ key }) => drawn.has(key));
  const [only] = renders;
  const named =
    renders.length === 1 && only ? [{ ...only, name: scene.name }] : renders;
  return named.flatMap((render) =>
    renderLeaves(scene, render, take, at.coverOf),
  );
}

function canvasName(
  project: Pick<Project, 'projectionArrangement'>,
  owner: Extract<DrawOwner, { part: 'canvas' }>,
): string {
  const { canvas } = owner;
  if (canvas.kind !== 'output') return text(`cost.canvas.${canvas.kind}`);
  const output =
    project.projectionArrangement.outputDestinations.find(
      (destination) => destination.id === canvas.destinationId,
    )?.name ?? canvas.destinationId;
  return canvas.monitor ? text('cost.canvas.monitor', { output }) : output;
}

type Captured = Pick<CaptureResult, 'lines' | 'between' | 'outputs'> & {
  covered?: CaptureResult['covered'];
};

function leaves(
  project: Pick<Project, 'scenes' | 'projectionArrangement'>,
  lines: readonly CostLine[],
  { between, outputs, covered = [] }: Omit<Captured, 'lines'>,
): Leaf[] {
  const left = new Map(lines.map((line) => [ownerKey(line.owner), line]));
  const take: Take = (owner, path, of = []) => {
    const id = ownerKey(owner);
    const line = left.get(id);
    if (!line) return [];
    left.delete(id);
    const { median, worst } = line;
    const timed = { part: partOf(owner), stat: { median, worst } };
    return [{ id, path, of, timed }];
  };
  const drawn = new Set(
    lines.flatMap(({ owner }) =>
      owner.part === 'canvas' ? [] : [owner.render],
    ),
  );
  const coverOf: CoverOf = (render, layerId) =>
    covered.find(
      (layer) => layer.render === render && layer.layerId === layerId,
    )?.by;
  const scenes = project.scenes.flatMap((scene) =>
    sceneLeaves(scene, drawn, { outputs, coverOf }, take),
  );
  const rest = [...left.values()];
  return [
    ...scenes,
    ...rest
      .filter(({ owner }) => owner.part !== 'canvas')
      .flatMap(({ owner }) => take(owner, [text('cost.line.gone')])),
    ...rest.flatMap(({ owner }) =>
      owner.part === 'canvas'
        ? take(owner, [text('cost.outputs'), canvasName(project, owner)])
        : [],
    ),
    ...(between
      ? [
          {
            id: 'between',
            path: [text('cost.between')],
            of: [],
            timed: { part: 'between' as const, stat: between },
          },
        ]
      : []),
  ];
}

function grouped(lines: readonly Leaf[]): CostRow[] {
  const rows: CostRow[] = [];
  let open: string[] = [];
  for (const { id, path, of, timed, covered } of lines) {
    const heads = path.slice(0, -1);
    heads.forEach((name, level) => {
      if (
        heads.slice(0, level + 1).join('\n') ===
        open.slice(0, level + 1).join('\n')
      )
        return;
      rows.push({
        id: `${id}/head${String(level)}`,
        level,
        name,
        stat: undefined,
        part: undefined,
        of: [],
      });
    });
    open = heads;
    rows.push({
      id,
      level: heads.length,
      name: path.at(-1) ?? '',
      stat: timed?.stat,
      part: timed?.part,
      of,
      ...(covered && { covered }),
    });
  }
  return rows;
}

export function fullLines(
  project: Pick<Project, 'scenes' | 'projectionArrangement'>,
  result: Captured,
): (CostRow & { stat: Stat; part: Part })[] {
  if (typeof result.lines === 'string') return [];
  return leaves(project, result.lines, result).flatMap(
    ({ id, path, of, timed }) =>
      timed ? [{ id, level: 0, name: path.join(' · '), ...timed, of }] : [],
  );
}

export function costRows(
  project: Pick<Project, 'scenes' | 'projectionArrangement'>,
  result: Captured,
  sorted: boolean,
): CostRow[] {
  if (typeof result.lines === 'string') return [];
  if (sorted) {
    return fullLines(project, result).toSorted(
      (a, b) => b.stat.median - a.stat.median,
    );
  }
  return grouped(leaves(project, result.lines, result));
}

export function mediaTexts(
  project: Pick<Project, 'scenes'>,
  media: readonly MediaCost[],
): string[] {
  return [
    ...(media.length === 0 ? [text('cost.media.none')] : []),
    ...media.map(({ sourceId, arriving, rate, skipped, ownMs }) =>
      text(rate === undefined ? 'cost.media.line.norate' : 'cost.media.line', {
        source: sourceLabel(project, sourceId),
        arriving: arriving.toFixed(0),
        rate: (rate ?? 0).toFixed(0),
        skipped: String(skipped),
        own: msText(ownMs),
      }),
    ),
    `${text('perf.decoding')}: ${text('cost.unavailable')}`,
  ];
}
