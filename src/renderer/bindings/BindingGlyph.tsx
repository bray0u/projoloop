import { useStore } from 'zustand';
import { sameTarget } from '../../domain/bindings';
import type { Binding, BindingTarget } from '../../domain/definitions/controls';
import { text } from '../../domain/strings';
import {
  availability,
  type ControlsRuntime,
} from '../controls/controls-runtime';
import { ControlGlyph, type GlyphSize } from '../controllers/ControlGlyph';
import { useControls, type ControlsScope } from './controls-scope';

export function BindingGlyph({
  binding,
  runtime,
  size,
}: {
  binding: Pick<Binding, 'control' | 'controller'>;
  runtime: ControlsRuntime;
  size?: GlyphSize | undefined;
}) {
  const found = useStore(runtime.state, (state) => {
    const controller = availability(state, binding.controller);
    if (controller.state !== 'connected') return 'off';
    return controller.standard ? 'standard' : 'numbered';
  });
  return (
    <ControlGlyph
      control={binding.control}
      standard={found !== 'numbered'}
      connected={found !== 'off'}
      size={size}
    />
  );
}

export function BoundGlyph({
  target,
  size,
}: {
  target: BindingTarget;
  size?: GlyphSize | undefined;
}) {
  const scope = useControls();
  if (!scope) return null;
  return <ScopedGlyph scope={scope} target={target} size={size} />;
}

function ScopedGlyph({
  scope,
  target,
  size,
}: {
  scope: ControlsScope;
  target: BindingTarget;
  size: GlyphSize | undefined;
}) {
  const all = useStore(scope.store, (state) => state.project.bindings);
  const bound = all.filter((binding) => sameTarget(binding.target, target));
  const [first, ...more] = bound;
  if (!first) return null;
  return (
    <span className="bound-glyph">
      <BindingGlyph binding={first} runtime={scope.runtime} size={size} />
      {more.length > 0 && (
        <span className="bound-more">
          {text('binding.more', { count: String(more.length) })}
        </span>
      )}
    </span>
  );
}
