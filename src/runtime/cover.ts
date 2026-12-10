import type { LayerId } from '../domain/project';
import { gradientOpaque } from './gradient-uniforms';
import type { LayerPass, RenderPlan, SourcePass } from './render-plan';
import { solidColorOpaque } from './solid-color-uniforms';

function opaqueSource(source: SourcePass): boolean {
  switch (source.kind) {
    case 'generated.solid-color':
      return solidColorOpaque(source.uniforms);
    case 'generated.gradient':
      return gradientOpaque(source.uniforms);
    case 'picture':
      return source.shader?.program.opaque === true;
  }
}

function covers(
  pass: LayerPass,
  drawing: (layerId: LayerId) => boolean,
): boolean {
  return (
    !pass.hidden &&
    pass.opacity >= 1 &&
    pass.blend === 'normal' &&
    pass.masks === undefined &&
    pass.effects.length === 0 &&
    opaqueSource(pass.source) &&
    (pass.source.kind !== 'picture' || drawing(pass.layerId))
  );
}

export function coveredUnder(
  plan: RenderPlan,
  coveredBy: LayerId | undefined,
): { layerId: LayerId; by: LayerId }[] {
  const at = plan.layers.findIndex((pass) => pass.layerId === coveredBy);
  const by = plan.layers[at]?.layerId;
  if (by === undefined) return [];
  return plan.layers
    .slice(0, at)
    .flatMap((pass) => (pass.hidden ? [] : [{ layerId: pass.layerId, by }]));
}

export function coveringLayer(
  plan: RenderPlan,
  drawing: (layerId: LayerId) => boolean,
): LayerId | undefined {
  return plan.layers.findLast((pass) => covers(pass, drawing))?.layerId;
}
