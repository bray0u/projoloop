import {
  GRADIENT_DEFINITION_ID,
  type GradientParameters,
} from './definitions/gradient';
import type { Source } from './project';

export function gradientOf(source: Source | undefined): GradientParameters {
  if (source?.definitionId !== GRADIENT_DEFINITION_ID) {
    throw new Error('The source is not a Gradient.');
  }
  return source.parameters;
}
