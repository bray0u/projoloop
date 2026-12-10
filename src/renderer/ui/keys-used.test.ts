import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_KEYS } from '../../domain/app-keys';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const src = path.join(__dirname, '..', '..');
const LIST_FILES = ['domain/app-keys.ts', 'domain/strings.ts'];

function sources(): string {
  return ['renderer', 'main']
    .flatMap((dir) => walk(path.join(src, dir)))
    .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))
    .filter(
      (file) =>
        !LIST_FILES.includes(
          path.relative(src, file).split(path.sep).join('/'),
        ),
    )
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

describe('the keys list', () => {
  it('has no entry that no handler reads', () => {
    const code = sources();
    const unused = Object.keys(APP_KEYS).filter(
      (id) => !code.includes(`'${id}'`),
    );
    expect(unused).toEqual([]);
  });
});
