import path from 'node:path';

const BREAKS = new Set(['&&', '||', ';', '|', '&', '\n', '(', ')']);

/**
 * @param {string} command
 * @param {boolean} [escapes]
 * @returns {string[][]}
 */
export function simpleCommands(command, escapes = true) {
  /** @type {string[][]} */
  const found = [];
  /** @type {string[]} */
  let words = [];
  let word = '';
  let open = false;
  let quote = '';
  const endWord = () => {
    if (open) words.push(word);
    word = '';
    open = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) found.push(words);
    words = [];
  };
  const escaped = (/** @type {number} */ at) =>
    escapes && command.charAt(at) === '\\' && at + 1 < command.length;
  for (let at = 0; at < command.length; at++) {
    const c = command.charAt(at);
    if (quote) {
      if (c === quote) quote = '';
      else if (quote === '"' && escaped(at)) word += command.charAt(++at);
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      open = true;
    } else if (escaped(at)) {
      word += command.charAt(++at);
      open = true;
    } else if (BREAKS.has(command.slice(at, at + 2))) {
      endCommand();
      at++;
    } else if (BREAKS.has(c)) endCommand();
    else if (/\s/.test(c)) endWord();
    else {
      word += c;
      open = true;
    }
  }
  endCommand();
  return found;
}

/**
 * @typedef {{ command: string, escapes: boolean }} Shell
 */

const ASSIGNMENT = /^[A-Za-z_]\w*=/;

const HEREDOC = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\n|$)/g;

const BEFORE = new Set([
  '{',
  '!',
  'then',
  'do',
  'else',
  'command',
  'env',
  'exec',
  'time',
]);

/**
 * @param {Shell} shell
 * @param {string} program
 */
function runsOf({ command, escapes }, program) {
  const named = new RegExp(`(^|[\\\\/])${program}(\\.exe)?$`, 'i');
  const read = escapes ? command.replace(HEREDOC, '$3') : command;
  return simpleCommands(read, escapes).flatMap((words) => {
    const from = words.findIndex(
      (word) => !ASSIGNMENT.test(word) && !BEFORE.has(word),
    );
    return from >= 0 && named.test(words[from] ?? '')
      ? [words.slice(from + 1)]
      : [];
  });
}

const GIT_VALUED = new Set([
  '-c',
  '-C',
  '--git-dir',
  '--work-tree',
  '--namespace',
]);

/** @param {Shell} shell */
function gitRuns(shell) {
  return runsOf(shell, 'git').flatMap((args) => {
    let at = 0;
    while (at < args.length && (args[at] ?? '').startsWith('-')) {
      at += GIT_VALUED.has(args[at] ?? '') ? 2 : 1;
    }
    const sub = args[at];
    return sub === undefined
      ? []
      : [{ options: args.slice(0, at), sub, rest: args.slice(at + 1) }];
  });
}

const CLAUDE_IDENTITY = [
  'user.name=Claude',
  'user.email=noreply@anthropic.com',
];

/** @param {readonly string[]} options */
const setsClaude = (options) =>
  CLAUDE_IDENTITY.every((pair) =>
    options.some((word, at) => word === pair && options[at - 1] === '-c'),
  );

/** @param {Shell} shell */
const commitsAsSomeoneElse = (shell) =>
  gitRuns(shell).some(
    ({ options, sub }) => sub === 'commit' && !setsClaude(options),
  );

const NODE_SCRIPT_FLAGS = new Set(['-e', '--eval', '-p', '--print']);

const SHELL_MARKS = /[`$]/;

/** @param {Shell} shell */
const nodeEvalWithShellMarks = (shell) =>
  runsOf(shell, 'node').some((args) =>
    args.some((word, at) => {
      const script = args[at + 1];
      return (
        NODE_SCRIPT_FLAGS.has(word) &&
        script !== undefined &&
        (SHELL_MARKS.test(script) ||
          (shell.escapes && shell.command.includes('\\')))
      );
    }),
  );

const READS_TEXT = /\bGet-Content\b/i;

const WRITES_TEXT = /\b(Set-Content|Add-Content|Out-File)\b/i;

/** @param {Shell} shell */
const powerShellRewrite = (shell) =>
  !shell.escapes &&
  READS_TEXT.test(shell.command) &&
  WRITES_TEXT.test(shell.command);

const HOOKED = new Set(['am', 'commit', 'merge', 'pull', 'push', 'rebase']);

const COMMIT_SHORT = /^-[amsvqe]*n[amsvqe]*$/;

/** @param {Shell} shell */
const skipsHooks = (shell) =>
  gitRuns(shell).some(
    ({ sub, rest }) =>
      (HOOKED.has(sub) && rest.includes('--no-verify')) ||
      (sub === 'commit' && rest.some((word) => COMMIT_SHORT.test(word))),
  );

/** @param {Shell} shell */
const pushes = (shell) => gitRuns(shell).some(({ sub }) => sub === 'push');

/** @param {string} file */
const spelled = (file) =>
  path.posix
    .normalize(file.replaceAll('\\', '/').replace(/^\/([A-Za-z])\//, '$1:/'))
    .toLowerCase();

/**
 * @param {string} file
 * @param {string} home
 */
const inUbMode = (file, home) =>
  spelled(file).startsWith(`${spelled(home)}/.claude/skills/ub-mode/`);

const WRITERS = new Set(['Edit', 'Write', 'NotebookEdit']);

/**
 * @typedef {{ decision: 'deny' | 'ask', reason: string }} Decision
 * @typedef {(tool: string, input: Record<string, unknown>, home: string) => Decision | undefined} Rule
 */

/**
 * @param {(shell: Shell) => boolean} found
 * @param {Decision} decision
 * @returns {Rule}
 */
const onShell =
  (found, decision) =>
  (tool, { command }) =>
    (tool === 'Bash' || tool === 'PowerShell') &&
    typeof command === 'string' &&
    found({ command, escapes: tool === 'Bash' })
      ? decision
      : undefined;

/** @type {Record<string, Rule>} */
const RULES = {
  'no-verify': onShell(skipsHooks, {
    decision: 'deny',
    reason:
      'This git command skips the hooks (--no-verify). Run it without the flag; if a hook refuses, stop and tell the user.',
  }),
  'claude-identity': onShell(commitsAsSomeoneElse, {
    decision: 'deny',
    reason:
      'Commit as Claude: git -c user.name=Claude -c user.email=noreply@anthropic.com commit ... (the flags go before commit).',
  }),
  'shell-traps': onShell(
    (shell) => nodeEvalWithShellMarks(shell) || powerShellRewrite(shell),
    {
      decision: 'deny',
      reason:
        'This command garbles text on this machine: node -e with a backtick, $ or backslash, or a PowerShell Get-Content to Set-Content rewrite. Use the Edit tool, or a script written with the Write tool and run as node <path>.',
    },
  ),
  push: onShell(pushes, {
    decision: 'ask',
    reason: 'git push: the user decides each push.',
  }),
  'ub-mode': (tool, input, home) => {
    const file = input.file_path ?? input.notebook_path;
    return WRITERS.has(tool) && typeof file === 'string' && inUbMode(file, home)
      ? {
          decision: 'deny',
          reason:
            'ub-mode is installed from GitHub and is never edited. Propose an override to the user instead.',
        }
      : undefined;
  },
};

/**
 * @param {unknown} input
 * @param {readonly string[]} rules
 * @param {string} home
 * @returns {Decision | undefined}
 */
export function decide(input, rules, home) {
  if (typeof input !== 'object' || input === null) return undefined;
  const { tool_name: tool, tool_input: toolInput } =
    /** @type {{ tool_name?: unknown, tool_input?: unknown }} */ (input);
  if (typeof tool !== 'string') return undefined;
  if (typeof toolInput !== 'object' || toolInput === null) return undefined;
  const given = /** @type {Record<string, unknown>} */ (toolInput);
  for (const rule of rules) {
    const found = RULES[rule]?.(tool, given, home);
    if (found) return found;
  }
  return undefined;
}
