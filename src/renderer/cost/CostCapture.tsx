import { useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { ButtonGroup, type GroupAction } from '../ui/ButtonGroup';
import { useCopyAction } from '../ui/CopyButton';
import { SortIcon } from '../ui/icons';
import { barScale, type Part } from './cost-charts';
import { FrameGraph, FramesBehind, ShareBar } from './CostCharts';
import { captureCopy, type CopiedCapture } from './cost-copy';
import type { CaptureResult, MediaCost } from './cost-model';
import {
  budgetHz,
  costRows,
  type CostRow,
  fullLines,
  mediaTexts,
  msText,
  sceneDraws,
} from './cost-rows';
import {
  CAPTURE_SECONDS,
  type Capture,
  type CaptureScope,
  type CaptureSeconds,
  type CostRuntime,
} from './cost-runtime';
import { RegionHeading } from '../ui/RegionHeading';
import { Hint } from '../ui/Hint';

export function sameScope(a: CaptureScope, b: CaptureScope): boolean {
  if (a.kind === 'show' || b.kind === 'show') return a.kind === b.kind;
  return a.sceneId === b.sceneId;
}

export function scopeName(
  project: Pick<Project, 'scenes'>,
  scope: CaptureScope,
): string {
  if (scope.kind === 'show') return text('cost.scope.show');
  return (
    project.scenes.find((scene) => scene.id === scope.sceneId)?.name ??
    text('cost.scope.gone')
  );
}

export function MediaLines({
  project,
  media,
}: {
  project: Pick<Project, 'scenes'>;
  media: readonly MediaCost[];
}) {
  return (
    <ul className="cost-media">
      {mediaTexts(project, media).map((line, index) => (
        <li key={index}>{line}</li>
      ))}
    </ul>
  );
}

function Times({
  stat,
  part,
  budget,
  scale,
}: {
  stat: { median: number; worst: number };
  part: Part;
  budget: number;
  scale: number;
}) {
  return (
    <>
      <td data-ms={stat.median}>{msText(stat.median)}</td>
      <td data-ms={stat.worst}>{msText(stat.worst)}</td>
      <td className="cost-share">
        <ShareBar part={part} ms={stat.median} budget={budget} scale={scale} />
      </td>
    </>
  );
}

function captureScale(project: Project, result: CaptureResult): number {
  const medians = [
    ...fullLines(project, result).map(({ stat }) => stat.median),
    result.prepare?.median ?? 0,
    result.work,
  ];
  return barScale(medians.map((ms) => (ms / result.budgetMs) * 100));
}

const isMarked = (of: readonly string[], marked: string | undefined) =>
  marked !== undefined && of.includes(marked);

function rowClass(line: boolean, marked: boolean): string | undefined {
  if (!line) return 'cost-head';
  return marked ? 'cost-marked' : undefined;
}

function TotalLine({
  action,
  children,
}: {
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="cost-line">
      {children}
      {action}
    </div>
  );
}

function CostTable({
  project,
  result,
  seconds,
  marked,
  copy,
  scale,
}: {
  project: Project;
  result: CaptureResult;
  seconds: CaptureSeconds;
  marked: string | undefined;
  copy: GroupAction;
  scale: number;
}) {
  const [sorted, setSorted] = useState(false);
  const action = (
    <ButtonGroup label={text('cost.copy.capture')} items={[copy]} />
  );
  if (result.frames === 0) {
    return (
      <>
        <TotalLine action={action}>
          <p className="cost-total">{text('cost.idle')}</p>
        </TotalLine>
        <Hint>{text('cost.idle.detail')}</Hint>
      </>
    );
  }
  if (result.lines === 'late' || result.lines === 'unavailable') {
    return (
      <TotalLine action={action}>
        <p className="cost-total">
          {text(
            result.lines === 'late' ? 'cost.gpu.late' : 'cost.gpu.unavailable',
          )}
        </p>
      </TotalLine>
    );
  }
  if (!result.frame) return null;
  return (
    <>
      <TotalLine>
        <p
          className="cost-total"
          data-median={result.frame.median}
          data-worst={result.frame.worst}
        >
          {text('cost.total', {
            median: msText(result.frame.median),
            worst: msText(result.frame.worst),
            budget: msText(result.budgetMs),
            hz: budgetHz(result.budgetMs),
          })}
        </p>
      </TotalLine>
      <FrameGraph
        frame={result.frame}
        budget={result.budgetMs}
        seconds={seconds}
      />
      <div className="cost-actions">
        <ButtonGroup
          label={text('cost.list.actions')}
          items={[
            {
              id: 'sort',
              label: text('cost.sort'),
              icon: <SortIcon />,
              pressed: sorted,
              onRun: () => {
                setSorted(!sorted);
              },
            },
            copy,
          ]}
        />
      </div>
      <table className="cost-table">
        <caption>
          {text('cost.caption', {
            seconds: String(seconds),
            scale: String(scale),
          })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{text('cost.col.item')}</th>
            <th scope="col">{text('cost.col.median')}</th>
            <th scope="col">{text('cost.col.worst')}</th>
            <th scope="col">{text('cost.col.share')}</th>
          </tr>
        </thead>
        <tbody>
          {costRows(project, result, sorted).map((row) => (
            <ListRow
              key={row.id}
              row={row}
              marked={marked}
              budget={result.budgetMs}
              scale={scale}
            />
          ))}
        </tbody>
      </table>
    </>
  );
}

function ListRow({
  row: { level, name, stat, part, of, covered },
  marked,
  budget,
  scale,
}: {
  row: CostRow;
  marked: string | undefined;
  budget: number;
  scale: number;
}) {
  const mark = isMarked(of, marked);
  return (
    <tr
      className={rowClass(stat !== undefined || covered === true, mark)}
      aria-current={mark || undefined}
    >
      <th
        scope="row"
        colSpan={stat ? 1 : 4}
        className={`cost-level-${String(level)}`}
      >
        {name}
      </th>
      {stat && part && (
        <Times stat={stat} part={part} budget={budget} scale={scale} />
      )}
    </tr>
  );
}

function CaptureDone({
  project,
  done,
  marked,
}: {
  project: Project;
  done: CopiedCapture;
  marked: string | undefined;
}) {
  const { result, seconds } = done;
  const scale = captureScale(project, result);
  const copy = useCopyAction(() => captureCopy(project, done));
  return (
    <>
      <CostTable
        project={project}
        result={result}
        seconds={seconds}
        marked={marked}
        scale={scale}
        copy={copy}
      />
      <Hint>{text('cost.frames', { count: String(result.frames) })}</Hint>
      <RegionHeading level={4}>{text('cost.other')}</RegionHeading>
      <table className="cost-table">
        <tbody>
          <tr>
            <th scope="row">{text('cost.prepare')}</th>
            {result.prepare ? (
              <Times
                stat={result.prepare}
                part="prepare"
                budget={result.budgetMs}
                scale={scale}
              />
            ) : (
              <td colSpan={3}>{text('cost.idle')}</td>
            )}
          </tr>
          <tr>
            <th scope="row">{text('cost.behind')}</th>
            {result.behind ? (
              <>
                <td data-ms={result.behind.median}>
                  {msText(result.behind.median)}
                </td>
                <td data-ms={result.behind.worst}>
                  {msText(result.behind.worst)}
                </td>
                <td>
                  <FramesBehind
                    ms={result.behind.median}
                    budget={result.budgetMs}
                  />
                </td>
              </>
            ) : (
              <td colSpan={3}>{text('cost.idle')}</td>
            )}
          </tr>
          <tr>
            <th scope="row">{text('cost.work')}</th>
            <td colSpan={2}>{msText(result.work)}</td>
            <td className="cost-share">
              <ShareBar
                part="work"
                ms={result.work}
                budget={result.budgetMs}
                scale={scale}
              />
            </td>
          </tr>
          <tr>
            <th scope="row">{text('perf.audio')}</th>
            <td colSpan={3}>{text('cost.unavailable')}</td>
          </tr>
        </tbody>
      </table>
      <RegionHeading level={4}>{text('cost.media')}</RegionHeading>
      <MediaLines project={project} media={result.media} />
    </>
  );
}

function CaptureStart({
  name,
  onAir,
  onStart,
}: {
  name: string;
  onAir: boolean;
  onStart: (seconds: CaptureSeconds) => void;
}) {
  const [asking, setAsking] = useState<CaptureSeconds>();
  if (asking !== undefined) {
    const title = text('cost.onair.title', { scope: name });
    return (
      <div role="group" aria-label={title} className="cost-ask">
        <p>
          <strong>{title}</strong>
        </p>
        <p>{text('cost.load', { seconds: String(asking) })}</p>
        <div className="inspector-actions">
          <Button
            onClick={() => {
              setAsking(undefined);
            }}
          >
            {text('cost.onair.cancel')}
          </Button>
          <Button
            tone="primary"
            onClick={() => {
              setAsking(undefined);
              onStart(asking);
            }}
          >
            {text('cost.start')}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <TotalLine
      action={
        <ButtonGroup
          label={text('cost.start.for')}
          items={CAPTURE_SECONDS.map((seconds) => ({
            id: String(seconds),
            label: text('cost.seconds', { seconds: String(seconds) }),
            onRun: () => {
              if (onAir) setAsking(seconds);
              else onStart(seconds);
            },
          }))}
        />
      }
    >
      <p>{text('cost.start.for')}</p>
    </TotalLine>
  );
}

function CaptureRunning({
  capture,
  project,
  scope,
  onStop,
}: {
  capture: Extract<Capture, { stage: 'running' }>;
  project: Project;
  scope: CaptureScope;
  onStop: () => void;
}) {
  const running = scopeName(project, capture.scope);
  return (
    <TotalLine action={<Button onClick={onStop}>{text('cost.stop')}</Button>}>
      <p role="status">
        {sameScope(capture.scope, scope)
          ? text('cost.running.left', {
              scope: running,
              seconds: String(capture.left),
            })
          : text('cost.busy', { scope: running })}
      </p>
    </TotalLine>
  );
}

function shownCapture(capture: Capture, scope: CaptureScope) {
  const done = capture.stage === 'running' ? capture.previous : capture;
  return done?.stage === 'done' && sameScope(done.scope, scope)
    ? done
    : undefined;
}

export function CostCapture({
  cost,
  project,
  scope,
  onAir,
  marked,
}: {
  cost: CostRuntime;
  project: Project;
  scope: CaptureScope;
  onAir: boolean;
  marked?: string | undefined;
}) {
  const capture = useStore(cost.state, (state) => state.capture);
  const done = shownCapture(capture, scope);
  return (
    <div className="cost-capture">
      {capture.stage === 'running' ? (
        <CaptureRunning
          capture={capture}
          project={project}
          scope={scope}
          onStop={() => {
            cost.stop();
          }}
        />
      ) : (
        <CaptureStart
          name={scopeName(project, scope)}
          onAir={onAir}
          onStart={(seconds) => {
            cost.start({
              scope,
              seconds,
              ...(scope.kind === 'scene' && {
                keep: sceneDraws(scope.sceneId),
              }),
            });
          }}
        />
      )}
      {done && <CaptureDone project={project} done={done} marked={marked} />}
    </div>
  );
}
