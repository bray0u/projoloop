import type { PlaceProblem } from './bridge';
import { text } from './strings';

export function placeProblemText(problem: PlaceProblem): string {
  const { kind, ...values } = problem;
  return text(`dialog.new.problem.${kind}`, values);
}
