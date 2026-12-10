import type { Level, PreflightResult, Scope } from '../../domain/preflight';
import { text } from '../../domain/strings';

export const LEVEL_SHAPES: Record<Level, string> = {
  healthy: '●',
  advisory: 'i',
  warning: '▲',
  critical: '✕',
};

export function scopeLabel(scope: Scope): string {
  return scope.kind === 'destination'
    ? scope.name
    : text(`preflight.scope.${scope.kind}`);
}

const RANK: Record<Level, number> = {
  critical: 0,
  warning: 1,
  advisory: 2,
  healthy: 3,
};

export function ordered(
  results: readonly PreflightResult[],
): PreflightResult[] {
  return [...results].sort((a, b) => RANK[a.level] - RANK[b.level]);
}

export interface HealthLine {
  level: 'healthy' | 'warning' | 'critical';
  shape: string;
  words: string;
}

export function healthLine(results: readonly PreflightResult[]): HealthLine {
  const problems = ordered(results).filter(
    (result) => result.level === 'warning' || result.level === 'critical',
  );
  const [worst, ...others] = problems;
  if (!worst) {
    return { level: 'healthy', shape: '✓', words: text('diag.line.ok') };
  }
  const problem = text('diag.line.problem', {
    scope: scopeLabel(worst.scope),
    problem: text(worst.condition, worst.values),
  });
  return {
    level: worst.level === 'critical' ? 'critical' : 'warning',
    shape: LEVEL_SHAPES[worst.level],
    words:
      others.length > 0
        ? text('diag.line.more', {
            line: problem,
            count: String(others.length),
          })
        : problem,
  };
}
