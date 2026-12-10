import { sourceHasMouse } from './parameters';
import type { Layer, LayerId, Scene } from './project';

export function mouseLayers(scene: Pick<Scene, 'layers'>): Layer[] {
  return scene.layers
    .filter((layer) => layer.visible && sourceHasMouse(layer.source))
    .reverse();
}

export function mouseLayer(
  scene: Pick<Scene, 'layers'>,
  selected: LayerId | undefined,
): Layer | undefined {
  const layers = mouseLayers(scene);
  return layers.find(({ id }) => id === selected) ?? layers[0];
}
