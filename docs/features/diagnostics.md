# Diagnostics: where frame time goes

What it does: shows how the time of one frame is shared out: sources and layers, effects, the outputs, and the app's own work. As totals that stay current in **Run**, as a short capture that lists every layer, source, and effect of the show or of one scene, and as a small live graph that says what limits the frame.

## How to use it

### Totals, in Run

1. Click **Run**, then the **Health** tab, and turn on **Full details**.
2. **Performance** lists, each in ms and as a share of one frame of your display, or of the **Frame rate** in Settings when it is lower (33.3 ms at 30 fps):
   - **One frame**: everything below, added up, against the frame's length ("3.8 ms of 16.7 ms at 60 fps · 23%"). Under it, one bar shows the parts side by side, each in its own color, with a mark at the frame's length. Past the mark, the overrun is orange, with the warning sign and **Over budget**.
   - **Sources and layers**, **Effects and masks**, **Mapping onto the outputs**: the GPU's time for those draws.
   - **Between draws**: the GPU's time between two draws, as one number.
   - **Preparing the frame**: the renderer's own time.
   - **GPU behind**: the time from a frame sent to the GPU to its work done, and how many frames that is ("13.0 ms · 0.8 frames"). It is not part of **One frame**: it overlaps the parts. From 1.5 frames behind (25 ms at 60 fps), the warning sign shows: a video froze at 1.7 frames, against 0.8 in a smooth show.
   - **The app's own work**: reactions, Timeline, controllers, and beat detection.
   - **Video and camera sources**: for each one playing, the frames arriving a second against its own rate, the frames skipped, and the app's time per frame.
3. A square in each part's color comes before its name, the same color as in the bar.
4. The lines never move. Values change in place about twice a second.
5. **Copy**, at the right of the heading, puts the totals of this moment on the clipboard (see "What Copy gives").

### A capture of the whole show, in Run

1. In Run's **Health** tab, find **Frame time capture**.
2. Its first line reads **Start capture for**, with **2 s**, **5 s**, and **10 s**. A click starts the capture at once. On Air, it asks first and says the load it adds.
3. While it runs, the same line reads "Capturing The whole show · 3 s left", with **Stop capture**. The last result stays below until the new one ends.
4. When the time is up, the result shows:
   - The total line: median frame, worst frame, and the frame's length.
   - A graph of every frame over the capture. The dashed line is one frame's length; a frame longer than that is orange, and the worst frame says its time.
   - Under the graph at the right: **Sort by cost** (bars from long to short) and **Copy**.
   - The list: each scene, its layers (top first, as in the Layers panel), each layer's source, its effects, and **Blend into the scene**; then **Outputs** and **Between draws**. Each line has its **Median**, its **Worst** frame, and its share of one frame (**Budget**), with a bar in its part's color. All bars share one scale; the list's caption says it ("a full bar is 10%").
5. Under the list: how many frames were drawn, **Preparing the frame**, **GPU behind**, **The app's own work**, and the video and camera sources. **GPU behind** gives its **Median** and **Worst**, and in **Budget** how many frames the median is ("1.7 frames"), with the warning sign from 1.5 frames.

### A capture of one scene, in Prepare

1. In Prepare, open the **Cost** tab of the **Inspector**: the last tab, for a layer and for an effect.
2. The same first line, **Start capture for**, measures the scene you are editing only. The list has no Outputs part.
3. The lines of the selected layer or effect are in bold on a lighter band. Select something else and open its Cost tab: the same capture, with its lines marked.
4. Opening another tab, or another workspace, does not stop a running capture.

### Stopping a capture

**Stop capture** is on the capture's first line, in the Cost tab and in Run's Health tab. A stopped capture keeps nothing of itself; the result before it comes back.

### The performance graph, in Prepare and Run

1. Turn it on in **Settings > Render > Performance graph**. It is off by default and kept for this computer.
2. It shows under Prepare's preview, and at the top of Run's right column, above its tabs. Map has none.
3. Each column is one frame: **Preparing the frame** (olive) at the foot, the GPU's time (blue) on top. A frame past the dashed line (one frame's length) shows the overrun in orange above it, so the colors under the line still tell the cause.
4. The graph takes the room the readings leave it. A column is about 0.1 s: a wider column shows more seconds; the newest frame is at the right. Drag the column's border and it follows.
5. Beside it: **GPU** over **VRAM**, **CPU** over **RAM**, about twice a second.
6. At the right, one word names what limits the frame, with the warning sign, and nothing while the frame fits:
   - **GPU**: the GPU's time passes one frame, or its load is 95% or more.
   - **CPU**: Preparing the frame and the app's own work pass one frame.
   - **Video**: a video gets under 90% of its own frames, or the GPU's video decoder is 90% busy or more.
   - **Memory**: under 10% of the computer's memory is free.
7. A click opens Run, **Show health**, turns **Full details** on, and scrolls to **Performance**.

### What Copy gives

Copy puts tab-separated text on the clipboard, ready for a spreadsheet or a message:

- A first line saying what it is: "Scene 1 · scene · 5 s capture · 60 fps · Render quality Balanced", or "Show · live totals · 60 fps · Render quality Balanced".
- Then a column heading line and one line per item, under its full name ("Scene 1 · Layer 2 · Blur"), times in ms with two decimals.
- A time under 0.1 ms reads **< 0.1**. What cannot be measured says so.
- The icon turns into a check for 1.5 s. Nothing else pops up.

## Settings

| Setting | What it does |
| --- | --- |
| **Full details** (Show health) | Shows Performance. Frame times are measured only while that list is on screen. |
| **Start capture for** 2 s, 5 s, 10 s | Starts a capture of that length at once. |
| **Sort by cost** | Lists a finished capture by median time, the costliest first, each line under its full name. Pressed while on. |
| **Settings > Render > Performance graph** | Shows the live graph under Prepare's preview and at the top of Run's side column. Off by default; kept for this computer. |

## Reading the numbers

- Costs are **per drawn frame**. The app draws a frame only when the picture changes; a still scene draws none, and its lines read **No frame drawn**, never 0 ms. Nothing is drawn just to be measured.
- A time under 0.1 ms reads **< 0.1 ms**.
- A capture's **Median frame** is the sum of its lines' medians, so the list adds up. **Worst frame** is the largest single frame.
- A full bar is the largest line rounded up to 5% (never under 5%, never over 100%). Compare two captures by their numbers, not by their bars' lengths.
- The capture's graph shows at most 120 columns; with more frames, a column shows the worst of its frames.
- An effect whose values change nothing (Amount at 0, for one) is not drawn, so it has no line, like a bypassed one.
- A layer hidden by a layer above it is not drawn, and its lines give way to one line with no time: **Covered by Layer 2**. A layer covers what is under it when it is visible, at 100% **Opacity**, in **Normal** blend, with no mask and no effect, and its source is a **Solid color** or a **Gradient** whose colors are all at full alpha, or a Shadertoy-style **Custom shader** that is drawing. A covered video keeps playing, and its effects go on where they were once it shows again. A layer covered for part of the capture keeps its timed lines.
- A scene drawn twice has one part per render: **(preview)** and **(outputs)**. A scene with a Time effect is also drawn for a moment when its scene picture is taken: **(scene picture)**.
- A scene's capture counts only the frames that drew that scene.
- Blur and Glow cost about the same at any Radius: the picture is halved while that does not show, blurred there, and grown back. A very small Radius runs at full size and costs the most; **Balanced** (**Settings > Render**) halves it a little sooner than **High**. Compare captures at the same step.
- The graph's **CPU** is the share of the whole computer that all the app's processes use, as Task Manager shows it; **RAM** is their memory added up. A low CPU % can still limit the frame: one busy thread is a small share of many cores.
- On Windows, **GPU** is the load of the GPU's 3D engine for the app's processes, and **VRAM** is their GPU memory, dedicated and shared added up (on a laptop GPU most of it is shared).

## Safety

- With Full details off, the graph off, and no capture running, nothing is measured and frames are drawn exactly as before.
- The graph measures only while it is on screen. Its load was measured once on the stress scene: no difference could be proven (+1.35 ± 2.80 ms on a 10 ms frame).
- A capture adds a small load while it runs. On Air, it starts only after you confirm, and its Stop is on its first line.
- A capture ends by itself when its time is up.
- Nothing of this ever shows on a projection.
- A scene too heavy for the GPU slows down instead of freezing: the app sends the GPU at most two frames at a time and drops a frame rather than queue it.

## Limits

- **Unavailable on this runtime**: audio analysis, video decoding time, and the time to show the picture cannot be measured the way the app works; their lines say so.
- On a computer whose GPU gives no timing, the GPU lines read **Unavailable on this runtime**; the lines the app measures itself still show. The graph's columns then show Preparing the frame only, and GPU time is never the limit.
- **GPU** load, the video decoder's load, and **VRAM** come from Windows' performance counters. On macOS they read **—** (not checked yet).
- An effect's mask has one line, **<Effect> · Mask**, right after its effect: the mask's draw, its blur when Feather needs one, and the mix, together.
- A camera's own rate is not known: its line gives the frames arriving only.
- A **Custom shader** runs in WebGL, which gives no GPU time. One that reads a layer counts on its own line from the hand-over of that layer to the next draw: the shader's drawing and the copy of its picture are in it. One that reads no layer draws before the frame's first draw: its own time is in no line.
- The GPU's copy of each new video or camera frame is in no line: the GPU gives no time for it. Only **Frames drawn** shows its weight. A frame a newer one replaces before the next draw is not copied.
- **Frames drawn** counts every frame drawn. A frame the GPU could not time (more than 256 draws, or too many frames waiting for their times) counts, but its times are not in the lines: they come from the frames that were timed.
- When the GPU timed none of the frames drawn, the capture reads **GPU times: none came back, the GPU fell behind**, and Full details read **GPU fell behind**.
- **GPU behind** counts until the renderer hears the GPU is done: a busy renderer adds its own delay to it.
- After the graph's column gets wider, its new left part fills in over the next seconds: older frames were not kept.
- A capture is not saved or exported; Copy is the way to keep its numbers.
- **Sort by cost** and Copy leave out a **Covered by** line: they list timed lines only.
- A layer with an effect never covers, even a color effect that keeps the picture opaque. An ISF or plain **Custom shader** never covers: it writes its own alpha. A video or image never covers.
- No automatic refusal of a capture On Air when the show has no time to spare.
- Checked on Windows with one Intel GPU and a real webcam (2026-11-27). macOS, other GPUs, and the graph On Air are not checked yet.
