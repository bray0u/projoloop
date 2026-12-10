import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

const ExactLine = z.object({
  path: z.string(),
  median: z.number().nullable(),
  worst: z.number().nullable(),
});
export const StressRunFile = z.looseObject({
  total: z.string().nullable(),
  frames: z.string().nullable(),
  lines: z.array(z.array(z.string())),
  other: z.array(z.array(z.string())),
  exact: z
    .object({
      frame: z.object({
        median: z.number().nullable(),
        worst: z.number().nullable(),
      }),
      lines: z.array(ExactLine),
      other: z.array(ExactLine),
    })
    .optional(),
});

/**
 * @typedef {z.infer<typeof StressRunFile>} StressRun
 * @typedef {{ lines: Map<string, number>; frames: number }} Figures
 * @typedef {{ mean: number; half: number }} Margin
 * @typedef {Margin & { key: string; baseMean: number; missing: boolean }} Row
 */

const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201,
  2.179, 2.16, 2.145, 2.131,
];

const FRAME = 'Frame (median)';

/**
 * @param {string} name
 * @param {string} fallback
 */
function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? fallback : (process.argv[at + 1] ?? fallback);
}

const repo = process.cwd();
const base = option('base', 'HEAD');
const pairs = Number(option('pairs', '6'));
const gpu = option('gpu', 'low-power');
const quality = option('quality', 'balanced');
const work = path.join(tmpdir(), 'projoloop-compare');
const baseDir = path.join(work, 'base');
const at = new Date().toISOString().replaceAll(':', '-');
const runsDir = path.join(repo, 'stress-results', `compare-${at}`);

/**
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string; env?: NodeJS.ProcessEnv }} [options]
 */
function run(command, args, options = {}) {
  const done = spawnSync(command, args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    ...options,
  });
  if (done.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed:\n${done.stdout}\n${done.stderr}`,
    );
  }
  return done.stdout.trim();
}

/** @param {string[]} args */
const git = (...args) => run('git', args, { cwd: repo });

function removeBase() {
  const link = path.join(baseDir, 'node_modules');
  if (existsSync(link)) {
    run('cmd', ['/c', 'rmdir', `"${link}"`]);
    if (existsSync(link)) throw new Error(`Could not unlink ${link}.`);
  }
  if (existsSync(baseDir)) git('worktree', 'remove', '--force', baseDir);
  git('worktree', 'prune');
}

/**
 * @param {string} folder
 * @param {string} file
 * @returns {StressRun}
 */
function stressRun(folder, file) {
  run('npx', ['playwright', 'test', 'e2e/stress.spec.ts'], {
    cwd: repo,
    env: {
      ...process.env,
      PROJOLOOP_STRESS_GPU: gpu,
      PROJOLOOP_STRESS_QUALITY: quality,
      PROJOLOOP_APP_DIR: folder,
      PROJOLOOP_STRESS_OUT: file,
    },
  });
  return StressRunFile.parse(parseJson(readFileSync(file, 'utf8')));
}

/** @param {string} text @returns {unknown} */
function parseJson(text) {
  return JSON.parse(text);
}

/**
 * @param {StressRun} result
 */
const hasExact = (result) => (result.exact?.lines.length ?? 0) > 0;

/** @param {string | null | undefined} text */
const msIn = (text) => Number(/([\d.]+) ms/.exec(text ?? '')?.[1] ?? NaN);

/**
 * @param {NonNullable<StressRun['exact']>} exact
 * @returns {Map<string, number>}
 */
function exactLines(exact) {
  return new Map([
    [FRAME, exact.frame.median ?? NaN],
    ...[...exact.lines, ...exact.other].map(
      (line) =>
        /** @type {[string, number]} */ ([line.path, line.median ?? NaN]),
    ),
  ]);
}

/**
 * @param {StressRun} result
 * @returns {Map<string, number>}
 */
function roundedLines(result) {
  const lines = new Map([[FRAME, msIn(result.total)]]);
  /** @type {string[]} */
  const heads = [];
  for (const row of [...result.lines.slice(1), ...result.other]) {
    const [name = '', median] = row;
    if (row.length === 1) heads.splice(0, heads.length, name);
    else lines.set([...heads, name].join(' > '), msIn(median));
  }
  return lines;
}

/**
 * @param {StressRun} result
 * @param {boolean} exact
 * @returns {Figures}
 */
function figures(result, exact) {
  const lines =
    exact && result.exact ? exactLines(result.exact) : roundedLines(result);
  const frames = Number(/(\d+)/.exec(result.frames ?? '')?.[1] ?? NaN);
  return { lines, frames };
}

/**
 * @param {number[]} differences
 * @returns {Margin}
 */
export function margin(differences) {
  const n = differences.length;
  const mean = differences.reduce((sum, d) => sum + d, 0) / n;
  const variance =
    differences.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (n - 1);
  const t = T95[Math.min(n - 2, T95.length - 1)] ?? 2;
  return { mean, half: t * Math.sqrt(variance / n) };
}

/**
 * @param {{ base: StressRun; next: StressRun }[]} runs
 */
export function compare(runs) {
  const exact = runs.every(
    ({ base, next }) => hasExact(base) && hasExact(next),
  );
  const sides = runs.map(({ base, next }) => ({
    base: figures(base, exact),
    next: figures(next, exact),
  }));
  const keys = new Set(
    sides.flatMap(({ base, next }) => [
      ...base.lines.keys(),
      ...next.lines.keys(),
    ]),
  );
  /** @type {Row[]} */
  const rows = [...keys].map((key) => {
    const missing = sides.some(
      ({ base, next }) => !base.lines.has(key) || !next.lines.has(key),
    );
    /** @param {Figures} side */
    const of = (side) => side.lines.get(key) ?? 0;
    const baseMean =
      sides.reduce((sum, { base }) => sum + of(base), 0) / sides.length;
    return {
      key,
      baseMean,
      missing,
      ...margin(sides.map(({ base, next }) => of(next) - of(base))),
    };
  });
  const frames = margin(
    sides.map(({ base, next }) => next.frames - base.frames),
  );
  return { exact, rows, frames };
}

/** @param {number} value @param {number} [digits] */
const fixed = (value, digits = 2) => value.toFixed(digits);
/** @param {number} value @param {number} [digits] */
const signed = (value, digits = 2) =>
  `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
/** @param {Margin} value */
const proven = ({ mean, half }) => (Math.abs(mean) > half ? 'yes' : 'no');

/**
 * @param {Record<string, string | number | boolean>} header
 * @param {ReturnType<typeof compare>} result
 */
function report(header, { exact, rows, frames }) {
  /** @param {Row} row */
  const line = (row) =>
    `| ${row.key}${row.missing ? ' (missing on one side)' : ''} | ${fixed(row.baseMean)} | ${signed(row.mean)} ± ${fixed(row.half)} | ${proven(row)} |`;
  const frame = rows.find(({ key }) => key === FRAME);
  const others = rows
    .filter(({ key }) => key !== FRAME)
    .sort((a, b) => Math.abs(b.mean) - Math.abs(a.mean));
  return [
    `# Stress comparison ${String(header['at'])}`,
    '',
    `- Base: ${String(header['base'])}. New: ${String(header['next'])}${header['dirty'] ? ' and uncommitted changes' : ''}.`,
    `- GPU ${String(header['gpu'])}, Render quality ${String(header['quality'])}, ${String(header['pairs'])} pairs (order swapped every pair), one warm-up run thrown away.`,
    `- ${exact ? 'Unrounded times.' : 'Rounded times (0.1 ms): a build gives no unrounded ones.'}`,
    ...['PROJOLOOP_STRESS_SET', 'PROJOLOOP_STRESS_BYPASS']
      .filter((name) => process.env[name])
      .map((name) => `- ${name}=${String(process.env[name])}, both sides.`),
    '- Change: new minus base, in ms, the mean of the pairs ± its 95 % margin. Proven: the margin does not reach 0.',
    '',
    '| Line | Base (ms) | Change (ms) | Proven |',
    '|---|---|---|---|',
    ...(frame ? [line(frame)] : []),
    `| Frames drawn in 10 s | | ${signed(frames.mean, 1)} ± ${fixed(frames.half, 1)} | ${proven(frames)} |`,
    ...others.map(line),
    '',
  ].join('\n');
}

function main() {
  removeBase();
  mkdirSync(work, { recursive: true });
  mkdirSync(runsDir, { recursive: true });
  const header = {
    at,
    base: git('rev-parse', '--short', base),
    next: git('rev-parse', '--short', 'HEAD'),
    dirty: git('status', '--porcelain').length > 0,
    gpu,
    quality,
    pairs,
  };
  try {
    git('worktree', 'add', '--detach', baseDir, base);
    run('cmd', [
      '/c',
      'mklink',
      '/J',
      `"${path.join(baseDir, 'node_modules')}"`,
      `"${path.join(repo, 'node_modules')}"`,
    ]);
    console.log(`Building base ${header.base} and new ${header.next}…`);
    run('npm', ['run', 'build'], { cwd: baseDir });
    run('npm', ['run', 'build'], { cwd: repo });
    console.log('Warm-up run (thrown away)…');
    stressRun(repo, path.join(runsDir, 'warm-up.json'));
    /** @type {{ base: StressRun; next: StressRun }[]} */
    const runs = [];
    for (let pair = 1; pair <= pairs; pair++) {
      const order = pair % 2 === 1 ? ['base', 'next'] : ['next', 'base'];
      /** @type {Record<string, StressRun>} */
      const got = {};
      for (const side of order) {
        const folder = side === 'base' ? baseDir : repo;
        const file = path.join(runsDir, `${side}-${String(pair)}.json`);
        const result = stressRun(folder, file);
        got[side] = result;
        console.log(`pair ${String(pair)} ${side}: ${result.total ?? ''}`);
      }
      const [baseRun, nextRun] = [got['base'], got['next']];
      if (baseRun && nextRun) runs.push({ base: baseRun, next: nextRun });
    }
    const result = compare(runs);
    const text = report(header, result);
    writeFileSync(path.join(runsDir, 'report.md'), text);
    writeFileSync(
      path.join(runsDir, 'report.json'),
      `${JSON.stringify({ header, ...result }, null, 2)}\n`,
    );
    console.log(text);
    console.log(`Runs and report: ${runsDir}`);
  } finally {
    removeBase();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
