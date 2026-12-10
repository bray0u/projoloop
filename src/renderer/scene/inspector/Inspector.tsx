import { useState, type ReactNode } from 'react';
import { NO_DISPLAY } from '../../../domain/scene-extents';
import type { Layer, Scene } from '../../../domain/project';
import { text } from '../../../domain/strings';
import { TimelineLinkProvider } from '../../timeline/TimelineLink';
import type { InspectorTab, Selection } from '../../app/session-store';
import { RowButtons } from '../../ui/Button';
import { LayerPart } from './LayerPart';
import { EffectPart } from './EffectPart';
import type { InspectorProps, Parts, Target } from './parts';
import { TimelineContent } from './InspectorFrame';
import { PanelHead } from '../../ui/PanelHead';

function targetIn(layer: Layer, selection: Selection): Target | undefined {
  switch (selection.kind) {
    case 'layer':
      return layer.id === selection.id ? { kind: 'layer', layer } : undefined;
    case 'effect':
      return effectIn(layer, selection.id);
    case 'scene-effect':
      return undefined;
  }
}

function effectIn(holder: Layer | Scene, id: string): Target | undefined {
  const effect = holder.effects.find((entry) => entry.id === id);
  return effect && { kind: 'effect', holder, effect };
}

function findTarget(scene: Scene, selection?: Selection): Target | undefined {
  if (!selection) return undefined;
  if (selection.kind === 'scene-effect') return effectIn(scene, selection.id);
  for (const layer of scene.layers) {
    const target = targetIn(layer, selection);
    if (target) return target;
  }
  return undefined;
}

function Part({ target, parts }: { target: Target; parts: Parts }) {
  switch (target.kind) {
    case 'layer':
      return <LayerPart target={target} parts={parts} />;
    case 'effect':
      return <EffectPart target={target} parts={parts} />;
  }
}

function targetId(target: Target): string {
  switch (target.kind) {
    case 'layer':
      return target.layer.id;
    case 'effect':
      return target.effect.id;
  }
}

function SceneTimeline({
  scene,
  timeline,
}: {
  scene: Scene;
  timeline: (() => ReactNode) | undefined;
}) {
  if (!timeline) return <p>{text('inspector.empty')}</p>;
  return (
    <>
      <PanelHead
        title={text('inspector.scene.timeline', { scene: scene.name })}
      />
      <div className="inspector-timeline">
        <TimelineContent>{timeline()}</TimelineContent>
      </div>
    </>
  );
}

export function Inspector({
  newId = () => crypto.randomUUID(),
  onResetHistory = () => undefined,
  onOpenLane = () => undefined,
  ...props
}: InspectorProps) {
  const target = findTarget(props.scene, props.selection);
  const [own, setOwn] = useState<InspectorTab>();
  const tabs = props.tabs ?? {
    open: own,
    set: setOwn,
  };
  return (
    <aside className="panel inspector" aria-label={text('inspector.panel')}>
      {target === undefined ? (
        <SceneTimeline scene={props.scene} timeline={props.timeline} />
      ) : (
        <TimelineLinkProvider
          value={{ store: props.store, newId, onOpen: onOpenLane }}
        >
          <RowButtons>
            <Part
              key={targetId(target)}
              target={target}
              parts={{
                ...props,
                newId,
                renders: props.renders,
                extent: props.extent ?? NO_DISPLAY,
                onResetHistory,
                onOpenLane,
                tabs,
                cost: props.cost,
                maskView: props.maskView,
                timeline: props.timeline,
                order: props.order,
              }}
            />
          </RowButtons>
        </TimelineLinkProvider>
      )}
    </aside>
  );
}
