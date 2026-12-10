import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';

const guard = path.join(import.meta.dirname, 'guard.mjs');

const run = (input: string) =>
  spawnSync(process.execPath, [guard, 'push'], { input, encoding: 'utf8' });

describe('the guard as Claude runs it', () => {
  it('answers a push with its decision', () => {
    const done = run(
      JSON.stringify({
        tool_name: 'Bash',
        tool_input: { command: 'git push' },
      }),
    );
    expect(done.status).toBe(0);
    expect(done.stdout).toContain('"permissionDecision":"ask"');
  });

  it('fails open: an input it cannot read blocks nothing and says nothing', () => {
    const done = run('not json');
    expect(done.status).toBe(0);
    expect(done.stdout).toBe('');
    expect(done.stderr).toBe('');
  });
});
