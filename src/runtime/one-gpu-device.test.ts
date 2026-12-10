import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Source = { name: string; text: string };

const SRC = path.join(import.meta.dirname, '..');

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const sources: Source[] = walk(SRC)
  .filter((file) => /\.tsx?$/.test(file) && !/\.(test|d)\.tsx?$/.test(file))
  .map((file) => ({
    name: path.relative(SRC, file).replaceAll('\\', '/'),
    text: readFileSync(file, 'utf8'),
  }));

const DEVICE_CALL = /\b(requestAdapter|requestDevice)\b/;
const RENDER_WORKER =
  /new\s+Worker\(\s*new\s+URL\(\s*['"][^'"]*\/render-worker\.ts['"]/g;

const deviceMakers = (files: readonly Source[]) =>
  files.filter(({ text }) => DEVICE_CALL.test(text)).map(({ name }) => name);

const renderWorkerMakers = (files: readonly Source[]) =>
  files.flatMap(({ name, text }) =>
    [...text.matchAll(RENDER_WORKER)].map(() => name),
  );

describe('one GPU device', () => {
  it('asks for an adapter and a device only in the scene renderer and the fake GPU', () => {
    expect(deviceMakers(sources).sort()).toEqual([
      'runtime/fake-gpu.ts',
      'runtime/scene-renderer.ts',
    ]);
  });

  it('starts the render worker once, in the window’s entry', () => {
    expect(renderWorkerMakers(sources)).toEqual(['renderer/main.tsx']);
  });

  it('finds a device call and each start of the render worker', () => {
    const worker =
      "new Worker(new URL('../runtime/render-worker.ts', import.meta.url))";
    const files = [
      { name: 'a.ts', text: 'await navigator.gpu.requestAdapter()' },
      { name: 'b.ts', text: 'adapter.requestDevice({})' },
      { name: 'c.ts', text: `${worker};\n${worker}` },
      {
        name: 'd.ts',
        text: "new Worker(new URL('./other.ts', import.meta.url))",
      },
    ];
    expect(deviceMakers(files)).toEqual(['a.ts', 'b.ts']);
    expect(renderWorkerMakers(files)).toEqual(['c.ts', 'c.ts']);
  });
});
