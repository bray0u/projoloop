import { describe, expect, it } from 'vitest';
import { placeProblemText } from './place-text';

describe('placeProblemText', () => {
  it('says each problem in the form’s words', () => {
    expect(placeProblemText({ kind: 'empty' })).toBe('Type a name.');
    expect(placeProblemText({ kind: 'character', character: '/' })).toBe(
      'A name can’t hold "/".',
    );
    expect(placeProblemText({ kind: 'end' })).toBe(
      'A name can’t end with ".".',
    );
    expect(placeProblemText({ kind: 'reserved', name: 'CON' })).toBe(
      'Windows keeps the name CON.',
    );
    expect(placeProblemText({ kind: 'location' })).toBe(
      'Type a full path, like D:\\Shows.',
    );
    expect(placeProblemText({ kind: 'unreachable' })).toBe(
      'This location can’t be made.',
    );
    expect(placeProblemText({ kind: 'exists', name: 'Bidule' })).toBe(
      'Bidule is already in this location.',
    );
  });
});
