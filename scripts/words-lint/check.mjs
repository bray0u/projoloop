import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const BRITISH = /^(colour|behaviour|favour|grey|centre|centred|centring)/;

const SKIPPED =
  /^(native\/link\/vendor\/|tasks\/archive\/|scripts\/words-lint\/|package-lock\.json$)|\.(snap|png|jpg|ico)$/;

const WORDS = /[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g;

const QUOTED = /"[^"\n]*"|“[^”\n]*”/g;

/**
 * @param {string} text
 * @param {{ quotes?: boolean }} [options]
 * @returns {{ line: number, word: string }[]}
 */
export function britishWords(text, { quotes = false } = {}) {
  return text.split(/\r?\n/).flatMap((content, at) => {
    const read = quotes ? content.replace(QUOTED, '') : content;
    return (read.match(WORDS) ?? [])
      .filter((word) => BRITISH.test(word.toLowerCase()))
      .map((word) => ({ line: at + 1, word }));
  });
}

/** @param {string} file */
export const isRead = (file) => !SKIPPED.test(file);

/** @param {string} file */
export const isProse = (file) => file.endsWith('.md');

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
    .split('\n')
    .filter((file) => file && isRead(file));
  let count = 0;
  for (const file of files) {
    const found = britishWords(readFileSync(file, 'utf8'), {
      quotes: isProse(file),
    });
    for (const { line, word } of found) {
      console.error(`${file}:${String(line)}: "${word}" is British spelling`);
    }
    count += found.length;
  }
  if (count > 0) {
    console.error(`words lint: ${String(count)} to fix (US English)`);
    process.exit(1);
  }
}
