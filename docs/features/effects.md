# Effects

What it does: each layer has an effect chain that changes the layer's picture before it is composited into the scene. The scene has a chain of its own too, **Scene effects**, run on the layers mixed, before the picture goes to the preview or an output. This page covers these families:

- **Transform:** **Transform**, **Mirror**, **Tile**, **Kaleidoscope**, **Crop & Pad**, and **Perspective**.
- **Color:** **Color adjustment** (brightness, contrast, saturation, and gamma together), **Hue shift**, **Invert**, **Levels**, **Curves**, **LUT**, **Posterize**, and **Colorize**.
- **Distort:** **Bulge & Pinch**, **Pixelate**, **Ripple**, **Sharpen**, **Twist**, **Blur**, **Glow**, and **Displace**.
- **Time:** effects that remember past frames: **Feedback**, **Trails**, **Freeze**, and **Echo**; **Repeat**, **Reverse**, and **Time remap**, which replay the last seconds; and **Strobe**, which flashes.
- **Glitch:** broken-signal looks: **VHS**, **RGB split**, **Slice shift**, **Scan lines**, **Block glitch**, and **Datamosh**.
- **Emit:** the picture gives off particles: **Particles**.
- **Mask:** **Chroma key**, **Cut**, and **Vignette**.
- **Mix:** another layer of the scene as a second picture: **Crossfade**, **Blend**, **Luma blend**, **Split screen**, and **Channel combine**.

Any effect can have a **mask**: the effect then changes the picture only where its mask says so, and leaves the rest as it came in.

## How to use it

1. In Prepare's **Settings** view, find the layer in the **Layers** panel.
2. Under its effects, click **+ Effect**. **Add effect** opens over the dimmed window. Under its title it says where the effect lands, such as **To Layer 1 · it runs after Color adjustment**.
   - Type in the search field to filter: it looks in the effect's name, its family, and its one-line description.
   - The families on the left (**All**, then one per family) show how many effects match; click one to see only that family.
   - Each effect is a card with its own picture, its name, family, and description. A Time effect's card says, in gray, how much memory it keeps per render.
   - Under the families, the picker's own preview shows the scene with the card you last pointed at, or reached with the keys; at first, the card Enter adds. Its name and description are above the picture. A Hue shift, Ripple, or VHS moves there by its Bar ramp. Nothing is added until a click or Enter.
   - Meanwhile Prepare's preview behind the picker keeps the picture it had. The outputs never show a pointed card.
   - An effect with presets has a slab of buttons under its card: see [Presets](#presets).
3. Click a card, or press Enter to add the first one. Its row appears at the end of the chain, selected, and the inspector shows its settings.
   - Keys: Down goes from the search field into the cards, the arrows move between cards, Enter adds the focused card.
   - Escape clears a typed search first, then closes. The **Close** button and a click on the dimmed window close too. Closing adds nothing.
4. Change a setting in the inspector: drag its slider, or type a value and press Enter. The preview follows.
   - A setting whose range spans many sizes moves on a **Log** curve: each step of its slider multiplies the value by the same amount, so small values get as much room as large ones. These are Pixelate's **Block size**, Kaleidoscope's **Source scale**, Transform's **Scale**, and the **Radius** of Twist, Bulge & Pinch, Ripple, and Blur.
   - Such a setting has a two-part switch between its slider and its value: **Linear** (a straight line) and **Log** (a curve); their names are in their tooltips. **Linear** makes the whole setting even: its slider, a bound fader, a reaction, and its Timeline lane. **Log** makes them all follow the curve. The choice is saved with the effect, and is one Undo step.
   - A hue's slider shows every hue in its track (Hue shift's shows what red becomes: cyan, red, cyan); a saturation's runs from gray to the effect's hue. The handle is filled with the color chosen now.
5. Click the **eye** of the effect's row to bypass it and see the picture without the effect. The eye is then crossed and the name dimmed; another click turns the effect back on.
6. Click an effect row to select it again later.

Effects run top to bottom: the first row works on the source, the next one on that result. Changing the order changes the picture.

### Presets

A preset is a name and an effect's values. Effects with two or more suggested looks have built-in presets (Strobe has none); you can save your own for any effect.

Masks have presets too, the same way: a mask preset keeps its kind's settings, and its **Invert**, **Feather**, and **Strength**. It keeps no way (that depends on the masks above) and no chosen layer of a Layer mask (that belongs to one project). Masks have no built-in presets yet. See [Mask](#mask).

- In **Add effect**, the presets are a slab of buttons under their effect's card; yours are in a slab of their own, each with a person icon (tooltip **Mine**). A slab with more presets than one line holds goes on to more lines, inside its card's width. Point at one to see it in the picker's preview, with its values under its name. A click, or Enter on it, adds the effect with the preset's values, as one Undo step.
- **Show presets**, the sliders button at the right of the search, hides or shows the slabs. This computer remembers it. While hidden, a search still finds a preset by its name, and shows it.
- In the Inspector, the **Preset** row tops an effect's Effect tab. Open its list: the line under the pointer or the keys shows in Prepare's preview. Choose one: it stays in the preview, and the settings keep their values, until **Apply** (one Undo step; bindings, reactions, and Timeline lanes stay) or the **X** (**Cancel preview**).
- When the row is too narrow to keep its list 180 px wide, its buttons go to a second line, under the list.
- **Save as preset**, the bookmark at the row's right end, turns the row into a name field, with a free name such as **Glow 1**. **Save** keeps the effect's values now. A name you already have (in any case) turns Save into **Replace**, which takes two clicks.
- With one of yours chosen, **Rename** (the pencil) and **Delete** (the bin, two clicks) are in the row.
- Presets live beside the app, in `Projoloop Data\Presets\`: `Built-in\` is written again at each start, `Mine\<effect>\<name>.json` holds yours, one readable file each, and `Mine\<mask kind>\<name>.json` your mask presets. A preset works in every project. A file that is not a preset of an effect or mask kind this version has is left there, unlisted.

### Scene effects

**Scene effects** sits above **Layers**, in the same column, under the scene's Play / Pause and actions. It lists the scene's own effects as a layer card does, then **+ Effect** ("Add effect to the scene").

- They run after every layer is mixed, on the whole picture with its see-through parts, first to last, before the preview and every output.
- A selected scene effect opens in the Inspector like a layer's, titled with its name then **· Scene** (**Glow · Scene**), with the same tabs: Effect, Mask, Timeline, Cost.
- Bind, React, and Timeline work on its settings as on a layer effect's. Its reactions are saved with the scene.
- A **Cut** in Scene effects cuts the whole picture: the scene has no masks of its own; each scene effect has its Mask tab.
- **Duplicate** on the scene copies its effects. Cost lists them first, under **Scene effects**.
- A drag carries an effect between Scene effects and any layer (Ctrl copies). Alt+Up on the top layer's first effect moves it last into Scene effects; Alt+Down on the scene's last effect moves it first into the top layer.

### Chain actions

Drag an effect by its **grip** to change its place in its layer's chain, or to put it in another layer of the scene. A blue line shows where it lands, one line for each spot: beside an effect; first when dropped on a layer's line (the line shows above its first effect); last when dropped on **+ Effect** (the line shows under the last effect). On a layer with no effect, its line and **+ Effect** show the same line, above **+ Effect**. Scene effects shows the line too. Dragged above or below every panel, the effect goes to the first or last spot shown, Scene effects included. A moved effect keeps its settings, mask, bindings, reactions, and timeline points, and is selected where it lands. Undo (**Move effect**) brings it back.

Hold **Ctrl** while dragging to copy: the pointer shows a plus, the original stays, and the copy has what **Duplicate** copies (settings, bypass, mask), with no binding, reaction, or timeline point. Undo names it **Copy effect**.

On a focused effect row, the keyboard moves it too: Alt+Up (earlier), Alt+Down (later), Alt+Home (first), Alt+End (last). Alt+Up on a layer's first effect moves it last into the layer above; Alt+Down on its last effect moves it first into the layer below. Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D, and Delete act on the selected effect too: see [Prepare](scene-view.md).

The grouped button in the head of the selected effect's inspector has (each an icon, named in its tooltip):

- **Duplicate**: puts an independent copy right after the effect, with the same settings and Bypass. The copy is selected.
- **Reset to defaults**: puts the settings back to the effect's defaults. Bypass stays as it is.
- **Delete**: removes the effect, without asking. The next effect is selected, else the previous one, else the layer, with focus on **Add effect**.

An action that cannot do anything stays in the menu and says why: **Already at defaults**, or the bindings that use the effect. A keyboard move at the end of the chain tells a screen reader **Already first** or **Already last**.

### Undo

Every action is one Undo step: adding, deleting, duplicating, resetting, moving, bypassing, and each setting. After Undo or Redo:

- An effect that comes back is selected again.
- Undoing an add selects the layer and puts focus on **Add effect**.
- Undoing a duplicate goes back to the original.

Effects are saved with the project, in their order, and come back when it is reopened.

## Settings

A new Color adjustment is neutral: it changes nothing until a setting moves.

| Setting | What it does |
|---|---|
| The row's eye (**Bypass**) | Passes the picture through unchanged. The settings are kept. |
| **Brightness (%)** | −100 to +100. Adds or removes light evenly. |
| **Contrast (%)** | −100 (flat gray) to +100. Pushes tones away from or toward mid-gray. |
| **Saturation (%)** | −100 (gray) to +100 (double). |
| **Gamma** | 0.2 to 5. Above 1 lightens the midtones, below 1 darkens them. |
| **Amount (%)** | 0 to 100. How much of the adjusted picture replaces the original. |

The settings work on the colors as they look on screen, like in other video tools. Transparency is never changed.

### Transform, Color, and Distort effects

Positions and centers are parts of the frame, in %: X from the left, Y from the top. A radius is a part of the frame's height. Their numbers can react to audio, be bound to a control (**Bind**), and run on the Timeline, like Color adjustment's. Transform, Levels, and Perspective change nothing until a setting moves; the others show at once.

| Effect | What it does | Its settings |
|---|---|---|
| **Transform** | Moves, scales, and turns the picture around its anchor. | **Position X / Y (%)** (−200 to 200, in frame widths and heights), **Scale (%)** (10 to 1000, Log), **Width / Height (%)** (10 to 1000, on top of Scale), **Rotation (°)** (−360 to 360), **Anchor X / Y (%)** (the point it scales and turns around), **Edge** (what shows past the picture: Transparent, Repeat, Mirror, or Clamp) |
| **Mirror** | Reflects one side of the picture onto the other. | **Sides** (Left and right, Top and bottom, or Both), **Center X / Y (%)**, **Keep the right side**, **Keep the bottom side** (off keeps the left and the top) |
| **Tile** | Repeats the picture across the frame. | **Across**, **Down** (1 to 32, start 2), **Offset X / Y (%)** (in tiles), **Flip every other tile** (so the edges meet) |
| **Kaleidoscope** | Mirrored wedges around a center. | **Segments** (2 to 32, start 6), **Center X / Y (%)**, **Rotation (°)** (turns the pattern), **Source rotation (°)** and **Source scale (%)** (10 to 1000, Log: the part of the picture a wedge reads) |
| **Crop & Pad** | Removes edges, or adds see-through room around the picture. | **Mode** (Crop or Pad), **Left / Right / Top / Bottom (%)** (start: a letterbox, 12.5 off the top and the bottom) |
| **Perspective** | Pins the picture's four corners to four points. Outside them the frame is see-through. | **Top left**, **Top right**, **Bottom right**, **Bottom left**, each with **X** and **Y (%)** (−100 to 200; starts leaning left: top left X 12, bottom right X 88) |
| **Hue shift** | Turns colors around the color circle. | **Hue (°)** (−180 to 180), **Amount (%)** |
| **Invert** | Turns every color into its opposite. | **Amount (%)** (start 100), **Invert alpha** (clear parts become solid, and solid parts clear) |
| **Levels** | Sets the black, white, and midtone levels, on all color channels together. | **Input black / white (%)** (input black starts at 8: deeper blacks), **Midtone** (0.2 to 5; above 1 lightens), **Output black / white (%)**, **Amount (%)** |
| **Curves** | Remaps tones through curves you draw: one each for **Combined**, **Red**, **Green**, **Blue**, and **Alpha**. Red, Green, and Blue go first, then Combined on all three, then Alpha. A new curve is the straight line, which changes nothing. | The curve editor (below), **Interpolation** (Smooth or Linear), **Amount (%)** |
| **LUT** | Applies a color lookup table from a `.cube` file (3D, up to 65 a side), read on the picture's own sRGB values and blended between its entries. With no table, or one that is missing or can't be read, the picture passes through unchanged and the row shows a warning. | **LUT** (the file's name, or None, and **Choose…**), **Strength (%)** |
| **Posterize** | Keeps only a few steps of color. | **Levels** (2 to 32, start 4), **Amount (%)** |
| **Colorize** | Tints the picture with one color. Starts warm. | **Hue (°)** (0 red, 120 green, 240 blue; start 30), **Saturation (%)** (start 60), **Preserve luminance** (on), **Strength (%)** |
| **Bulge & Pinch** | Swells or squeezes the picture around a center. | **Strength (%)** (above 0 bulges, below 0 pinches; start 35), **Radius (%)** (Log, start 45), **Center X / Y (%)** |
| **Pixelate** | Turns the picture into square blocks. | **Block size (%)** (0.1 to 50 of the frame's width, Log; start 3), **Amount (%)** |
| **Ripple** | Rings of waves around a center. | **Height (%)** (0 to 20, start 2), **Rings** (1 to 50, start 8), **Phase (%)**, **Radius (%)** (where the waves fade out; Log), **Center X / Y (%)** |
| **Sharpen** | Makes edges stand out: the picture minus its softened copy, so it looks the same at any frame size. | **Amount (%)** (0 to 500, start 35), **Radius (%)** (Log, 0 to 5 of the frame's height, start 1) |
| **Twist** | Swirls the picture around a center. | **Angle (°)** (−720 to 720, start 45), **Radius (%)** (Log), **Center X / Y (%)** |
| **Displace** | Moves the picture by the brightness of the second picture (see Mix effects). | **Horizontal / Vertical (%)** (−50 to 50 of the frame, start 5), **Midpoint (%)** (the brightness that moves nothing, start 50), **At the edge** (Stretch, Wrap, See-through) |
| **Blur** | Softens the picture. | **Radius (%)** (0 to 10, Log; start 1), **Amount (%)** |
| **Glow** | Spreads light around the bright parts. | **Threshold (%)** (start 60), **Softness (%)** (start 20), **Radius (%)** (0 to 10, start 3), **Intensity (%)** (0 to 400), **Original (%)** (how much of the picture stays under the glow) |

**The curve editor** (Curves, at the top of its Effect tab): the channel buttons pick the curve shown (each has its own; the choice is not saved), and **Reset** puts that curve straight again.

1. Click on the graph to add a point there, and drag to place it; the whole drag is one Undo step. A curve has up to 16 points.
2. Drag a point to move it. It stays between its neighbors; the two ends move up and down only.
3. Right-click a point, or press Delete on it, to take it out. The two ends stay.

**The LUT row** (LUT, at the top of its Effect tab): **Choose…** asks for a `.cube` file. A valid one is copied into the project's `Media` folder, so the project keeps working on another computer; an invalid one is refused, with the reason on the warning sign, and the table there was stays. Choosing a file is one Undo step.
4. A focused point moves with the arrows, by 1 %; with Shift, by 10 %.

A curve can't react to audio, be bound to a control, or run on the Timeline: its Amount can. **Smooth** bends through every point and never overshoots between two.

A shader gets no time, so Ripple's waves move by **Phase**: 0 to 100% moves each ring to the next one's place. A new Ripple and a new Hue shift run once a bar: each starts with a **Bar ramp** reaction on its Phase or Hue (see [Audio and beat](audio-and-beat.md)). Phase and Hue shift's Hue wrap around, so a driven value past the end comes back from the other.

### Time effects

Each Time effect remembers past frames of the picture it gets (the result of the effects above it). Rates are **per second**, so they look the same on a 60 fps or a 144 fps display; only Echo counts frames.

Numeric settings can react to audio, be bound to a control (**Bind**), and run on the Timeline, like Color adjustment's. **Blend** can't: it isn't a number.

**Feedback**: the remembered picture, moved and faded, blended back over the input. It loops every frame, so it makes tunnels, zooms, and spirals.

| Setting | What it does |
|---|---|
| **Amount (%)** | How much of the echo carries to the next frame. Default 80. |
| **Decay per second (%)** | How much of the remembered picture fades each second. Default 50. Shows most near Amount 100. |
| **Scale per second (%)** | 25 to 400. Above 100 the echoes grow outward, below 100 they shrink. Default 100 (none). |
| **Rotation per second (°)** | −360 to 360. Turns the echoes. Default 0. |
| **Position X / Y per second (%)** | −100 to 100, in frame widths and heights. Slides the echoes. Default 0. |
| **Blend** | Normal, Add, Screen, or Lighten. Default Screen. |

**Trails**: the live picture drawn at full strength over its own fading past: moving things leave streaks. Same settings as Feedback without Amount; Decay default 70, Blend default Lighten.

**Freeze**: holds one frame.

| Setting | What it does |
|---|---|
| **Frozen** | On holds the frame taken at that moment. Can be bound to a pad (toggle, hold, or fixed) and stepped on the Timeline. |
| **Release blend (ms)** | 0 to 2000. When Frozen turns off, how long the held frame takes to fade back to the live picture. Default 500 (half a second: one beat at 120 BPM). |
| **Capture now** | Takes the current frame as the held one. |

**Echo**: the picture as it was a few frames ago, blended over the live one: a ghost that follows the motion. Works on any source, cameras included.

| Setting | What it does |
|---|---|
| **Delay (frames)** | 1 to 8. How far back the echo is. Default 4. Under it, the card says the delay in ms at your display's measured rate ("4 frames ≈ 67 ms at 60 fps"). |
| **Mix (%)** | How strong the echo is over the live picture. 0 shows the plain picture. Default 50. |
| **Repeat (%)** | 0 to 95. Feeds the echo back in: further echoes follow every Delay frames, each fainter. 0 gives one echo. Default 0. |
| **Blend** | Normal, Add, Screen, or Lighten. Default Screen. |

**Strobe**: flashes the picture on and off, **Flashes** times per full turn of **Phase**. It remembers no frame. Its Phase wraps around but stands still when added: give it a **Bar ramp** with **React** to flash with the beat (4 flashes a bar at its defaults). Settings: **Flashes** (1 to 64, start 4), **On time (%)** (start 50), **Phase (%)**, **Off shows** (Nothing or Black), **Amount (%)**.

**Repeat**, **Reverse**, and **Time remap** replay the last moments of the picture. Each keeps the last 4 seconds of its input, 30 pictures a second whatever the display's rate, at half size: the replay is a little softer than the live picture. A new one starts with the current picture only, and fills as it plays. Lengths are in **beats** and follow the beat clock's tempo, never past 4 seconds (below 60 BPM, 4 beats are cut to 4 s). A replay between two kept pictures blends them, so it never steps.

**Repeat**: loops the last **Length** while **Looping** is on. Turning Looping on starts the loop over; off, the picture is live again.

| Setting | What it does |
|---|---|
| **Looping** | On loops the moment before it turned on. Can be bound to a pad (toggle or hold) and stepped on the Timeline. |
| **Length (beats)** | 0.25 to 4. How long the loop is. Default 1. |
| **Direction** | **Forward**, **Backward**, or **Ping-pong** (there and back). Default Forward. |
| **Crossfade (%)** | 0 to 50, a share of Length: the loop's end fades into its start, so it has no seam (the loop is that much shorter). Forward and Backward only. Default 0. |

**Reverse**: plays the picture backward from the moment **Rewinding** turns on; off, it is live again.

| Setting | What it does |
|---|---|
| **Rewinding** | On plays back from now. Can be bound to a pad and stepped on the Timeline. |
| **Length (beats)** | 0.25 to 4. How far back it goes. Default 1. |
| **Speed** | 0.25 to 4 times, Log slider. Default 1. |
| **At the end** | **Hold** stays on the oldest picture; **Bounce** plays forward again, then back. Default Hold. |

**Time remap**: shows the picture as it was **Look back** ago. A Look back on a Timeline lane is a replay speed: a rising lane plays slower, a falling one faster.

| Setting | What it does |
|---|---|
| **Look back (beats)** | 0 to 4. 0 is live. Default 0.5. |
| **Length (beats)** | 0.25 to 4. Look back never goes past it. Default 1. |

A Time effect's card also shows its memory (per render and in all), how many renders keep it now (the preview and each scene a surface shows), and **Reset history** (Freeze: **Capture now**).

**When the history starts over**, from the current picture (never black): a surface starts showing the scene when none did, the project opens, Bypass turns on or off, the effect moves or an effect before it is added, removed, or reordered, the layer's source or the scene size changes, the Timeline jumps, or **Reset history**. Surfaces showing the same scene share one history. Off Air, the Prepare preview shares it too, so the scene is drawn once. On Air, the preview keeps its own, so nothing done in Prepare restarts what the show remembers: going On Air starts the preview's over, never the show's.

### Glitch effects

A shader gets no time: the motion is a setting. A new VHS runs its **Phase** once a bar, with a **Bar ramp** reaction (see [Audio and beat](audio-and-beat.md)); remove it to hold the tape still. **Seed** on Slice shift and Block glitch (each whole number is another draw) and **Offset** on Scan lines move only when driven from the Timeline, a reaction, or a control. All show at once at their defaults. The random patterns are the same on every machine.

| Effect | What it does | Its settings |
|---|---|---|
| **VHS** | A worn tape: bleeding color, a wobbling picture, a band of torn lines, grain, and tape lines (240, whatever the frame's size). From 0 to 100% of **Phase** the tape runs and the band crosses the frame once. | **Color bleed (%)**, **Wobble (%)**, **Tracking (%)**, **Noise (%)**, **Scan lines (%)**, **Phase (%)**, **Amount (%)** |
| **RGB split** | Pulls the red and blue apart, as fringes. | **Distance (%)**, **Angle (°)**, **Amount (%)** |
| **Slice shift** | Even slices of the picture shifted sideways (or up and down). What leaves one side comes back on the other. | **Direction** (Horizontal or Vertical), **Slices**, **Shift (%)**, **Shifted slices (%)**, **Seed** |
| **Scan lines** | Dark lines across the picture. | **Lines**, **Darkness (%)**, **Thickness (%)**, **Offset (%)** (rolls them) |
| **Block glitch** | Even blocks of the picture moved and recolored. What leaves one side comes back on the other. | **Blocks**, **Broken blocks (%)**, **Shift (%)**, **Color shift (%)**, **Seed** |

**Datamosh**: the look of a video file that lost its key frames. It keeps frames like a Time effect (two), and its card shows that memory.

| Setting | What it does |
|---|---|
| **Mosh** | On: the picture stops renewing. Each frame, the old picture is pushed the way the live picture moves, block by block. Off: the layer shows as it is. On when the effect is added. |
| **Push (%)** | 0 to 400. How far the old picture follows the movement. Default 100. |
| **Block size (%)** | 0 to 20. From fine smears to coarse blocks. Default 3. |
| **Refresh per second (%)** | How much of the live picture comes back through each second. Default 0 (none). |
| **Take the picture again** | Starts the mosh over from the live picture. |

To make one video the texture of the next: on a playlist layer, turn **Mosh** on just before the playlist goes to its next video. The movement is a rough guess, not the file's own movement data: it follows slow moves well and tears on fast ones.

### Emit effects

The layer's picture gives off particles. They are born where the picture is (its bright parts, by default), take the color of the pixel they come from, move by the chosen motion, and are drawn over the picture. **Particles** starts as small glowing lights that drift and swirl. With **Soft puff**, **Over**, and a **Size at the end** above 100%, it gives smoke.

1. Add **Particles**: the particles are already in flight (**Prewarm**).
2. On a black or see-through picture nothing is born with **Born on: Bright parts**: choose **Everywhere**, or give the layer a picture.
3. To choose where particles are born, give the effect a mask on its **Mask** tab: a **Brightness** mask, a **Shape**, **Movement**... An emitter's mask says only where particles are born; they fly anywhere after, outside the mask too.
4. **Start over** (in the effect's actions) empties the effect and starts it again.

The Effect tab shows the settings under four headings. A setting shows only when it applies: **Angle** only with **Custom angle**, **Hue** and **Saturation** only with **Color from: Hue**.

| Setting | What it does |
|---|---|
| **Birth** | |
| **Amount per second** | 0 to 2,000 new particles each second. A reaction can drive it (Onset, Beat...). |
| **Burst on each beat** | 0 to 2,000 more on each beat of the beat clock. Default 0. |
| **Born on** | **Everywhere** (where the picture is not see-through), **Bright parts**, or **Edges** (the picture's outlines). |
| **Prewarm** | On: the effect starts with its particles in flight. |
| **Motion** | |
| **Motion** | **Burst** (all directions), **Outward** (away from where they are born), **Rise**, **Fall**, **Drift** (along a slow swirl), **Custom angle**, **Follow a point**, **Slide along edges**, **Outward from edges**, **Pushed by movement** (away from the parts of the picture that move), **Toward you** (out from a center, faster and bigger the farther out: a flight through stars), **Flock** (each particle steers by its neighbors: a swarm or a flock of birds). |
| **Angle (°)** | With Custom angle: 0° right, 90° up. |
| **Spread (°)** | With an aimed motion: how far each particle may turn from the main direction. |
| **Follows** | With Follow a point: **A point** (Target X and Y), or **The moving parts** (the middle of what moves in the picture). |
| **Target X / Y (%)** | Where the point is. Drive them from the Timeline or a reaction to make the point travel. |
| **Pull** | How hard particles steer toward the point. They speed up, overshoot, and curve back. |
| **Spin** | Particles orbit the point: above 0 one way, below 0 the other. |
| **Depth (%)** | With Toward you: how much speed and size grow from the center to the frame's corner. Near the center particles are slow, small, and come out of the dark. At 0, a plain outward motion. Default 60. |
| **Center X / Y (%)** | With Toward you: where the center is. Drive them from the Timeline or a reaction to steer the flight. |
| **Reach (%)** | With Flock: how far a particle sees its neighbors, as a part of the frame's height. 1 to 20, default 5. |
| **Keep apart** | With Flock: how hard a particle steers away from neighbors too close (within half of Reach). 0 to 2, default 1. |
| **Align** | With Flock: how hard a particle turns to its neighbors' heading. 0 to 2, default 1. |
| **Stay together** | With Flock: how hard a particle steers to its neighbors' middle. 0 to 2, default 1. |
| **Speed** | In frame heights per second. With Flock, the flock's cruising speed: at 0 it stands still. |
| **Drag** | How fast particles slow down. |
| **Turbulence** | Swirling paths on top of the motion. |
| **Gravity**, **Gravity angle (°)** | A steady pull, by default down (270°): arcs, fountains, falling sparks. |
| **At the frame's edge** | **Leave**, **Bounce**, or **Wrap** to the other side. |
| **Bounce on** | **Nothing**, **Bright parts**, or **Dark parts** of the picture: a particle that moves into them bounces off, along their outline. One already inside (born there, or reached by a moving picture) leaves freely. Dark parts keep particles inside a bright shape. Default Nothing. |
| **Threshold (%)**, **Bounce (%)** | With Bounce on: how bright a wall is (default 50), and the speed a particle keeps after a bounce (default 70). |
| **Look** | |
| **Shape** | **Dot**, **Spark** (a four-point star), **Ring**, **Soft puff**, or **Layer** (each particle is a small copy of another layer's picture: a logo on a see-through layer, hidden by its eye). |
| **Layer** | With Shape Layer: the layer each particle shows, as it looks after its own effects. Glow, Streak, Color from, Hue, and Saturation hide: a sprite keeps its own colors, stays upright, and has the scene's shape. Opacity, Size (its height), Size at the end, Color change, Brightness, and Blend still apply. With **None**, or once that layer is deleted, the particles draw as dots and the row shows a warning. A layer that would make a loop is grayed. |
| **Size (%)** | The core's size, as a part of the frame's height. Log slider. |
| **Glow** | A soft halo around each particle, 0 to 8 times its size. |
| **Brightness (%)** | Above 100% the cores burn white. |
| **Streak (%)** | Each particle stretches along its speed. |
| **Color from** | **The pixel** it is born from, or **Hue** (with **Hue (°)** and **Saturation (%)**). |
| **Opacity (%)** | How much the particles show. |
| **Blend** | **Add** lights the picture up; **Over** covers it, and can be dark (smoke from a dark picture). |
| **Life** | |
| **Life (s)** | How long each particle lives. It fades in and out. |
| **Variation (%)** | How much size, life, and speed differ from one particle to the next. |
| **Size at the end (%)** | Its size at the end of its life: above 100% it grows (smoke), below it shrinks (sparks). |
| **Color change (%)**, **End hue (°)** | How far its color goes toward End hue by the end of its life: a spark from white to orange to red. |
| **When it dies** | **Fades** (as it always did), or **Bursts**: at the end of its life a particle pops into pieces, like a firework. A particle that leaves the frame does not burst. |
| **Pieces**, **Pieces' speed**, **Pieces' life (s)**, **Pieces' size (%)** | With Bursts: how many pieces each one gives (1 to 64, default 12), how fast they fly out in all directions (default 0.4), how long they live (default 0.8), and their size, a part of the particle's (default 50). Pieces look like their particle at its death, move by Gravity, Drag, Turbulence, and At the frame's edge alone, and never burst again. |

Particles keeps up to 16,384 particles per render, and as many pieces of bursts, in about 6 MB, whatever the scene size; the picker and the Effect tab say so. When more pieces are born at once than the pool holds, the oldest go first.

Particles has built-in [presets](#presets). A preset changes some settings; the others keep the effect's starting values.

| Preset | What it shows |
|---|---|
| **Fireworks** | Sparks rise from the bright parts, then burst into pieces. |
| **Flock** | Particles born everywhere fly as a flock and wrap at the frame's edges. |
| **Starfield** | White dots born everywhere fly toward you. |
| **Embers** | Warm glowing dots rise slowly and turn red. |
| **Snow** | White dots born everywhere fall with light turbulence. |
| **Edge Sparks** | Sparks born on the picture's outlines slide along them. |
| **Vortex** | Particles born everywhere orbit the frame's center. |
| **Fountain** | Particles shoot up from the bright parts and fall back. |
| **Beat Burst** | A burst of 400 particles on each beat of the beat clock, over a small steady flow. |


### Mix effects

A Mix effect, and Displace, reads a **second picture**: another layer of its scene, as it looks after its own effects and masks. A scene effect may read any layer of the scene.

1. Add the effect, then choose the layer in its **Second picture** row, at the top of its Effect tab. The list shows the scene's other layers, top first.
2. A layer that would make a loop (it reads, through its own effects, the layer of this effect) is grayed; its tooltip names the loop.
3. With **None**, the effect passes its picture through, and the row shows a warning sign.

The layer read still shows in the scene like any layer. Hide it with its eye, and it still feeds the effect. Deleting it sets the effect to None; Delete names the effects that read it. A copied scene's effects read the copied layers.

| Effect | What it does | Settings |
|---|---|---|
| **Crossfade** | Fades from the picture to the second picture. | **Mix (%)** (start 50) |
| **Blend** | Blends the second picture over the picture, by a blend mode, as a layer would. | **Mode** (the 18 blend modes, start Normal), **Amount (%)** |
| **Luma blend** | Shows the second picture where the picture, or the second picture, is bright. | **Brightness of** (The picture, The second picture), **Threshold (%)** (start 50), **Softness (%)** (start 10), **Invert**, **Amount (%)** |
| **Split screen** | The picture on one side of a line, the second picture on the other. | **Split** (Left and right, Top and bottom), **Position (%)**, **Gap (%)** (0 to 20), **Gap shade (%)**, **Gap opacity (%)**, **Feather (%)**, **Swap sides** |
| **Channel combine** | Takes each channel from the picture, the second picture, 0, or 1. Alpha is always chosen, never taken from a color. | **Red / Green / Blue / Alpha from** (start: red and alpha from the picture, green and blue from the second picture), **Amount (%)** |

### Mask effects

The Mask family holds **Chroma key**, **Cut**, and **Vignette**.

**Cut** makes the picture see-through where its own masks say. It cuts in the middle of the chain: the effects after it get the cut picture. Any mask kind can say where, with **Add**, **Subtract**, and **Intersect** (see [Mask](#mask) below).

1. Add **Cut**: it starts with one **Shape** mask, so a see-through ellipse shows in the middle at once.
2. On its **Mask** tab, change the mask's **Kind**, or add more masks. **Brightness** cuts the bright parts, **Contour** the outlines.
3. On its **Effect** tab, **Amount (%)** sets how see-through the cut is: 100% (the default) removes the picture, 50% leaves it half see-through.

A Cut with no mask left cuts the whole layer.

| Effect | What it does | Its settings |
|---|---|---|
| **Chroma key** | Makes one color see-through, like a green screen. Starts on green. It compares color only, so a shadow on the screen is keyed too. For white or black, use a **Brightness** mask. | **Key color** (a color row; its eyedropper picks from the picture before the effect; start #00FF00), **Similarity (%)** (start 40), **Softness (%)** (start 10), **Spill reduction (%)** (takes the key color off what is left; a gray key has no color to take off; start 50), **Amount (%)** |
| **Vignette** | Fades the picture out toward the edges. | **Center X / Y (%)**, **Radius (%)** (0 to 200; 100 reaches the middle of each edge), **Roundness (%)**, **Feather (%)** (the part of the radius the fade takes), **Fade (%)**, **Invert**. Starts soft: Radius 70, Feather 35, Fade 60. |

### Mask

A mask limits where an effect applies. It belongs to one effect; the effects before and after it are not touched. Where the mask is white the effect shows in full, where it is black the picture passes unchanged, and gray mixes the two.

A **layer** has masks too: they cut the layer after its effects. Where the mask is white the layer shows, where it is black the layer is see-through; then the layer's Opacity and Blend apply as before.

1. Select an effect, or a layer. An effect's Inspector has the tabs **Effect**, **Mask**, and **Cost**; a layer's has **Layer**, **Source**, **Mask**, and **Cost**. The Mask tab's icon is amber while there is a mask (tooltip **Masked**). The tab you leave is kept until the app closes.
2. On the **Mask** tab, press **+ Mask**, at the right of the first line: a picker opens with one card per mask kind, each with a picture. Type in its search field or pick a family at the left (**From the picture**, **Drawn**), then press a card; Escape or a press outside adds nothing. The new mask goes at the end of the list, open; the others fold. One sentence under its line says what the kind does, then its settings follow.
   - The picker has its own preview, as Add effect does. **Show mask**, the mask button at the right of the pointed kind's name, shows its mask in black and white; it starts off each time.
   - Your [presets](#presets) of a kind are a slab of buttons under its card (**Your presets of Shape**). A click adds the mask with the preset's values, as one Undo step. **Show presets** at the right of the search is the same setting as in Add effect.
   - An open mask's first row is its **Preset** row, the same as an effect's: preview a preset, **Apply** it (one Undo step; the way, bindings, reactions, and Timeline lanes stay), or **Save as preset** (a free name such as **Shape 1**).
3. Each mask's line holds its grip, its fold arrow, its **Kind** list, its way (below the first), and **Delete** (two clicks; when a binding would go, the app asks instead). When the Inspector is too narrow for the Kind list and the ways side by side, the ways go to a line of their own, under the Kind list; drag the Inspector wider to bring them back.
4. In the layers list, a masked effect or layer has an **eye mask icon** at the right end of its row (tooltip **Masked**). Press it: it is selected, on its Mask tab.
5. Press **Show mask**, in the same group as Add mask, to see the masks combined, in black and white. Press it again, or select something else, to see the picture. A projection never shows the mask view, and it is never saved.

#### Several masks

The masks of a list combine from top to bottom. The first one is the base: alone, it works as a single mask always has. Each mask below it has a **way**, four icons named in their tooltips:

| Way | What it does |
|---|---|
| **Add** | Adds this mask to the result so far. |
| **Subtract** | Takes this mask out of the result so far. |
| **Intersect** | Keeps only where the result so far and this mask meet. |
| **Exclude** | Keeps what is in only one of the two, and drops where they overlap. |

Each mask is mixed in by its own **Strength**: at 0 it changes nothing, and moving it never jumps. A first mask at 0 means no mask (the effect applies everywhere, the layer shows whole), so masks below it that **Add** change nothing until it comes back.

Drag a mask by its grip to reorder the list, or press **Alt+Up**, **Alt+Down**, **Alt+Home**, **Alt+End** on its grip. **Delete** (or Backspace) on a mask's grip or buttons arms its **Delete**; a second press removes the mask, and the focus goes to the next mask's grip, else the one before, else the add button. A mask moved to the top becomes the base; the one it pushes down gets **Add**. Adding, deleting, moving, and changing a way are one Undo step each.

| Kind | Where the effect applies | Its settings |
|---|---|---|
| **Shape** | Inside a shape you place. | **Shape** (Rectangle or Ellipse; starts as Ellipse), **Center X / Y (%)**, **Width / Height (%)** (0 to 200, start 50), **Rotation (°)**. |
| **Gradient** | Fading in across the frame. | **Type** (Linear or Radial), **Angle (°)**, **Center X / Y (%)**, **Size (%)** (0 to 200). |
| **Brightness** | On the bright parts of the picture. Invert gives the dark parts. | **Threshold (%)** (start 50), **Softness (%)** (start 10). |
| **Color range** | On one color of the picture and those near it. | **Color** (typed as `#RRGGBB`, starts red), **Range (%)** (start 30), **Softness (%)** (start 10). |
| **Contour** | Along the outlines found in the picture. | **Threshold (%)** (start 15), **Softness (%)** (start 10), **Thickness (px)** (1 to 8). |
| **Saturation** | On the colorful parts of the picture. | **Threshold (%)**, **Softness (%)**. |
| **Movement** | On the parts of the picture that moved since the frame before (a change of color). A still picture gives no mask at all. | **Threshold (%)**, **Softness (%)**, **Hold (s)**: how long a moved part takes to fade out behind, 0 to 10 s (start 0.35; 0 shows only what moves right now). The same at 30 or 60 fps, and when frames run late. |
| **Layer** | Where another layer of the scene is bright, or where it covers. A file comes in as a layer: hide it with its eye, and it still feeds the mask. | **Layer** (the scene's layers, as it looks after its own effects and masks), **Read** (Brightness, or Alpha: how much the layer covers), **Shadows (%)** and **Contrast (%)** (-100 to 100, 0 changes nothing), **Black and white** (off: a soft gray mask; on: **Threshold (%)** and **Softness (%)** cut an edge). With no layer chosen, the mask is left out and its row shows a warning sign. |
| **Bars** | Inside even bars across the frame. | **Bars** (how many), **Angle (°)**, **Bar width (%)**, **Offset (%)** (slides the bars, one bar at 100: drive it and they travel). |
| **Polygon** | Inside a regular polygon, or a star. | **Sides** (3 to 12), **Center X / Y (%)**, **Size (%)**, **Rotation (°)**, **Star (%)** (0 is the plain polygon; higher pulls each side's middle to the center). |
| **Noise** | On random patches. They do not move by themselves: **Seed** draws another pattern. | **Cells**, **Coverage (%)**, **Seed**, **Blocks** (hard squares instead of soft blots). |
| **Checkerboard** | On every other square of a board. | **Columns**, **Rows** (8 by 4.5 at the start: square on a 16:9 frame), **Offset X / Y (%)** (slides the board, one square at 100). |
| **Wedge** | Inside a slice of a turn around a center. Driving Sweep from 0 to 100 wipes the frame like a clock hand. | **Center X / Y (%)**, **Start (°)** (0 is up, clockwise), **Sweep (%)** (the part of the turn). |

The picker groups the kinds by family: **From the picture** (Brightness, Color range, Contour, Saturation, Movement, Layer) and **Drawn** (Shape, Gradient, Bars, Polygon, Noise, Checkerboard, Wedge).

Every mask also has:

| Setting | What it does |
|---|---|
| **Invert** | Swaps where the effect applies and where it does not. |
| **Feather (%)** | Softens the mask's edge. On Shape, 100 is a soft band a quarter of the frame's height on each side of the edge; on Gradient it rounds both ends of the ramp; the other drawn kinds soften their own edge; on the kinds from the picture it blurs the mask, up to 8% of the frame's height. |
| **Strength (%)** | How much the mask limits the effect. At 0 the effect applies everywhere, as with no mask. |

The kinds from the picture read the picture the effect gets (the result of the effects above it), so the mask follows the picture as it moves. A layer's masks read the layer's picture after its effects.

Every number of a mask can react to audio, be bound to a control (**Bind**), and run on the Timeline, like an effect's own settings; Invert can be bound and stepped on the Timeline. A color and the lists (Shape, Type) cannot. In lists a mask is named after its kind and its effect: the Timeline group reads **Feedback · Shape mask**, a binding **Layer 1 › Feedback · Shape mask › Feather (%)**; a second mask of the same kind reads **Shape mask 2**. A layer's own mask reads **Layer 1 › Shape mask › Feather (%)**.

Choosing another kind is one Undo step. It keeps the way, Invert, Feather, and Strength; reactions, Timeline lanes, and bindings on the old kind's settings go (Undo brings them back). When a binding would go, the app asks first and names it; the same when the mask is removed, or when an effect with bindings on it or on its mask is deleted (see [Controllers](controllers.md)).

On a Time effect, the mask limits what is shown: the effect keeps remembering its own full result, so a trail does not break when the mask moves.

### Render quality

**Settings > Render > Quality** trades a little exactness for GPU time. It is kept on this computer, never in the project, and applies at once, On Air too. Each card shows a wide Blur at its step.

| Step | What it does |
|---|---|
| **High** | Blur and Glow at their most exact. A small Radius costs more. |
| **Balanced** (default) | A small Blur or Glow a little less exact, for less GPU. Looks the same. |

To save more GPU, set **Frame rate** to **30 fps** (below).

### Frame rate

**Settings > Render > Frame rate** sets the most frames drawn a second: **60 fps** (default) or **30 fps**. It is kept on this computer, never in the project, and applies at once, On Air too.

- It is a ceiling: the app never draws more often than the editor's screen refreshes. On a 60 Hz screen, 60 fps draws every refresh and 30 fps every other one; on a 120 Hz screen, 60 fps draws every other refresh.
- The preview and every output follow it. Video, cameras, the beat and the Timeline keep their own time; Time effects follow seconds, so a trail looks the same at 30.
- 30 fps halves the drawing work: try it when [Diagnostics](diagnostics.md) shows the frame over budget, or when video stutters on a busy GPU.

## Safety

- A Movement mask keeps one more picture of the frame's size per render, and draws once more each frame. While it is on, its scene draws every display frame, as with a Time effect. Its memory is not shown anywhere.
- Blur and Glow cost about the same at any Radius: the picture is halved while that does not show, blurred there with a smooth bell (no grain), and grown back. A very small Radius is blurred at full size and costs the most.
- Particles with large Soft puffs that grow (smoke) is the heaviest generator: watch the frame time in [Diagnostics](diagnostics.md) when it covers a full-size layer.
- A mask costs GPU time on its effect or layer only: 2 more draws per frame, 4 with Feather on a kind from the picture, and two more working pictures per render of a scene that has a mask. From two masks in one list, each mask draws once more to combine, and the render keeps two more one-channel pictures. A mask at Strength 0 costs nothing. There is no limit on the number of masks but the GPU: in [Diagnostics](diagnostics.md) each mask has its own line, **<Effect> · Shape mask** right after its effect, a layer's **Shape mask** after the layer's effects.
- An effect whose values change nothing is not drawn and costs nothing: Amount at 0, Blur's Radius at 0, a new Color adjustment, Levels, Perspective, or Transform at its defaults. It draws again as soon as a value moves, from a lane, a reaction, or a control too. An effect with a mask is always drawn. Kaleidoscope, Mirror, and Tile always draw.
- A value outside a setting's range is refused with the allowed range; the saved value stays.
- A picker's preview, or a preset shown from the Preset row, is a render of its own: when the scene is also on a surface, the scene is drawn twice meanwhile.
- A layer read as a second picture is drawn once a frame, ahead of the others, and kept in a picture of the scene's size: one more working picture per read layer and render. Its own place in the stack reads that picture, so its Time effects and particles never run twice.
- Color adjustment is a light effect: one extra pass per effect, at the scene size.
- Time effects take memory on the graphics card, per render: Feedback, Trails, and Freeze about 17 MB each at 1920 × 1080, Echo about 149 MB, Repeat, Reverse, and Time remap about 250 MB each. The picker and the card show it before and after adding.
- Echo's delay is capped at 8 frames to keep memory in hand; Repeat stays under 100%, so repeated echoes always fade out.
- Feedback and Trails keep their result bounded, so Add or Screen can't grow without end.
- While a Time effect runs, its scene draws every display frame; otherwise scenes draw only when something changes.
- A project that names an effect this version does not know is refused when opened, with the reason, and is not changed.

## Limits

- With Add or Screen, Feedback and Trails brightness still depends a little on the refresh rate.
- Hiding a layer drops its Time effects' history (a Freeze lets go of its held frame).
- While you're in Run or Map, the Prepare preview of a scene with a Time effect stops rendering; its history starts over when you come back.
- Echo keeps 9 frames whatever Delay is set to, so a driven Delay moves without starting over. Longer delays on video files are planned as a linked duplicate with a time offset.
- Time effects are not yet checked on macOS, nor Frozen, Looping, or Rewinding with a real MIDI pad.
- Repeat, Reverse, and Time remap keep a picture brighter than white as white: a later effect that darkens shows it.
- Their tempo is measured from the beat clock's whole beats in the render: after a tempo change, the next beat sets the new Length.
- No mask from a shape drawn by hand, or detection yet. A file makes a mask only as a layer (the Layer kind); Read has no Red, Green or Blue alone.
- Nothing starts a Movement mask's memory over by hand. A frame later than 0.1 s fades its trail as 0.1 s.
- Echo's **Delay** counts frames, not seconds: on a faster display the echo comes sooner.
- Datamosh follows a playlist's next video only. A video replaced by hand starts it over, and it does not reach across scenes or layers.
- A generator's color is a hue and a saturation: there is no color field. Speed is in turns per Phase, not in beats or seconds.
- The Glitch and Emit families are not in the effects catalog document yet.
- A shape, a Perspective corner, and a center are placed with their settings only: no dragging in the preview. A color is typed: no picking from the preview.
- A second picture is the current frame only: no Previous frame or Delay yet. Displace reads brightness only: no direction field.
- A second picture comes from the same scene only.
- LUT reads `.cube` files only: no 1D tables, no other formats, no choice of color space or of interpolation.
- A preset keeps an effect's settings, not its curves: applying one leaves the curves as they are.
- When a picker closes, an effect that keeps frames (Feedback, Trails) jumps once in Prepare's preview.
- A picker opened while the Preset row previews a preset ends that preview; **Apply** still applies the chosen preset.
- A Soft puff with Glow at 0 keeps a faint square edge on a white or light puff. Set Glow to 50% to hide it.
- A flock holds 3,072 particles, not 16,384: each checks every other each frame, and more would cost over 1 ms on an Iris Xe. Particles born before you chose Flock, past the first 3,072, end their life without flocking.
- A Layer sprite is the whole frame of that layer, shrunk, read without smaller copies: a small sprite of a detailed picture may shimmer. Sprites do not turn.
- Bounce on reads the picture 256 cells high: a wall thinner than about 4 pixels of a 1080p picture may let particles through.
- Colorize's color is a hue and a saturation: there is no color field. Glow has no tint.
- Masks are not yet checked on macOS.
- No **Move to…** or **Copy to…** between chains yet: a drag, or Alt with the arrows, does it.
- The Alt key moves are not yet checked on macOS, where they are Option keys.
