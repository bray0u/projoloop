import type { Project } from '../../domain/project';
import type { RenderQuality } from '../../domain/render-quality';
import { text } from '../../domain/strings';
import type { CaptureResult, Measured, Stat, Totals } from './cost-model';
import {
  budgetHz,
  framesText,
  fullLines,
  mediaTexts,
  shareText,
} from './cost-rows';
import type { CaptureScope, CaptureSeconds } from './cost-runtime';

export function copyMs(ms: number): string {
  return ms < 0.1 ? text('cost.copy.small') : ms.toFixed(2);
}

function table(width: number, lines: readonly (readonly string[])[]): string[] {
  return lines.map((cells) =>
    [...cells, ...Array<string>(width - cells.length).fill('')].join('\t'),
  );
}

const qualityName = (quality: RenderQuality) =>
  text(`settings.render.${quality}`);

export interface CopiedCapture {
  scope: CaptureScope;
  seconds: CaptureSeconds;
  quality: RenderQuality;
  result: CaptureResult;
}

function captureHead(
  project: Pick<Project, 'scenes'>,
  { scope, seconds, quality, result }: CopiedCapture,
): string {
  const values = {
    seconds: String(seconds),
    hz: budgetHz(result.budgetMs),
    quality: qualityName(quality),
  };
  if (scope.kind === 'show') return text('cost.copy.head.show', values);
  const scene = project.scenes.find(({ id }) => id === scope.sceneId);
  return text('cost.copy.head.scene', {
    ...values,
    scene: scene?.name ?? text('cost.scope.gone'),
  });
}

const statCells = (stat: Stat | undefined, budget: number): string[] =>
  stat
    ? [copyMs(stat.median), copyMs(stat.worst), shareText(stat.median, budget)]
    : [text('cost.idle')];

function gpuLines(
  project: Pick<Project, 'scenes' | 'projectionArrangement'>,
  result: CaptureResult,
): string[][] {
  if (result.frames === 0) return [[text('cost.idle')]];
  if (result.lines === 'late') return [[text('cost.gpu.late')]];
  if (result.lines === 'unavailable') return [[text('cost.gpu.unavailable')]];
  return [
    [
      text('cost.col.item'),
      text('cost.copy.median'),
      text('cost.copy.worst'),
      text('cost.col.share'),
    ],
    ...fullLines(project, result).map(({ name, stat }) => [
      name,
      ...statCells(stat, result.budgetMs),
    ]),
  ];
}

export function captureCopy(
  project: Pick<Project, 'scenes' | 'projectionArrangement'>,
  capture: CopiedCapture,
): string {
  const { result } = capture;
  const { budgetMs } = result;
  return [
    captureHead(project, capture),
    ...table(4, [
      ...gpuLines(project, result),
      [text('cost.copy.frames'), String(result.frames)],
      [text('cost.prepare'), ...statCells(result.prepare, budgetMs)],
      [
        text('cost.behind'),
        ...(result.behind
          ? [
              copyMs(result.behind.median),
              copyMs(result.behind.worst),
              framesText(result.behind.median, budgetMs),
            ]
          : [text('cost.idle')]),
      ],
      [
        text('cost.work'),
        copyMs(result.work),
        '',
        shareText(result.work, budgetMs),
      ],
      [text('perf.audio'), text('cost.unavailable')],
      ...mediaTexts(project, result.media).map((line) => [line]),
    ]),
  ].join('\n');
}

function measuredCells(value: Measured, budget: number): string[] {
  if (typeof value === 'number') {
    return [copyMs(value), shareText(value, budget)];
  }
  if (value === 'unavailable') return [text('cost.unavailable')];
  return [text(value === 'idle' ? 'cost.idle' : 'cost.late')];
}

export function totalsCopy(
  project: Pick<Project, 'scenes'>,
  totals: Totals,
  quality: RenderQuality,
): string {
  const { budgetMs } = totals;
  const part = (name: Parameters<typeof text>[0], value: Measured) => [
    text(name),
    ...measuredCells(value, budgetMs),
  ];
  return [
    text('cost.copy.head.totals', {
      hz: budgetHz(budgetMs),
      quality: qualityName(quality),
    }),
    ...table(3, [
      [text('cost.col.item'), text('cost.copy.time'), text('cost.col.share')],
      part('perf.frame', totals.total),
      part('perf.sources', totals.sources),
      part('perf.effects', totals.effects),
      part('perf.outputs', totals.outputs),
      part('cost.between', totals.between),
      part('cost.prepare', totals.prepare),
      [
        text('cost.behind'),
        ...(typeof totals.behind === 'number'
          ? [copyMs(totals.behind), framesText(totals.behind, budgetMs)]
          : measuredCells(totals.behind, budgetMs)),
      ],
      part('cost.work', totals.work),
      [text('perf.audio'), text('cost.unavailable')],
      ...mediaTexts(project, totals.media).map((line) => [line]),
      [text('perf.showing'), text('cost.unavailable')],
    ]),
  ].join('\n');
}
