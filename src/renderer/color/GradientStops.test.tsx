import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderScene } from '../test-kit';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

describe('a Gradient’s stops', () => {
  it('puts each stop’s handle and color where the stop is along the bar', () => {
    const { layer } = renderScene({ select: 'source' });
    const { source } = layer();
    if (source.definitionId !== 'generated.gradient') {
      throw new Error('The new project’s layer is not a Gradient.');
    }
    const { stops } = source.parameters;
    expect(stops.length).toBeGreaterThan(1);
    const bar = screen
      .getByRole('img', { name: 'Gradient' })
      .style.getPropertyValue('--gradient');
    for (const [at, stop] of stops.entries()) {
      const place = `${String(stop.position * 100)}%`;
      expect(
        screen.getByRole('button', { name: `Stop ${String(at + 1)}` }).style
          .left,
      ).toBe(place);
      expect(bar).toContain(place);
    }
  });
});
