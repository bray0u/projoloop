import { describe, expect, it } from 'vitest';
import type { Display } from '../../domain/bridge';
import {
  activationProblem,
  activityAfter,
  assignmentOf,
  connectionOf,
  isProjecting,
  type Activity,
  type Connection,
} from './projection-state';

const projector: Display = {
  id: '202',
  label: 'EPSON PJ',
  width: 1920,
  height: 1080,
  editor: false,
};

describe('connectionOf', () => {
  const assignment = assignmentOf(projector);

  it('is unassigned without an assignment', () => {
    expect(connectionOf(undefined, [projector])).toEqual({
      state: 'unassigned',
    });
  });

  it('is connected when the same display is there as assigned', () => {
    expect(connectionOf(assignment, [projector])).toEqual({
      state: 'connected',
      display: projector,
    });
  });

  it('is missing when the display is gone, even if another display is there', () => {
    const other = { ...projector, id: '303' };
    expect(connectionOf(assignment, [other])).toEqual({ state: 'missing' });
  });

  it.each([
    ['another name', { ...projector, label: 'Other PJ' }],
    ['another resolution', { ...projector, width: 1280, height: 720 }],
  ])('is changed when the display is back with %s', (_label, display) => {
    expect(connectionOf(assignment, [display])).toEqual({
      state: 'changed',
      display,
    });
  });
});

describe('activityAfter', () => {
  const connected: Connection = { state: 'connected', display: projector };
  const missing: Connection = { state: 'missing' };

  it.each<[Activity, Connection, Activity]>([
    ['active', missing, 'disconnected'],
    ['starting', missing, 'disconnected'],
    ['active', { state: 'changed', display: projector }, 'disconnected'],
    ['active', connected, 'active'],
    ['disconnected', connected, 'review'],
    ['disconnected', missing, 'disconnected'],
    ['review', missing, 'disconnected'],
    ['review', connected, 'review'],
    ['inactive', missing, 'inactive'],
    ['failed', connected, 'failed'],
  ])('turns %s into %s', (activity, connection, expected) => {
    expect(activityAfter(activity, connection)).toBe(expected);
  });
});

describe('activationProblem', () => {
  it('lets a connected display project', () => {
    expect(
      activationProblem({ state: 'connected', display: projector }, false),
    ).toBeUndefined();
  });

  it('refuses a display another output projects on', () => {
    expect(
      activationProblem({ state: 'connected', display: projector }, true),
    ).toBe('in-use');
  });

  it.each(['unassigned', 'missing'] as const)('refuses %s', (state) => {
    expect(activationProblem({ state }, false)).toBe(state);
  });

  it('refuses a display that changed until it is chosen again', () => {
    expect(
      activationProblem({ state: 'changed', display: projector }, false),
    ).toBe('changed');
  });
});

describe('isProjecting', () => {
  it.each<[Activity, boolean]>([
    ['active', true],
    ['starting', true],
    ['inactive', false],
    ['review', false],
    ['disconnected', false],
    ['failed', false],
  ])('%s: %s', (activity, expected) => {
    expect(isProjecting(activity)).toBe(expected);
  });
});
