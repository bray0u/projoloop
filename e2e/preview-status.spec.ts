import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect } from '@playwright/test';
import {
  answerDialogs,
  createProject,
  prepareReady,
  previewDrawn,
} from './launch';
import { openApp, releaseApp, test } from './shared-app';

test('the preview never reads "Preview failed" while a new project opens', async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'projoloop-status-'));
  const { app, page } = await openApp();
  try {
    await answerDialogs(app, { folder: path.join(parent, 'Show') });
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      new MutationObserver(() => {
        const title = document.querySelector('.preview-status strong');
        if (title?.textContent && seen.at(-1) !== title.textContent) {
          seen.push(title.textContent);
        }
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
    await createProject(page, path.join(parent, 'Show'));
    await prepareReady(page);
    await previewDrawn(page);
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    const seen = await page.evaluate(
      () => (window as unknown as { seen: string[] }).seen,
    );
    expect(seen).not.toContain('Preview failed');
  } finally {
    await releaseApp();
    await rm(parent, { recursive: true, force: true });
  }
});
