import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main, withGuards, withoutGuards } from './install.mjs';

const mine = {
  matcher: 'Bash',
  hooks: [{ type: 'command', command: 'echo mine' }],
};

describe("the guards in the user's Claude settings", () => {
  it('adds them after the hooks already there and keeps every other key', () => {
    const settings = {
      env: { A: 'b' },
      advisorModel: 'fable',
      hooks: { Stop: [mine], PreToolUse: [mine] },
    };
    const next = withGuards(settings);
    expect(next.env).toEqual({ A: 'b' });
    expect(next.advisorModel).toBe('fable');
    expect(next.hooks?.Stop).toEqual([mine]);
    expect(next.hooks?.PreToolUse?.map((entry) => entry.matcher)).toEqual([
      'Bash',
      'Bash|PowerShell',
      'Edit|Write|NotebookEdit',
    ]);
    expect(
      next.hooks?.PreToolUse?.slice(1).map(
        (entry) => entry.hooks?.[0]?.command,
      ),
    ).toEqual([
      'node "$HOME/.claude/hooks/guard/guard.mjs" push',
      'node "$HOME/.claude/hooks/guard/guard.mjs" ub-mode',
    ]);
    expect(settings.hooks.PreToolUse).toEqual([mine]);
  });

  it('starts from settings with no hook', () => {
    expect(withGuards({ env: {} }).hooks?.PreToolUse).toHaveLength(2);
  });

  it('installed twice, they are there once', () => {
    const once = withGuards({ hooks: { PreToolUse: [mine] } });
    expect(withGuards(once)).toEqual(once);
  });

  it('removed, the settings are as before', () => {
    for (const settings of [
      { env: { A: 'b' } },
      { hooks: { PreToolUse: [mine] } },
      { env: {}, hooks: { Stop: [mine] } },
    ]) {
      expect(withoutGuards(withGuards(settings))).toEqual(settings);
    }
    expect(withoutGuards({ env: {} })).toEqual({ env: {} });
  });
});

describe('installing and removing in a home folder', () => {
  let home = '';
  const settings = () => path.join(home, '.claude', 'settings.json');
  const folder = () => path.join(home, '.claude', 'hooks', 'guard');

  beforeEach(() => {
    home = mkdtempSync(path.join(tmpdir(), 'guards-'));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    main([], home);
  });

  afterEach(() => {
    chmodSync(settings(), 0o644);
    rmSync(home, { recursive: true, force: true });
  });

  it('installs the scripts and names them, then removes both', () => {
    expect(existsSync(path.join(folder(), 'guard.mjs'))).toBe(true);
    expect(readFileSync(settings(), 'utf8')).toContain('guard.mjs');
    main(['--remove'], home);
    expect(existsSync(folder())).toBe(false);
    expect(readFileSync(settings(), 'utf8')).not.toContain('guard.mjs');
  });

  it('keeps the scripts when the settings cannot be written', () => {
    chmodSync(settings(), 0o444);
    expect(() => {
      main(['--remove'], home);
    }).toThrow();
    expect(existsSync(path.join(folder(), 'guard.mjs'))).toBe(true);
  });
});
