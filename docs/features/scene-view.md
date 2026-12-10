# Prepare

What it does: Prepare shows one scene at a time. The scenes are **tabs** on top: the shown scene's tab runs into a frame that holds the rest of Prepare. The frame runs from one side of the window to the other and down to its bottom, with an amber line on top. Its head has the scene's name, the Play / Pause button, and the scene's actions. Under it: the **Layers** panel on the left, the **Inspector** in the center, and the scene's audio and beat above the preview on the right. Layers touches the window's left side, the preview column its right side, and all three reach its bottom. The Inspector is one container, like Layers: titled with what is selected, with that part's tabs, its **Timeline** among them ([Timeline](timeline.md)). A new project has one scene, one layer, and the built-in **Gradient** source. Layers can be added, reordered, hidden, duplicated, and deleted, each with its own visual source, opacity, and blend mode. The preview follows each edit, and every edit can be undone.

## How to use it

1. Create or open a project ([Projects](projects.md)). Prepare opens with the first layer selected; its Gradient is on the Inspector's **Source** tab.
2. The **Layers** panel on the left lists the shown scene's layers, the topmost first, one **card** per layer. A card has the layer's line on its face, then a tray with its effects in the order they run and **+ Effect**. The line reads **layer name - media type** (the media type lighter), such as **Layer 1 - Gradient**: a layer has one visual source, and the source has no row of its own.
3. Click a layer's line or an effect to select it. The **Inspector** in the center is titled with its name, with its actions at the right of the title (**Duplicate**, **Duplicate linked**, **Delete**). Under the title, its **tabs**, each with an icon and its name:
   - A layer: **Layer** (its name, opacity, blend mode), **Source** (the visual source's settings; the tab's icon is the source's type, and its tooltip names it, such as **Visual source: Video**), **Mask**, **Timeline**, **Cost**.
   - An effect: **Effect** (its settings), **Mask** (see [Effects](effects.md)), **Timeline**, **Cost** (see [Diagnostics](diagnostics.md)).
   - **Timeline** shows the lanes of the selected part ([Timeline](timeline.md)); its icon is amber while the part has lanes, and its tooltip says **On the timeline**.
   - The open tab stays when you click another layer or effect. On an effect, **Layer** and **Source** become **Effect**; on a layer, **Effect** becomes **Layer**; **Mask**, **Timeline**, and **Cost** stay. A new layer or effect (added, duplicated, or back by Undo) opens on its own first tab. Left and Right move between the tabs.
   - The tab's box spans the container's width, under an amber line; only the open tab scrolls, and the title and the tabs stay put.
   - A click on the Layers panel's empty space (not a row, not its heading) clears the selection; the scene stays shown, and the Inspector shows **Timeline of** the scene, every lane of it, with no tabs.
   - **Driven first** (an icon button at the right of the tabs, on Layer, Source, Effect, and Mask): pressed in, the rows show the driven settings first (bound to a control, reacting to audio, or on the timeline), then the ones changed from their default, then the rest; an effect's headings are left out. The order is worked out when the selection, the tab, or the button changes, never during an edit. A row that a choice shows during an edit takes its group at once and keeps it. It is kept on this computer.
4. A number with a range sits on one row: its name, a slider, its value, then three icons, **React to audio**, **Bind a control**, and **Put on the timeline**. Drag the slider (the preview follows, and the whole drag is one Undo step), or type a value and press Enter. Press Escape before that to get the old value back. A choice from a list or a switch applies at once.
   - The **React** icon opens the setting's reactions under its row ([Audio and beat](audio-and-beat.md)); it has a mint outline while the setting has one.
   - The **Bind** icon listens for a control at once ([Controllers](controllers.md)). A bound setting shows its control in place of the icon, with a mint outline; a press then lists its bindings, with **Bind another control**.
   - The **Timeline** icon puts the setting on the scene's timeline: its lane starts with one point at beat 1 that holds the current value, so the picture does not change, and you stay on the tab. The icon then has a mint outline: the timeline drives the setting, and a press opens the part's **Timeline** tab on its lane ([Timeline](timeline.md)). Switches and the lists **Fit** and **Blend** have the icon too. To take a setting off the timeline, use its lane's **Remove from timeline** there.
   - One such panel is open at a time.
   - **Live values.** Mint shows what the picture does now; amber keeps what you chose or set. An icon with a mint outline is set on the setting (a reaction, a binding, a lane); its sign turns mint too while it drives the value the picture uses. A lane wins over a controller's value, so under a lane the Bind sign keeps its outline only. While the picture's value differs from the saved one, a thin mint mark on the slider's track shows where it is (the handle stays on the saved value). Paused, or while a controller holds the setting, the value the picture uses shows in mint at the row's end, after the icons, with the source named in its tooltip. Every row of the Inspector keeps room for it, so the icons stay in one column; a long choice is cut short. The panels under a row show no live value.
   - A setting changed from its default shows a small gray dot right after its name, switches included. A click on the dot, or a double-click on the setting's name or on its slider, puts the default back (and the slider's curve), as one Undo step named after the setting. Bindings, reactions, and lanes stay. The tooltip says **Click: default**.
5. The preview, at the bottom of the right column, shows the scene's picture in a sunk well, at the shape of the scene's render size (its largest surface's, set by the outputs' **Render size** in [Map](output-and-map.md); 16:9 by default). It takes the column's width, and at most half the column's height (a tall scene is fitted inside that). It follows every applied edit.
   - Two sign buttons show over the picture while the pointer is on the preview, while one has the keyboard focus, or while a dialog of it is open; their names are in their tooltips.
   - **Fullscreen** (four corners), at the bottom left: the picture fills the screen the editor is on, as it is, on black, pixel for pixel (no border). Escape, or Fullscreen again, leaves. Always offered.
   - **Show on display…** (a projector), at the bottom right ([Output and Map](output-and-map.md)). It is offered while the project has one output with at most one surface, and hidden while a color is picked from the picture.
6. Above the preview, taking the column's spare height, the **Audio** block shows what the scene can react to, read only:
   - **Beat clock**, with a **Beat** line (full on the beat, then falling) and a **Bar** line (empty at each bar, filling over it). Its dot's tooltip says the clock's state (such as **Manual**).
   - Then each audio input, by name, with **Level**, **Low**, **Mid**, and **High** lines. A hit stays visible a moment, as on Settings' meters. A stopped input shows empty lines and a dimmed name; its dot's tooltip says why.
   - With no input, the beat alone. The block scrolls when the inputs do not fit, and stops drawing while Prepare is hidden. Starting an input or its boost stays in Settings ([Audio and beat](audio-and-beat.md)).
7. **+ Layer** at the top of the Layers panel opens **Add layer**, built like **Add effect** ([Effects](effects.md)): a search field, families with counts, and one card per kind of layer: **Media** ([Media and camera](media-and-camera.md)), **Capture** (**Camera input**), and **Generated** (**Solid color**, **Gradient**, **Text**: see [Text](text.md)). The new layer goes on top and is selected.
8. Each row starts with a **grip** and an **eye**, then an **icon** of what the row is, in front of its name: on a layer's line the icon of its kind of source, a sparkle for an effect. A name too long is cut with an ellipsis, the media type first; the tooltip has the whole line. An effect that has a mask also has an eye mask icon at the right end of its row ([Effects](effects.md)).
   - Drag the grip to reorder: a blue line shows where the layer lands, and the dragged row is faded until the drop. Away from the list, the blue line goes to the nearest place: above the list, the first row shown; below it, the last; beside it, the row at that height. A release anywhere in the window drops there; no forbidden sign shows. Where the nearest place is the row's own, no line shows and a release moves nothing. Near the list's top or bottom edge, or past it, the list scrolls by itself: the farther toward and past the edge, the faster, up to a cap. A release outside the window, or Escape, drops nothing. The same holds for effects, masks, and playlist entries. An effect's grip also carries it to another layer: see [Effects](effects.md). On a focused row, Alt with Up, Down, Home, or End moves it too. At the end of the list, a screen reader hears why nothing moved (**Already at the top**).
   - The eye shows or hides the layer. An eye: shown. An eye with a line across: hidden, and the name is dimmed. (On an effect row, the eye bypasses the effect.) The eye wins over a Timeline lane: off stays off; on, the lane decides.
   - Hold Ctrl while dragging a layer's grip to copy it: the copy lands where dropped, even on its own place, and is selected.
   - Keys act on the selected layer or effect while the focus is in the Scene effects and Layers column (after a click on a row), never in a field. A row reached with the keyboard (Tab) becomes selected, so the keys act on the row that has the focus. Each grip's tooltip lists the keys with what they do. Ctrl+C copies it, Ctrl+X cuts it, Ctrl+V pastes, Ctrl+D duplicates it (never linked), Escape clears the selection. A pasted layer lands right above the selected layer, or on top when none is selected. A pasted effect lands right after the selected effect, last in the selected layer, or last in Scene effects when nothing is selected. A paste works in any scene of the project: a second picture or a mask layer that names a layer not in that scene becomes None, a linked layer becomes a layer of its own, and a name already taken gets "copy". The copy holds what Duplicate copies (no Timeline lanes, no bindings) and lasts until another project opens.
   - **Delete** (or Backspace) on the selected layer or effect arms the Inspector's **Delete**; a second press removes it. Escape calms it and gives the focus back to the row; any other key calms it too. When a binding would go, the app asks instead.
   - A click on the empty space of Scene effects or of Layers clears the selection.
   - The grouped button in the inspector's head has **Duplicate** and **Delete**. On an image, video, playlist, or camera layer it also has **Duplicate linked**: see [Linked layers](media-and-camera.md#linked-layers).
   - **Change source…**, at the right of the **Source** tab's first line, opens the same picker as **Add layer**, titled **Change source**: the layer takes the kind picked, in place. Its name, opacity, blend, fit, eye, effects with their masks, and what drives them stay. The new source starts at its defaults, but keeps each setting of the old one that it also has (Image and Video share **End**; a playlist picked again keeps how it plays). A media card always asks for its files. Bindings, reactions, and timeline lanes on a setting the new kind lacks go; when a binding would go, a question names it first. One Undo brings everything back. The same Solid color, Gradient, or camera picked again changes nothing; the same Image or Video replaces its file.
   - A linked layer that changes source stops being linked. When an original changes, its linked layers show the new picture; a Solid color or Gradient can't be linked to, so each linked layer then gets its own copy of it.
9. The **scene tabs**: the shown scene is the tab that runs into the frame; the other scenes are tabs of the same shape, a line with no fill, standing on the frame's top line. Click one to show its scene; each shows the scene's picture once one was taken. The small **+** tab (**Add scene**) adds a scene (with a Gradient layer) and puts its name up for typing. The frame's head starts with the shown scene's name, the Play / Pause button (step 10), and a grouped button with **Rename**, **Duplicate**, and **Delete**. **Rename** (or a double-click on a tab) puts the name in the head up for typing, always at the same place: Enter saves, Escape cancels. A project keeps at least one scene. When the scenes do not fit, the row scrolls sideways (wheel, or the arrow keys).
10. In the frame's head, beside the scene's name, one button plays or pauses the preview. While it plays it reads **Playing**, with a pause sign: a click freezes the preview at the beat it is on (on a 1/8-beat step). Paused, it reads **Paused · beat n**, with a play sign: a click plays again. A beat picked in the [Timeline](timeline.md) pauses it too. The tooltip says what a click does. Pause holds the whole picture as it is at the press:
   - the beat, each audio reaction's share, and each controller's value;
   - the effects that remember (Trails, Feedback, Echo, Freeze, Datamosh, Particles) and a **Movement** mask;
   - the scene's videos, animated GIFs, playlists and cameras on their frame (a held camera's **Source** tab still reads **Capturing**).

   The Inspector's paused values, the color wheel's live mark and the **Audio** block show the same moment: each meter holds its reading, and the Beat and Bar lines show the paused beat. Reactions and controllers keep running behind. At **Play** the picture takes their values of that moment; a key pressed while paused does nothing, and acts again from the next press after Play. An edit while paused redraws with the held values. A beat picked in the Timeline moves the lanes only. Play plays the media again; one paused by its own **Pause** stays paused. While the show is On Air and a surface shows the scene, the surfaces keep running and only the preview holds; its videos keep playing, since one player feeds both.
11. The center takes all the spare width. Drag the border at the right of the Layers panel, or at the left of the preview column, to make that column wider; the center gives the room. A line shows on the border when the pointer is over it, amber while dragging. A column stops growing when the center is 480 px wide (the narrowest that keeps every slider and tab of a form), and never gets narrower than its default width (Layers panel 264 px, preview column 480 px). Focused (Tab), the border moves 16 px with Left and Right; Home or a double-click puts the column's default width back. The widths are kept on this computer, for every project.
    - When the three columns no longer fit at their narrowest (a window under 1248 px), the Layers panel folds behind a **Layers panel** button and opens over the center, up to the preview column, with one box behind Scene effects and Layers. A width the window has no room for gives way, the preview column first, and comes back when the window grows.
12. Use **Edit > Undo** and **Redo**, or Ctrl+Z and Ctrl+Y (Ctrl+Shift+Z also redoes). The menu names the edit it would act on, such as **Undo Change angle**.

## Settings

A number that has a range shows a slider with its box beside it; one drag is one Undo step. Its unit shows inside the box, after the number (**%**, **ms**, **°**, **beats**), and the label leaves it out. These pages name a setting with its unit, such as **Opacity (%)**.

Every dialog opens over the dimmed window with an **X**; the X, Escape, or a press outside closes it. A dialog where a name or a size is typed stays open on a press outside. A check box is a sunk square with an amber check.

Layer:

| Setting | What it does |
| --- | --- |
| **Name** | The layer's name in the list. A new layer gets a free name, such as **Layer 2**. |
| **Opacity (%)** | How much of the layer shows, 0 to 100. |
| **Blend** | How the layer mixes with the layers below. Its box shows the mode's small picture and name; a click (or the Up or Down arrow) opens the **Blend** picker: a card per mode, by kind, each with the same two pictures mixed its way (a color ramp over a gray ramp, under an orange, a gray and a blue disc), so the modes compare at a glance. The current mode's card has the amber line. Type to search; a click sets the mode and closes, Enter sets the first card, Escape closes without a change. The kinds: **Normal**; **Lighten** (**Add**, **Screen**, **Lighten**, **Color dodge**); **Darken** (**Multiply**, **Darken**, **Color burn**, **Subtract**); **Contrast** (**Overlay**, **Soft light**, **Hard light**); **Compare** (**Difference**, **Exclusion**); **Color** (**Hue**, **Saturation**, **Color**, **Luminosity**). Blend's Timeline lane chooses its modes as before. |
| **Fit** | Images, videos, and cameras only: **Fill (crop the edges)** covers the frame, **Fit (show it whole)** leaves bars, **Stretch** ignores the picture's shape. Fill is the default. |
| **Visible** | Whether the layer is drawn at all. The same as the layer's eye; this row is where a control is bound to it. |

Solid color (visual source):

| Setting | What it does |
| --- | --- |
| **Color** | The color, as `#RRGGBB`. |
| **Alpha (%)** | How opaque the color is, 0 to 100. |

Gradient (visual source):

| Setting | What it does |
| --- | --- |
| **Type** | **Linear** runs across the frame, **Radial** runs from a center outward, **Angular** sweeps once around a center. |
| **Angle (°)** | Linear: the direction. Angular: where the sweep starts. 0 to 360. |
| **Center X**, **Center Y** | Radial and Angular: the center, as fractions of the frame, 0 to 1. |
| **Radius** | Radial: where the last color is reached, as a fraction of the frame height, 0 to 2. |
| **Repeat** | What happens past the last color: **None** holds it, **Repeat** starts again, **Mirror** runs back and forth. |
| **Color stops** | The colors along the gradient, drawn as a bar with one handle per stop ([Colors](colors.md)). The chosen stop has a **Color**, a **Position** (0 to 1), and an **Alpha (%)**. **Add stop** puts a new stop halfway from the chosen stop to the next one (to the one before, for the last stop), in the color between theirs; **Delete stop** takes the chosen stop out, in two clicks. |

The inspector shows only the settings the chosen type uses.

## Safety

- A value outside its range is refused, not adjusted: the field keeps what was typed, names the allowed range, and the project does not change.
- A gradient always has 2 to 16 stops: **Delete stop** is off at two and **Add stop** is off at sixteen.
- A stop position typed past a neighbor moves the stop to its new place in the list. Stops never end up out of order.
- The preview needs WebGPU. Without it, the preview says **Unavailable on this runtime**. Projoloop never falls back to another renderer.
- If drawing fails, the preview says **Preview failed** and shows the reason. Its letters have a black outline, so they read over a bright picture. It does not show a substitute picture.
- After the graphics device is lost, drawing does not restart by itself.

## Limits

- The Undo history ends when the project closes.
- A layer has no position, scale, rotation, or crop of its own beyond **Fit**: the **Transform** and **Crop & Pad** effects do it ([Effects](effects.md)).
- The preview follows a slider while it is dragged, but not text still being typed.
- A layer's line shows the kind of source ("Video"), not the file's name.
- A visual source is not dragged to another layer.
- While a field holds text that is not applied yet, Ctrl+Z undoes the typing, not the last project edit.
- Repeat has no visible effect on a Linear gradient, which always spans the whole frame.
- Gradient colors and layer blend modes work in linear light, so the middle of a black-to-white gradient is light gray, lighter than in most image editors, and blends can look brighter than in them too.
- **Hue**, **Saturation**, **Color**, and **Luminosity** work within white: a picture brighter than white (after **Add**, say) is taken as white by them.
- At the press of Pause, Feedback or Echo may show one frame more than the last one played.
- Not yet run on macOS.
