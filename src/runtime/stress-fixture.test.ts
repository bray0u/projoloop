import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../domain/project';

const fixture = path.join(
  import.meta.dirname,
  '..',
  '..',
  'e2e',
  'stress',
  'project.json',
);

describe('the stress scene', () => {
  it('is a project this version opens', () => {
    const result = parseProject(JSON.parse(readFileSync(fixture, 'utf8')));
    expect(result.ok ? [] : result.reasons).toEqual([]);
  });
});
