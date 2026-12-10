import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { afterAll, afterEach, expect } from 'vitest';

const folder = process.env.RECORD_MARKUP ?? '';
const states: Record<string, string> = {};
const markup: Record<string, string> = {};
let test = '';
let step = 0;

function record() {
  const name = expect.getState().currentTestName;
  if (name === undefined) return;
  const html = document.body.innerHTML;
  if (html === '') return;
  if (name !== test) {
    test = name;
    step = 0;
  }
  const hash = createHash('sha1').update(html).digest('hex').slice(0, 16);
  markup[hash] = html;
  states[`${name}::${String(step)}`] = hash;
  step += 1;
}

function eventTarget(): object {
  for (
    let at = Object.getPrototypeOf(document) as object | null;
    at !== null;
    at = Object.getPrototypeOf(at) as object | null
  )
    if (Object.hasOwn(at, 'dispatchEvent')) return at;
  throw new Error(
    'style-compare: happy-dom has no dispatchEvent up from the document',
  );
}

function recordFirst(owner: object) {
  const original = Reflect.get(
    owner,
    'dispatchEvent',
  ) as EventTarget['dispatchEvent'];
  Object.defineProperty(owner, 'dispatchEvent', {
    configurable: true,
    writable: true,
    value(this: EventTarget, event: Event): boolean {
      if (event.eventPhase === Event.NONE) record();
      return original.call(this, event);
    },
  });
}

recordFirst(eventTarget());
recordFirst(globalThis);

afterEach(record);

afterAll(() => {
  const file = path
    .relative(process.cwd(), expect.getState().testPath ?? 'unknown')
    .split(path.sep)
    .join('/');
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, `${file.replaceAll('/', '__')}.json`),
    JSON.stringify({ recorder: 2, file, states, markup }),
  );
});
