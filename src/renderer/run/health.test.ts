import { describe, expect, it } from 'vitest';
import type { PreflightResult } from '../../domain/preflight';
import { healthLine, LEVEL_SHAPES, ordered, scopeLabel } from './health';

const result = (
  level: PreflightResult['level'],
  scope: PreflightResult['scope'],
  condition: PreflightResult['condition'],
): PreflightResult => ({ level, scope, condition, values: {} });

const saved = result('warning', { kind: 'project' }, 'preflight.save');
const clock = result(
  'warning',
  { kind: 'timing' },
  'preflight.clock.listening',
);
const output = result(
  'critical',
  { kind: 'destination', id: 'o1', name: 'Output 1' },
  'preflight.save',
);
const fine = result(
  'healthy',
  { kind: 'destination', id: 'o2', name: 'Output 2' },
  'preflight.projecting',
);
const note = result('advisory', { kind: 'inputs' }, 'preflight.projecting');

describe('scopeLabel', () => {
  it('names an output, and words the shared systems', () => {
    expect(scopeLabel(output.scope)).toBe('Output 1');
    expect(scopeLabel({ kind: 'timing' })).toBe('Beat clock');
    expect(scopeLabel({ kind: 'project' })).toBe('Project');
  });
});

describe('ordered', () => {
  it('puts critical first, then warnings, advisories, and healthy, keeping each group’s order', () => {
    expect(ordered([fine, saved, note, output, clock])).toEqual([
      output,
      saved,
      clock,
      note,
      fine,
    ]);
  });

  it('leaves the given list as it was', () => {
    const given = [fine, output];
    ordered(given);
    expect(given).toEqual([fine, output]);
  });
});

describe('healthLine', () => {
  it('says the show is healthy when nothing is a warning or critical', () => {
    expect(healthLine([])).toEqual({
      level: 'healthy',
      shape: '✓',
      words: 'Show is healthy',
    });
    expect(healthLine([fine, note]).level).toBe('healthy');
  });

  it('says a lone warning in words, with its shape', () => {
    expect(healthLine([fine, saved])).toEqual({
      level: 'warning',
      shape: '▲',
      words: 'Project · The last save failed.',
    });
  });

  it('says the worst problem, and counts the other problems only', () => {
    expect(healthLine([saved, fine, note, clock, output])).toEqual({
      level: 'critical',
      shape: '✕',
      words: 'Output 1 · The last save failed. (+2 more)',
    });
  });
});

describe('LEVEL_SHAPES', () => {
  it('gives each level its own shape, so no level is told by color alone', () => {
    expect(new Set(Object.values(LEVEL_SHAPES)).size).toBe(4);
  });
});
