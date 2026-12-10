import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

const Recording = z.object({
  recorder: z.number().optional(),
  states: z.record(z.string(), z.string()),
  markup: z.record(z.string(), z.string()),
});

let folder = '';
let recording: z.infer<typeof Recording> = {
  states: {},
  markup: {},
};

beforeAll(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'record-markup-'));
  const outside = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')),
  );
  const run = spawnSync(
    process.execPath,
    [
      'node_modules/vitest/vitest.mjs',
      'run',
      '--config',
      'scripts/style-compare/record-fixture.config.ts',
    ],
    { env: { ...outside, RECORD_MARKUP: folder }, encoding: 'utf8' },
  );
  expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
  recording = Recording.parse(
    JSON.parse(
      readFileSync(
        path.join(
          folder,
          'scripts__style-compare__record-fixture.test.tsx.json',
        ),
        'utf8',
      ),
    ),
  );
}, 60_000);

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

function stepsOf(test: string) {
  const { states, markup } = recording;
  return Object.keys(states)
    .filter((key) => key.startsWith(`${test}::`))
    .sort((a, b) => Number(a.split('::')[1]) - Number(b.split('::')[1]))
    .map((key) => markup[states[key] ?? ''] ?? '');
}

describe('the markup recording for style-compare', () => {
  it('records at a click on a button, and the rendered markup at the end', () => {
    const steps = stepsOf('presses a button');
    expect(steps.some((html) => html.includes('Pressed 0'))).toBe(true);
    expect(steps.at(-1)).toContain('Pressed 1');
  });

  it('records once before each event on a plain element, the document and the window', () => {
    expect(
      stepsOf('hears a plain element, the document and the window').map(
        (html) => /Heard (\d+)/.exec(html)?.[1],
      ),
    ).toEqual(['0', '1', '2', '3']);
  });

  it('records no step while the page is empty', () => {
    expect(stepsOf('sends an event before anything renders')).toEqual([]);
  });

  it('names its recorder version, so the compare can refuse a mix', () => {
    expect(recording.recorder).toBe(2);
  });
});
