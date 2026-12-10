import { readFileSync } from 'node:fs';
import os from 'node:os';
import process from 'node:process';
import { decide } from './decide.mjs';

try {
  /** @type {unknown} */
  const input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  const found = decide(input, process.argv.slice(2), os.homedir());
  if (found) {
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: found.decision,
          permissionDecisionReason: found.reason,
        },
      }),
    );
  }
} catch {}
