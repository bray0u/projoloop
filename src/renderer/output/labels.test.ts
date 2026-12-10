import { describe, expect, it } from 'vitest';
import {
  activityLabel,
  activityShape,
  connectionLabel,
  displayLabel,
  outputNamed,
  problemLabel,
} from './labels';
import { createNewProject } from '../../domain/new-project';
import { sequentialIds } from '../../domain/test-ids';
import { projector } from './test-projection';

describe('projection labels', () => {
  it('names a display by its name and resolution, or its ID without a name', () => {
    expect(displayLabel(projector)).toBe('EPSON PJ · 1920 × 1080');
    expect(displayLabel({ ...projector, label: '' })).toBe('202 · 1920 × 1080');
  });

  it.each([
    [{ state: 'unassigned' } as const, 'No display assigned'],
    [
      { state: 'connected', display: projector } as const,
      'EPSON PJ · 1920 × 1080',
    ],
    [{ state: 'missing' } as const, 'EPSON PJ is not connected'],
    [
      {
        state: 'changed',
        display: { ...projector, width: 1280, height: 720 },
      } as const,
      'EPSON PJ came back as 1280 × 720: choose it again',
    ],
  ])('says how the display stands: %o', (connection, expected) => {
    expect(connectionLabel(connection, 'EPSON PJ')).toBe(expected);
  });

  it('names a changed display with no name by its ID', () => {
    expect(
      connectionLabel(
        {
          state: 'changed',
          display: { ...projector, label: '', width: 1280, height: 720 },
        },
        undefined,
      ),
    ).toBe('202 came back as 1280 × 720: choose it again');
  });

  it('says a missing display with no remembered name plainly', () => {
    expect(connectionLabel({ state: 'missing' }, '')).toBe(
      'The assigned display is not connected.',
    );
  });

  it('gives each activity words and a shape', () => {
    expect([activityShape('active'), activityLabel('active')]).toEqual([
      '●',
      'Active',
    ]);
    expect(activityLabel('review')).toBe('Ready to review');
  });

  it('says why projection cannot start', () => {
    expect(problemLabel('in-use')).toBe(
      'Another output is projecting on this display.',
    );
  });

  it('names an output, and none once it is gone', () => {
    const project = createNewProject(sequentialIds());
    const output = project.projectionArrangement.outputDestinations[0]!;
    expect(outputNamed(project, output.id)).toBe(output.name);
    expect(outputNamed(project, 'gone')).toBeUndefined();
  });
});
