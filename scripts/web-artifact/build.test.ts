import { describe, expect, it } from 'vitest';
import { hits, privateTerms, reshape, run } from './build.mjs';

const built = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Projoloop</title>
    <script type="module" crossorigin src="./assets/index-1.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-1.css">
  </head>
  <body>
    <div id="page-note"></div>
    <div id="root"></div>
  </body>
</html>`;

describe('the interface as a page: the build', () => {
  it('reshapes the page: no document tags, title, sheet, body, script', () => {
    expect(reshape(built)).toBe(
      [
        '<title>Projoloop</title>',
        '<link rel="stylesheet" crossorigin href="./assets/index-1.css">',
        '<div id="page-note"></div>\n    <div id="root"></div>',
        '<script type="module" crossorigin src="./assets/index-1.js"></script>',
        '',
      ].join('\n'),
    );
  });

  it('gives an empty page for a file with no head and no body', () => {
    expect(reshape('<p>plain</p>').trim()).toBe('');
  });

  it('gives the note what to look at, escaped', () => {
    expect(reshape(built, 'the "Layers" panel & <tabs>')).toContain(
      '<div id="page-note" data-look="the &quot;Layers&quot; panel &amp; &lt;tabs>">',
    );
  });

  it('searches for the user name, the home and the project folder, with either slash', () => {
    expect(
      privateTerms({
        user: 'sam',
        home: 'C:\\Users\\sam',
        cwd: 'C:\\Users\\sam\\Repos\\app',
      }),
    ).toEqual([
      'sam',
      'C:/Users/sam',
      'C:\\Users\\sam',
      'C:/Users/sam/Repos/app',
      'C:\\Users\\sam\\Repos\\app',
    ]);
  });

  it('leaves out a term too short to mean anything', () => {
    expect(privateTerms({ user: 'al', home: '/home/al', cwd: '/x' })).toEqual([
      '/home/al',
      '\\home\\al',
    ]);
  });

  it('names each file that holds a term, whatever the case', () => {
    const files = [
      { name: 'page.html', text: '<div>clean</div>' },
      { name: 'assets/index.js', text: 'at c:/users/SAM/repos/app/src' },
    ];
    expect(hits(files, ['sam', 'C:/Users/sam'])).toEqual([
      'assets/index.js: sam',
      'assets/index.js: C:/Users/sam',
    ]);
    expect(hits([files[0] ?? { name: '', text: '' }], ['sam'])).toEqual([]);
  });
});

function parts(args: string[], script: string) {
  const held = new Map<string, string>();
  const out: string[] = [];
  const errors: string[] = [];
  return {
    held,
    out,
    errors,
    given: {
      args,
      build: () => {
        held.set('index.html', built);
        held.set('assets/index-1.js', script);
        return Promise.resolve();
      },
      disk: {
        read: (name: string) => held.get(name) ?? '',
        write: (name: string, text: string) => held.set(name, text),
        remove: (name: string) => held.delete(name),
        files: () => [...held].map(([name, text]) => ({ name, text })),
      },
      machine: { user: 'sam', home: 'C:\\Users\\sam', cwd: 'C:\\app' },
      log: (line: string) => out.push(line),
      error: (line: string) => errors.push(line),
    },
  };
}

describe('the interface as a page: the run', () => {
  it('leaves page.html in place of index.html and names the other files', async () => {
    const { given, held, out, errors } = parts([], 'draw()');
    expect(await run(given)).toBe(0);
    expect([...held.keys()].sort()).toEqual(['assets/index-1.js', 'page.html']);
    expect(held.get('page.html')).toBe(reshape(built));
    expect(out).toEqual([
      'Built dist/web: page.html and 1 files.',
      'assets/index-1.js',
    ]);
    expect(errors).toEqual([]);
  });

  it('gives the note what --look says', async () => {
    const { given, held } = parts(['--look', 'the tabs'], 'draw()');
    await run(given);
    expect(held.get('page.html')).toContain('data-look="the tabs"');
  });

  it('takes no look from another argument', async () => {
    const { given, held } = parts(['the tabs'], 'draw()');
    await run(given);
    expect(held.get('page.html')).not.toContain('data-look');
  });

  it('stops with 1 and names the file that names this computer', async () => {
    const { given, out, errors } = parts([], 'at C:/Users/sam/x');
    expect(await run(given)).toBe(1);
    expect(errors).toEqual([
      'Not to publish: a built file names this computer.',
      '  assets/index-1.js: sam',
      '  assets/index-1.js: C:/Users/sam',
    ]);
    expect(out).toEqual([]);
  });

  it('stops on a single name too', async () => {
    const { given, errors } = parts([], 'made by sam');
    expect(await run(given)).toBe(1);
    expect(errors).toEqual([
      'Not to publish: a built file names this computer.',
      '  assets/index-1.js: sam',
    ]);
  });
});
