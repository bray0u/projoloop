import { describe, expect, it } from 'vitest';
import { codeOf } from './comments-only.mjs';

const shader = (inside: string) =>
  `export const SHADER = /* wgsl */ \`\nfn main() {\n${inside}  return 1;\n}\n\`;\n`;

describe('the code of a file, without its comments', () => {
  it('drops the comments inside a template string (WGSL)', () => {
    expect(codeOf('a.ts', shader('  // one line\n  /* a block */\n'))).toBe(
      codeOf('a.ts', shader('')),
    );
  });

  it("keeps a URL's // inside a string", () => {
    expect(codeOf('a.ts', "const site = 'https://x';")).not.toBe(
      codeOf('a.ts', "const site = 'https://y';"),
    );
  });

  it('drops the comments of a plain script, and sees a code change', () => {
    expect(codeOf('a.mjs', '// note\nconst a = 1;')).toBe(
      codeOf('a.mjs', 'const a = 1;'),
    );
    expect(codeOf('a.mjs', 'const a = 1;')).not.toBe(
      codeOf('a.mjs', 'const a = 2;'),
    );
  });

  it('reads a style sheet by pattern', () => {
    expect(codeOf('a.css', '/* note */\na { color: red; }')).toBe(
      'a { color: red; }',
    );
  });
});
