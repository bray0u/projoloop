import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EDITOR_BACKGROUND_COLOR } from './editor-window';

describe('EDITOR_BACKGROUND_COLOR', () => {
  it('is the page background of the interface, so the window opens without a flash', async () => {
    const tokens = await readFile(
      path.join(import.meta.dirname, '..', 'renderer', 'styles', 'tokens.css'),
      'utf8',
    );
    const found = /^\s*--bg:\s*(#[0-9a-f]+);/im.exec(tokens);
    expect(found?.[1]).toBe(EDITOR_BACKGROUND_COLOR);
  });
});
