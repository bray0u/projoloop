import { describe, expect, it } from 'vitest';
import { decide, simpleCommands } from './decide.mjs';

const HOME = 'C:\\Users\\someone';

const bash = (command: string, rules: string[]) =>
  decide({ tool_name: 'Bash', tool_input: { command } }, rules, HOME)?.decision;

const edit = (file_path: string, tool_name = 'Edit') =>
  decide({ tool_name, tool_input: { file_path } }, ['ub-mode'], HOME)?.decision;

describe('a shell command, cut into its simple commands', () => {
  it('cuts at && || ; | and line ends, and keeps a quoted stretch whole', () => {
    expect(simpleCommands('cd x && git push; a | b || c\nd')).toEqual([
      ['cd', 'x'],
      ['git', 'push'],
      ['a'],
      ['b'],
      ['c'],
      ['d'],
    ]);
    expect(simpleCommands(`git commit -m "a && b; 'c'" -m 'd | "e"'`)).toEqual([
      ['git', 'commit', '-m', `a && b; 'c'`, '-m', 'd | "e"'],
    ]);
    expect(simpleCommands('a "b\\"c" d\\ e')).toEqual([['a', 'b"c', 'd e']]);
    expect(simpleCommands("a 'b\\c'")).toEqual([['a', 'b\\c']]);
    expect(simpleCommands('')).toEqual([]);
  });

  it('keeps a command handed over as text as one word, not followed', () => {
    expect(simpleCommands('bash -c "git push"')).toEqual([
      ['bash', '-c', 'git push'],
    ]);
    expect(simpleCommands("eval 'git push'")).toEqual([['eval', 'git push']]);
  });
});

describe('--no-verify on a git command', () => {
  const noVerify = (command: string) => bash(command, ['no-verify']);

  it('is refused, however git is reached', () => {
    for (const command of [
      'git push --no-verify',
      'git commit --no-verify -m x',
      'git -c user.name=Claude -c user.email=a@b commit -m x --no-verify',
      'cd repo && git -C other push origin dev --no-verify',
      'GIT_TRACE=1 git push --no-verify',
      '"C:/Program Files/Git/bin/git.exe" push --no-verify',
      'git commit -n -m x',
      'git merge --no-verify topic',
      '(cd repo && git push --no-verify)',
      'if true; then git commit --no-verify -m x; fi',
      'env GIT_TRACE=1 git push --no-verify',
      "cat <<'EOF' > a.txt\nnotes\nEOF\ngit push --no-verify",
      "git commit --no-verify -F - <<'EOF'\nmessage\nEOF",
      'cat <<EOF && git push --no-verify\nnotes\nEOF',
      'echo $(git push --no-verify)',
      'git commit -anm x',
    ]) {
      expect(noVerify(command), command).toBe('deny');
    }
  });

  it('lets pass a command that only names it, and a dry run of a push', () => {
    for (const command of [
      'git commit -m "never pass --no-verify"',
      `git commit -m "$(cat <<'EOF'\nno --no-verify here\nEOF\n)"`,
      'grep -rn -- --no-verify AGENTS.md',
      'echo git push --no-verify',
      'git push -n origin dev',
      'git commit -am x',
      'git log -n 3',
      "git commit -F - <<'EOF'\nWhy\n\ngit commit --no-verify is refused\nEOF",
      'cat <<EOF | tee notes.txt\ngit push --no-verify\nEOF\ngit status',
      'git grep -n -- --no-verify',
      'git log --grep --no-verify',
      'npm run lint -- --no-verify',
    ]) {
      expect(noVerify(command), command).toBeUndefined();
    }
  });
});

describe('a push', () => {
  const push = (command: string) => bash(command, ['push']);

  it('asks, however git is reached', () => {
    for (const command of [
      'git push',
      'git push origin main',
      'git -c user.name=Claude push',
      'cd x && git -C y --git-dir=z push -n',
      'git status; git push',
      '(cd x && git push)',
      '{ git push; }',
      'time git push',
    ]) {
      expect(push(command), command).toBe('ask');
    }
  });

  it('lets pass every other command', () => {
    for (const command of [
      'git status',
      'git commit -m "push later"',
      'git stash push',
      'node .claude/skills/publish-github/publish.mjs',
      'git -c push.default=simple log',
      'echo git push',
    ]) {
      expect(push(command), command).toBeUndefined();
    }
  });

  it('is not seen inside a command handed over as text', () => {
    for (const command of ['bash -c "git push"', "eval 'git push'"]) {
      expect(push(command), command).toBeUndefined();
    }
  });

  it('reads a PowerShell command, where a backslash is a plain character', () => {
    for (const command of [
      'git status; git push',
      '& "C:\\Program Files\\Git\\bin\\git.exe" push',
      'C:\\Git\\bin\\git.exe push',
    ]) {
      const found = decide(
        { tool_name: 'PowerShell', tool_input: { command } },
        ['push'],
        HOME,
      );
      expect(found?.decision, command).toBe('ask');
    }
    expect(bash('C:\\Git\\bin\\git.exe push', ['push'])).toBeUndefined();
  });
});

describe('a write under the ub-mode skill', () => {
  it('is refused, in every spelling of the path', () => {
    for (const file of [
      'C:\\Users\\someone\\.claude\\skills\\ub-mode\\SKILL.md',
      'c:/users/someone/.claude/skills/ub-mode/notes/a.md',
      '/c/Users/someone/.claude/skills/ub-mode/SKILL.md',
      'C:\\Users\\someone\\.claude\\skills\\other\\..\\ub-mode\\SKILL.md',
    ]) {
      expect(edit(file), file).toBe('deny');
    }
    expect(edit(`${HOME}\\.claude\\skills\\ub-mode\\SKILL.md`, 'Write')).toBe(
      'deny',
    );
    expect(
      decide(
        {
          tool_name: 'NotebookEdit',
          tool_input: {
            notebook_path: `${HOME}/.claude/skills/ub-mode/a.ipynb`,
          },
        },
        ['ub-mode'],
        HOME,
      )?.decision,
    ).toBe('deny');
  });

  it('lets pass a write elsewhere, and a read of the skill', () => {
    for (const file of [
      'C:\\Users\\someone\\.claude\\skills\\ub-mode-notes\\a.md',
      'C:\\Users\\someone\\.claude\\skills\\ub-tools-windows\\SKILL.md',
      'C:\\Users\\someone\\Repos\\x\\.claude\\skills\\ub-mode\\SKILL.md',
      'C:\\Users\\other\\.claude\\skills\\ub-mode\\SKILL.md',
    ]) {
      expect(edit(file), file).toBeUndefined();
    }
    expect(edit(`${HOME}\\.claude\\skills\\ub-mode\\SKILL.md`, 'Read')).toBe(
      undefined,
    );
  });
});

const powerShell = (command: string, rules: string[]) =>
  decide({ tool_name: 'PowerShell', tool_input: { command } }, rules, HOME)
    ?.decision;

describe('a commit not signed as Claude', () => {
  const identity = (command: string) => bash(command, ['claude-identity']);
  const flags = '-c user.name=Claude -c user.email=noreply@anthropic.com';

  it('is refused: no flags, one flag, or the flags after commit', () => {
    for (const command of [
      'git commit -m x',
      'cd repo && git add a && git commit -q -m x',
      'git -c user.name=Claude commit -m x',
      'git -c user.email=noreply@anthropic.com commit -m x',
      'git commit -c user.name=Claude -c user.email=noreply@anthropic.com -m x',
      'git -c user.name=Someone -c user.email=noreply@anthropic.com commit -m x',
      'git -c user.name=Claude -c user.email=claude@localhost commit -m x',
      'git -C user.name=Claude -c user.email=noreply@anthropic.com commit -m x',
      `git ${flags} commit -m x && git commit --amend --no-edit`,
      "git commit -F - <<'EOF'\nmessage\nEOF",
    ]) {
      expect(identity(command), command).toBe('deny');
    }
    expect(powerShell('git commit -m x', ['claude-identity'])).toBe('deny');
  });

  it('lets pass a commit with both flags before commit, and other commands', () => {
    for (const command of [
      `git ${flags} commit -m x`,
      `git -C repo ${flags} commit --amend --no-edit`,
      `cd repo && git add a && git ${flags} commit -q -F - <<'EOF'\ngit commit -m y\nEOF`,
      'git status',
      'git log --grep commit',
      'echo git commit',
      'git commit-tree HEAD^{tree}',
      'git rebase --exec "git commit --amend --no-edit" main',
    ]) {
      expect(identity(command), command).toBeUndefined();
    }
    expect(
      powerShell(`git ${flags} commit -m x`, ['claude-identity']),
    ).toBeUndefined();
  });
});

describe('a command that garbles text on this machine', () => {
  const traps = (command: string) => bash(command, ['shell-traps']);

  it('refuses node -e with a backtick, a $ or a backslash in Bash', () => {
    for (const command of [
      'node -e "console.log(`x`)"',
      "node -e 'const a = `b`'",
      'node --eval "process.env.$HOME"',
      'node -p "1 + $X"',
      'node -e "/\\d+/.test(a)"',
      "node -e 'a.replace(/\\b/, b)'",
      'cd repo && node -e "x" > "C:\\\\out.txt"',
    ]) {
      expect(traps(command), command).toBe('deny');
    }
  });

  it('refuses node -e with a backtick or a $ in PowerShell, not a backslash', () => {
    expect(powerShell('node -e "console.log($x)"', ['shell-traps'])).toBe(
      'deny',
    );
    expect(
      powerShell("node -e 'a' > C:\\Users\\x\\out.txt", ['shell-traps']),
    ).toBeUndefined();
  });

  it('refuses a PowerShell read-replace-write, in PowerShell only', () => {
    for (const command of [
      "(Get-Content a.md -Raw).Replace('x', 'y') | Set-Content -Encoding utf8 a.md",
      'get-content a.txt | ForEach-Object { $_ -replace "a", "b" } | out-file a.txt',
      'Get-Content a | Add-Content b',
    ]) {
      expect(powerShell(command, ['shell-traps']), command).toBe('deny');
    }
    expect(traps('echo Get-Content Set-Content')).toBeUndefined();
  });

  it('lets pass a plain node run and a PowerShell read', () => {
    for (const command of [
      'node -e "console.log(1)"',
      'node scripts/look.mjs out',
      'node C:/Users/x/script.mjs "a $b"',
      'node --version',
      'echo node -e "`x`"',
    ]) {
      expect(traps(command), command).toBeUndefined();
    }
    for (const command of [
      'Get-Content a.md -TotalCount 5',
      'Set-Content -Path a.txt -Value x -Encoding utf8',
    ]) {
      expect(powerShell(command, ['shell-traps']), command).toBeUndefined();
    }
  });
});

describe('the decision as a whole', () => {
  it('applies only the rules it is given, the first that speaks', () => {
    expect(bash('git push --no-verify', ['push'])).toBe('ask');
    expect(bash('git push --no-verify', ['no-verify', 'push'])).toBe('deny');
    expect(bash('git push --no-verify', [])).toBeUndefined();
    expect(
      bash('git push', ['shell-traps', 'ub-mode', 'unknown']),
    ).toBeUndefined();
  });

  it('gives a reason with each decision', () => {
    const found = decide(
      { tool_name: 'Bash', tool_input: { command: 'git push' } },
      ['push'],
      HOME,
    );
    expect(found?.reason).toMatch(/push/i);
  });

  it('says nothing on an input it cannot read', () => {
    for (const input of [undefined, null, 'x', {}, { tool_name: 'Bash' }]) {
      expect(
        decide(input, ['no-verify', 'push', 'shell-traps', 'ub-mode'], HOME),
      ).toBeUndefined();
    }
    expect(
      decide({ tool_name: 'Bash', tool_input: { command: 7 } }, ['push'], HOME),
    ).toBeUndefined();
  });
});
