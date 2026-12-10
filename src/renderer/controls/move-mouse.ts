import { targetSpec } from '../../domain/bindings';
import type { BindingTarget } from '../../domain/definitions/controls';
import type { ReadOnlyProjectStore } from '../../domain/project-store';
import { MOUSE_DOWN, MOUSE_X, MOUSE_Y } from '../../domain/shader-mouse';
import type { ControlsRuntime } from './controls-runtime';

export interface MouseAt {
  x: number;
  y: number;
  down: boolean;
}

export interface MouseHands {
  runtime: Pick<ControlsRuntime, 'engine' | 'refresh'>;
  store: ReadOnlyProjectStore;
}

export function moveMouse(
  { runtime, store }: MouseHands,
  owner: string,
  mouse: MouseAt,
): void {
  const { project } = store.getState();
  const targets: [BindingTarget, number][] = [
    [{ kind: 'setting', owner, key: MOUSE_X }, mouse.x],
    [{ kind: 'setting', owner, key: MOUSE_Y }, mouse.y],
    [{ kind: 'switch', owner, key: MOUSE_DOWN }, Number(mouse.down)],
  ];
  const changed = targets.map(([target, value]) =>
    runtime.engine.set(project, target, value),
  );
  if (changed.includes(true)) runtime.refresh();
}

export function restMouse({ runtime, store }: MouseHands, owner: string): void {
  const { project } = store.getState();
  const targets: BindingTarget[] = [
    { kind: 'setting', owner, key: MOUSE_X },
    { kind: 'setting', owner, key: MOUSE_Y },
    { kind: 'switch', owner, key: MOUSE_DOWN },
  ];
  const specs = targets.flatMap((target) => targetSpec(project, target) ?? []);
  if (!specs.some((spec) => runtime.engine.isLive(spec))) return;
  runtime.engine.restore(project, specs, []);
  runtime.refresh();
}
