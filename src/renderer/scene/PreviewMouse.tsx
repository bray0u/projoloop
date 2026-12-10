import { mouseLayer } from '../../domain/mouse-layers';
import type { Scene } from '../../domain/project';
import type { Selection } from '../app/session-store';
import { useControls } from '../bindings/controls-scope';
import { moveMouse, restMouse } from '../controls/move-mouse';
import { MouseOverlay } from './MouseOverlay';

function selectedLayer(selection: Selection | undefined) {
  if (selection?.kind === 'layer') return selection.id;
  return selection?.kind === 'effect' ? selection.layerId : undefined;
}

export function PreviewMouse({
  scene,
  selection,
  off = false,
}: {
  scene: Scene;
  selection: Selection | undefined;
  off?: boolean;
}) {
  const controls = useControls();
  const layer = off ? undefined : mouseLayer(scene, selectedLayer(selection));
  if (!controls || !layer) return null;
  const owner = layer.source.id;
  return (
    <MouseOverlay
      onMouse={(mouse) => {
        moveMouse(controls, owner, mouse);
      }}
      onRest={() => {
        restMouse(controls, owner);
      }}
    />
  );
}
