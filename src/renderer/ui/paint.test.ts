import { describe, expect, it } from 'vitest';
import { painted } from './paint';

describe('a painted slider', () => {
  it('shows every hue on a Hue track, its handle the hue chosen', () => {
    const { track, thumb } = painted('hue', 120, {});
    expect(track).toMatch(/^linear-gradient\(to right, hsl\(0 /);
    expect(track).toContain('hsl(360 ');
    expect(thumb).toBe('hsl(120 100% 50%)');
  });

  it('shows what red becomes on a Hue shift track: cyan, red, cyan', () => {
    const { track, thumb } = painted('hue-shift', -90, {});
    const stops = track.match(/hsl\(\d+/g);
    expect(stops?.[0]).toBe('hsl(180');
    expect(stops?.at(-1)).toBe('hsl(180');
    expect(stops).toContain('hsl(0');
    expect(thumb).toBe('hsl(270 100% 50%)');
  });

  it('runs a Saturation track from gray to the sibling Hue, its handle the color now', () => {
    const { track, thumb } = painted('saturation', 0.5, { hue: 200 });
    expect(track).toBe(
      'linear-gradient(to right, hsl(200 0% 50%), hsl(200 100% 50%))',
    );
    expect(thumb).toBe('hsl(200 50% 50%)');
  });
});

describe('painted tracks, closely', () => {
  it('runs a Hue track up through the hues, 60 degrees a stop', () => {
    const stops = painted('hue', 0, {}).track.match(/hsl\(\d+/g);
    expect(stops).toEqual([
      'hsl(0',
      'hsl(60',
      'hsl(120',
      'hsl(180',
      'hsl(240',
      'hsl(300',
      'hsl(360',
    ]);
  });

  it('starts a Saturation track from red with no sibling Hue', () => {
    expect(painted('saturation', 0.5, {}).thumb).toBe('hsl(0 50% 50%)');
  });
});
