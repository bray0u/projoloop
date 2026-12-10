export function effectOwners(effect: {
  id: string;
  masks: readonly { id: string }[];
}): string[] {
  return [effect.id, ...effect.masks.map((mask) => mask.id)];
}

export function layerOwners(layer: {
  id: string;
  source: { id: string };
  effects: readonly { id: string; masks: readonly { id: string }[] }[];
  masks: readonly { id: string }[];
}): string[] {
  return [
    layer.id,
    layer.source.id,
    ...layer.effects.flatMap(effectOwners),
    ...layer.masks.map((mask) => mask.id),
  ];
}
