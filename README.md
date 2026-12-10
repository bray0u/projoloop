# Projoloop

Projoloop is a Windows app to compose and play visuals that react to music, on one screen or across projectors.

- Build a scene from layers: images, videos, playlists, a camera, text, gradients, and shaders pasted from Shadertoy.
- Add effects and masks, and let the audio, the beat, or a controller (keyboard, MIDI, game controller, OSC) drive any setting.
- Put the scene on a screen in one click, or map it onto surfaces with several projectors: corners, mesh warp, masks, edge blend.
- Play the show live: show presets, scenes arranged over time, and On Air, which protects the show from accidental edits.

![Prepare, with a sample scene](docs/images/prepare.png)

## Quick tour

A sample project, made in the app: every picture comes from its own shaders and text.

<table>
<tr>
<td width="50%"><b>Effects</b><br>45 effects in 8 families, stacked on a layer or a whole scene, many with ready-made looks.<br><img src="docs/images/tour/effects.png" alt="The Add effect picker"></td>
<td width="50%"><b>Masks</b><br>Cut a layer or an effect with a mask: a shape, a gradient, the picture's light or its movement.<br><img src="docs/images/tour/masks.png" alt="A soft ellipse mask on a shader layer"></td>
</tr>
<tr>
<td><b>Shaders</b><br>Paste GLSL from Shadertoy or ISF. Its constants become settings, like any other.<br><img src="docs/images/tour/shaders.png" alt="A pasted shader with two of its constants as settings"></td>
<td><b>Timeline</b><br>Animate any setting over bars and beats, with control points and a loop.<br><img src="docs/images/tour/timeline.png" alt="A layer's opacity animated over four bars"></td>
</tr>
<tr>
<td><b>Several surfaces and outputs</b><br>Each output holds its surfaces, and each surface starts with a scene.<br><img src="docs/images/tour/surfaces.png" alt="Two surfaces on one output, a second output beside"></td>
<td><b>Mapping</b><br>Fit a surface to its target: move its corners, or bend it with a mesh.<br><img src="docs/images/tour/mapping.png" alt="A surface bent with a 3 by 3 mesh"></td>
</tr>
<tr>
<td><b>Arrangements</b><br>Lay scenes out over bars, one track per surface, and play them.<br><img src="docs/images/tour/arrangement.png" alt="An arrangement playing on the stage"></td>
<td><b>Show presets</b><br>Store which scene each surface shows, and recall it from a pad.<br><img src="docs/images/tour/presets.png" alt="Two show presets and their pads"></td>
</tr>
<tr>
<td><b>Controllers</b><br>Bind a setting to a key, a MIDI control, a game controller or OSC.<br><img src="docs/images/tour/controllers.png" alt="A key bound to a layer's visibility"></td>
<td><b>Sound reaction</b><br>Let the beat, the audio level, or its lows, mids or highs drive a setting.<br><img src="docs/images/tour/reaction-settings.png" alt="The text's opacity set to react to the beat"></td>
</tr>
<tr>
<td><b>On the beat</b><br>Here, the text dims on every beat of the clock.<br><img src="docs/images/tour/reaction.png" alt="The text pulsing on the beat"></td>
<td><b>Remote</b><br>Run the show from a phone on the same Wi-Fi: Blackout, Auto, presets, arrangements.<br><img src="docs/images/tour/remote.png" alt="The phone page" width="240"></td>
</tr>
</table>

## What it needs

- Windows 11, 64-bit. Built and tested on Windows 10, which Microsoft no longer supports.
- A graphics card that runs WebGPU. If the preview says **Unavailable on this runtime**, the card or its driver lacks WebGPU.

## Get it

1. Download `Projoloop-<version>-win-x64.zip` from the **Releases** page of this repository (about 150 MB).
2. Unzip it anywhere. Nothing is installed.
3. Run `Projoloop/Projoloop.exe`.

The app is not signed. On the first start, Windows may show **Windows protected your PC**: click **More info**, then **Run anyway**.

## First steps

1. Click **New project**, then **Create**. The project opens in **Prepare** with one scene: one layer showing a gradient.
2. Click **+ Layer** to add an image, a video, a camera or text, and **Add effect** to change its look.
3. Click **Show on display…**, the projector sign at the bottom right of the preview, to put the scene on a second screen or a projector.
4. In **Run**, play scenes from pads, and go **On Air** for the show.

Every feature, with its settings and limits: [Features](docs/features/README.md).

## Known limits

- Windows only for now. The code is written to run on macOS too, but it has never been built or run on a Mac, and there is no macOS download.
- Hardware tried: an Intel Iris Xe laptop, a desktop with an NVIDIA GeForce GTX 1080 Ti, and a Logitech C920 webcam. Other graphics cards, cameras, and controllers are untested.

## Coming next

A selection, in no fixed order and with no dates:

- **More effects.**
- **More masks.**
- **Render to video:** play an arrangement into a video file.
- **More meters:** a beat clock in 3/4, 6/8 and other meters, not only 4/4.
- **One app's sound:** react to the audio of a single Windows app instead of the whole system.
- **Your own keys:** change the app's keyboard shortcuts.
- **Presets in the project:** save effect presets and saved shaders with the project, so they move with it to another computer.
- **Move masks:** move or copy a mask to another layer.
- **Smoother second screen:** a 144 Hz main screen no longer makes a 60 Hz output judder.
- **Steadier OSC:** a flood of OSC messages no longer slows the show.

## Feedback

Bug reports and ideas are welcome as issues. Pull requests are not taken for now.

## Disk use

Measured on Windows 10 with a GeForce GTX 1080 Ti in December 2026, on a project of six layers with effects, two of them 1080p videos:

- **On Air:** about 3 MB written to disk an hour, most of it when the app starts.
- **Editing:** about 8 MB an hour with one change every 10 seconds: the project is saved once each time you pause.
- **Open, not editing:** under 1 MB an hour.

Videos and pictures are only read, unless you import them into the project. A recording writes its own video file, which is not counted here.

## Build from source

Install Node 26, then run `npm install` and `npm run dev`. The full steps, the tests, and the portable zip: [Development setup](docs/features/development-setup.md).

## License

Projoloop is free software under the GNU General Public License, version 3 or (at your option) any later version: see [LICENSE](LICENSE). This repository holds its full source; each release is tagged with its version. The parts made by others and their licenses: [Third-party notices](THIRD_PARTY_NOTICES.md).

## How it was made

Projoloop is made by [bray0u](https://github.com/bray0u) working with AI coding assistants. The first documents that defined the project were written with Codex (OpenAI); the app itself is built with Claude Code (Anthropic). bray0u decides what to build and how it looks and behaves, and checks each feature by hand. Projoloop is bray0u's first full app made with AI. bray0u does not read the code. Tools and tests check it instead: unit tests, end-to-end tests that drive the built app, lint rules, and checks for complexity, copied code and test strength. The assistant writes the code, the tests and the docs, from plans the two refine together. Every change passes the unit tests, the end-to-end tests and the quality checks before it is kept.

## In numbers

Counted on 2026-12-10.

- Built from 2026-11-09 to 2026-12-10: 32 days, with commits on 32 of them.
- 3,193 commits: 2,978 by Claude, 215 by Codex. None reverted.
- The code in `src`: 1,178 files, 239,291 lines, tests included.
- 8,508 unit tests and 265 end-to-end tests.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/activity-dark.svg">
  <img alt="Commits per day, by kind" src="docs/images/activity-light.svg">
</picture>

A commit counts as its highest kind, by the files it changed: Code (`src` outside the tests, scripts, settings), then Tests, Docs, Planning (the to-do list and the handover). Codex counts apart.

Claude Code tokens, from the session logs of the two computers it ran on (2026-11-13 to 2026-12-10). Codex is not counted. The work ran on a Claude Max plan, about €90 a month, with two weekly-limit resets. The costs below are what the same tokens would cost at API prices, an estimate.

| Model | Answers | Cache read | Cache written | Uncached input | Output | Cost |
|---|--:|--:|--:|--:|--:|--:|
| Claude Opus 5.5 | 38,824 | 9.9 billion | 76.5 million | 84,778 | 26.2 million | $3,084 |
| Claude Fable 5.2 | 11,929 | 2.6 billion | 47.2 million | 27,014 | 12.7 million | $1,701 |
| Claude Sonnet 5.5 | 1,532 | 310 million | 5.8 million | 3,452 | 1.4 million | $65 |
| Claude Haiku 5.5 | 70 | 5.8 million | 1.8 million | 154 | 126,809 | under $1 |
| **Total** | **52,355** | **12.8 billion** | **131 million** | **115,398** | **40.4 million** | **$4,850** |

| Cost by kind | At API prices |
|---|--:|
| Cache reads | $2,529 |
| Cache writes | $1,275 |
| Output | $1,046 |
| Uncached input | under $1 |
| **Total** | **$4,850** |

Without the cache, the same tokens would cost about $63,000 at API prices. The cache cut the cost by 92%.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/output-per-line-dark.svg">
  <img alt="Output tokens per line of code added, each day" src="docs/images/output-per-line-light.svg">
</picture>

Each bar: the output tokens Claude Code wrote that day, divided by the lines added in `src` that day, tests included. Removed lines are not counted. A day with no line added, or no log left, has no bar.
