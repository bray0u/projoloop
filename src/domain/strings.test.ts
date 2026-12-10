import { describe, expect, it } from 'vitest';
import { text } from './strings';

describe('text', () => {
  it('returns the catalog text for an ID', () => {
    expect(text('inspector.empty')).toBe('Nothing selected');
  });

  it('fills in named values', () => {
    expect(text('scene.source', { name: 'Gradient' })).toBe(
      'Visual source: Gradient',
    );
  });

  it('leaves a placeholder visible when its value is missing', () => {
    expect(text('preview.label')).toBe('Preview of {scene}');
    expect(text('preview.label', { other: 'x' })).toBe('Preview of {scene}');
  });

  it('fills in an empty value as nothing', () => {
    expect(text('preview.label', { scene: '' })).toBe('Preview of ');
  });
});
