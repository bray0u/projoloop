import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLES = path.join(import.meta.dirname, '..', 'styles');
const sheet = (name: string) => readFileSync(path.join(STYLES, name), 'utf8');

const imports = [
  ...sheet('index.css').matchAll(/@import '\.\/([\w/-]+\.css)';/g),
].map((found) => String(found[1]));

function importedAt(name: string): number {
  const at = imports.indexOf(name);
  expect(at, `index.css imports ${name}`).toBeGreaterThanOrEqual(0);
  return at;
}

function ruleAt(text: string, selector: string): number {
  const at = text.indexOf(`\n${selector} {`);
  expect(at, `the rule ${selector}`).toBeGreaterThanOrEqual(0);
  return at;
}

describe('the order of the kit sheets', () => {
  it('imports recess.css after buttons.css, whose background it replaces', () => {
    expect(importedAt('kit/recess.css')).toBeGreaterThan(
      importedAt('kit/buttons.css'),
    );
  });

  it.each([
    'kit/buttons.css',
    'kit/button-group.css',
    'kit/slabs.css',
    'kit/select.css',
    'kit/tabs.css',
  ])('imports chosen.css after %s, whose idle look it replaces', (name) => {
    expect(importedAt('kit/chosen.css')).toBeGreaterThan(importedAt(name));
  });

  it('writes the selected tab before the focused tab, so the focus line wins', () => {
    const tabs = sheet('kit/tabs.css');
    expect(ruleAt(tabs, ".tab[aria-selected='true']")).toBeLessThan(
      ruleAt(tabs, '.tab:focus-visible'),
    );
  });
});
