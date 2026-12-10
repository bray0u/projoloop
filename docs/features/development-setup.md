# Development setup

What it does: the repository builds, runs, and tests the Projoloop desktop app. What the app itself can do is described in the other feature documents, starting with the [Scene view](scene-view.md).

## How to use it

1. Install Node 26 (the version in `.nvmrc`).
2. Run `npm install`.
3. Once per clone, run `node scripts/comment-check/check.mjs --install`. It adds a git pre-commit hook that refuses a comment in the code. It never overwrites another pre-commit hook. `npm test` fails until it is there.
4. Run `npm run dev`. A window titled "Projoloop" opens on the Scene view.
5. Edit a file in `src/renderer/` and save. The window updates without a restart.

To run the built app instead: `npm run build`, then `npm start`.

### Make the portable app

1. Run `npm run dist`. It builds the app and the Ableton Link add-on (Visual Studio Build Tools with the C++ workload, and Python), then packs them. It stops with the compiler's message if the add-on does not build.
2. The zip lands in `release/`: `Projoloop-<version>-win-x64.zip` (147 MB; 313 MB unzipped, measured with 0.1.0).
3. Unzip it anywhere and run `Projoloop/Projoloop.exe`. Nothing is installed.
4. To update: unzip the new version over the old folder, or copy the old folder's `Projoloop Data` into the new one. That folder holds this computer's settings: recent projects, the startup choice, column widths, the tooltip delay.

The app is not signed: Windows may warn once on a zip downloaded from the internet (**Windows protected your PC**, **More info**, **Run anyway**). The zip holds English only of Electron's interface languages, Electron's own license files, `THIRD_PARTY_NOTICES.md`, and a `licenses` folder: Projoloop's license, the license file of each package in `dependencies`, Link's and asio's. `npm run dist` stops when one of them is missing. `dist/web` and the `dist/.*` files stay out.

The icon is drawn in `assets/icon/projoloop.svg`. After changing it, run `node scripts/make-icon.mjs`: it draws `projoloop.ico` at each Windows size.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app with fast reload |
| `npm run build` | Builds the app into `dist/` |
| `npm start` | Starts the built app |
| `npm run dist` | Makes the portable Windows app as a zip in `release/` |
| `npm run typecheck` | Checks types |
| `npm run lint` | Checks code rules, including that `src/domain/` stays pure; the style sheets; US spelling in the tracked files |
| `npm run format:check` | Checks formatting (`npm run format` fixes it) |
| `npm test` | Runs the unit and interface tests (`npm run coverage` adds a coverage report) |
| `npm run e2e` | Runs the smoke tests against the built app; build first |

### e2e tests

- A full `npm run e2e` takes about 9 min on the desktop (measured 2026-12-07, 235 tests).
- The tests of one spec file share one running app: between two tests the project closes and the page reloads. A test that changes a setting of this computer gets an app of its own.
- If the run prints **The shared app did not reset**, a test left something behind: the next test started a fresh app. Nothing failed, but the run gets slower.
- To keep the test windows off the screen you work on, set `PROJOLOOP_E2E_DISPLAY=2`: each window moves to the second display as it opens. In PowerShell: `$env:PROJOLOOP_E2E_DISPLAY = '2'`. A full run there took 9.8 min on the desktop (2026-12-08, 241 tests).
- A failed test that read the preview leaves its last captured picture and values in its `test-results` folder (`last-picture-read.png` and `.json`).
- Writing a new spec: take `test`, `openApp` and `releaseApp` from `e2e/shared-app.ts`. `npm test` fails when a spec starts an app any other way without being listed in `e2e/shared-app.test.ts`.

## Guards for Claude Code

Hooks stop Claude Code before a tool call. The script is `scripts/claude-hooks/`.

| Guard | What it does | Where it is set |
|---|---|---|
| `--no-verify` on a git command | Refused | `.claude/settings.json` (this project) |
| An Edit or Write that adds a comment to the code | Refused, with each comment's file and line | `.claude/settings.json` (this project) |
| `git push` | Asks you | `~/.claude/settings.json` (every project) |
| A write under the `ub-mode` skill | Refused | `~/.claude/settings.json` |

- Install or update the three global guards: `node scripts/claude-hooks/install.mjs`. It keeps the settings from before once, as `settings.json.before-guards`.
- Take them out: `node scripts/claude-hooks/install.mjs --remove`.
- `.gitattributes` keeps every text file in LF line endings in every checkout.

## GitHub

The private repository holds two branches:

| Branch | Holds |
| --- | --- |
| `dev` | The full work history, backed up from the development machine |
| `main` | Clean snapshots of the app, one commit per publish |

- Each backup first runs `typecheck`, `lint`, `format:check`, `test`, and `build`. A commit that passes all five carries a `verified-<date>` tag. A commit without the tag did not pass, or was not checked.
- A release adds a version tag such as `v0.1.0` to a verified commit.
- The full `e2e` suite is not part of these checks.

## Safety

- The built app loads only its own files, from `app://`. Dev mode loads the local Vite dev server instead; a packaged build never does.
- The window cannot open other windows or navigate away.
- Every permission request (camera, microphone, and so on) is denied until a feature needs one.
- Projoloop needs WebGPU; there is no fallback. Without it the preview says **Unavailable on this runtime**.

## Limits

- The portable zip is Windows x64 only. A Windows on ARM computer runs it through Windows' x64 emulation. The macOS app is owed until a Mac is available.
- Giving the zip to other people brings the duties of Ableton Link's GPL license: see `THIRD_PARTY_NOTICES.md`.
- No browser (GitHub Pages) build yet.
- The GitHub Actions workflow for Windows and macOS is written but not in use: the checks run on the development machine, on Windows only.
- Not yet run on macOS.
- The guards bind Claude Code only. They do not read a command passed as text (`bash -c "..."`), and do not see a shell command that writes a file. The pre-commit hook still refuses a comment written that way.
- A plain `npx eslint` cannot refuse a blanket `/* eslint-disable */`: it switches off the comment rule too. The comment check (`npm test`, the pre-commit hook) ignores inline disables and refuses it.
