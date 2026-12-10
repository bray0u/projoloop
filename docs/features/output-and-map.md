# Output and Map

What it does: puts the scene on a projector or screen, and aligns it there. **Show on display…** in Prepare covers a normal screen in one step. The **Map** workspace handles more: outputs, the display and render size each one uses, mapping surfaces fitted by their four corners and bent by a mesh, surfaces cut to a free shape, masks that keep part of an output dark, edge blend for overlapping projectors, the scene each surface starts with, and test patterns.

## How to use it

Show the scene on a screen:

1. In **Prepare**, point at the preview and click **Show on display…**, the projector sign at the bottom right of the picture (offered while the project has one output with at most one surface).
2. Pick a display in the **Display** list, the same list as Map's, with no **None**. The editor's own display is marked **(editor)**; choosing it says **Esc stops.** With only one display, it is already chosen.
3. Click **Show**. The scene fills that display, borderless, with no editor interface. On the editor's display, the show keys still work (**T** taps the beat, controller keys play); Ctrl and Cmd keys, Delete, and Backspace do nothing there.
4. To stop, choose **Show on display…** again and **Stop projection**, or press Escape on the projection.

Fit in Map:

1. Click **Map** in the workspace bar. Prepare keeps running in the background: video, cameras, and projection never stop when you switch.
2. The view has three columns: **Outputs** at the left edge, the panel, then the canvas at the right edge. **Outputs** lists each output with its state, its display, its surfaces with the scene each starts with (**Surface 1 · Scene 1**), then its masks.
   - One thing is selected at a time: an output, a surface, or a mask. Its line in the list is amber and pressed in.
   - Click an output's line to select the output alone: the panel shows its settings, and no surface has handles. Click a surface, in the list or on the canvas, to select it: the panel shows only that surface (titled **Surface 1 · Output 1**).
   - Map opened with nothing selected shows the first output with its first surface. **+ Output** and **Duplicate output** select the new output's first surface. After a selected surface is deleted, its output's first surface is selected, or the output alone when none is left.
   - The canvas shows exactly what the selected output projects, in the shape of its render size.
   - Each surface has a color: its dot in the list and its outline on the canvas. The selected one is also thicker, with its corner handles.
3. Select the output and choose its **Display**. Then click **Start projecting** above the canvas. While it projects, the button reads **Projecting · click to stop**.
4. Move the selected surface's corners:
   - Drag a handle to move one corner, or drag inside the surface to move it whole. Hold Shift to keep the move horizontal or vertical, whichever way you went furthest. Escape before you let go cancels the drag.
   - A click on empty space, on the output or around it, clears the selection: the panel shows the output. Escape does the same when nothing is being dragged or nudged.
   - The panel lists these binds under its settings, one a line, for what is selected.
   - Focus a handle and use the arrow keys to nudge it one display pixel; Shift moves ten. A run of nudges becomes one Undo step when you leave the handle.
   - Or type exact values under **Corners**, in pixels of the display (**px**) or percent of the frame (**%**). The unit shows inside each field.
   - The Reset sign beside the unit choice (**Reset to full frame**) puts the four corners back. A double-click on the **X** or **Y** before a field puts that one value back to its full-frame place.
5. Bend the picture with a mesh: under **Mesh**, set **Columns** and **Rows** (1 to 8 each). 1 × 1 is the four corners alone.
   - Raising the grid puts its new points where the picture already is: nothing moves on the wall. The grid lines show on the selected surface only.
   - Move a point like a corner: drag it, or focus it and use the arrow keys. Corner handles are larger than the other points. A selected point that is not a corner shows its **X** and **Y** under **Mesh** (**Point 2, 1**).
   - Between points the picture is stretched in straight lines; more points give a smoother bend. Moving a corner carries the whole grid.
   - Lowering the grid drops points, and Undo brings them back. **Reset to full frame** goes back to four corners.
6. Cut a surface to a shape: under **Opacity (%)**, **Shape** is **Rectangle** or **Free shape**.
   - **Free shape** starts as the four corners. Its points are squares, drawn over the round corner handles, so both can be grabbed.
   - The corners still place the picture; the square points cut it, and nothing shows outside the shape. Moving a corner carries the shape; a mesh bends the picture, never the cut.
   - Double-click an edge to add a point there. Select a point and press Delete or Backspace to remove it; a shape keeps at least 3 points and has at most 32.
   - **Rectangle** shows the whole surface again.
7. Keep part of an output dark with a mask: click **+ Mask** beside **+ Surface**, then click points on the canvas.
   - Click the first point or press Enter to close the shape. Backspace removes the last point; Escape stops drawing. While you draw, the list and the panel show the output.
   - When the shape closes, the mask is listed under its output, after the surfaces, with the mask icon, and selected (**Mask 1 · Output 1**).
   - Everything under a mask is black on the output, the test pattern too. **Feather (px)** softens its edge (0 to 200); **Invert** shows only the inside.
   - Its points are squares and move like corners. Double-click an edge to add a point; Delete or Backspace removes the selected one. Drag the outline to move the whole mask; Shift keeps the move horizontal or vertical.
   - **Delete mask** in the panel takes two clicks: the first asks, the second deletes.
8. Blend two overlapping projectors: select the output and find **Edge blend** after **Render size**.
   - With no blend it reads **No blend**. Click **+ Left**, **+ Right**, **+ Top** or **+ Bottom** to fade that edge; it starts at 200 px.
   - Each edge in use has its own group: **Width (px)** (1 to 1000 pixels of the render size), **Power** (0.5 to 4) and a **Remove** button. One **Gamma** row (1 to 3) serves all edges. Edges that are off stay in one line of buttons.
   - On the canvas each edge has a dashed line at the inner end of its fade, with a knob and its width. Drag the knob; the arrow keys move it 1 px, Shift 10 px.
   - Set the same **Width** on the edge of each projector that overlaps (**Right** on one, **Left** on the other) and the shared strip stays at one level. A corner where two edges meet gets both fades.
   - The fade covers surfaces and masks, and the **White** test pattern shows it. A blacked-out output stays black.
9. **Test pattern** above the canvas shows **Grid** (lines, corner squares, a center cross, and the output's name) or **White** on every surface of that output, instead of the scene. **Off** brings the scene back.
10. **+ Output** adds an output with its own full-frame surface. **+ Surface** under an output adds a surface to it. Both select what they add.
10. For the selected surface, **Starts with** is a dropdown that shows the Starting scene with its picture; open it to choose from the scenes, each with its picture, or **None** ([Run](run.md) changes it during the show). **Opacity (%)** is a slider and a typed value; one drag is one Undo step.
11. The grouped button beside a surface's name has **Duplicate surface** (the copy sits on the same output, shifted a little, named "… copy") and **Delete surface**. The one beside an output's name has **Duplicate output** (it copies the surfaces, not the display) and **Delete output**. Each is one Undo step.
12. Select an output to set its **Render size**: **Width (px)** and **Height (px)**. With the chain sign on (**Keep the display’s shape**, its ratio in the tooltip), one value follows the other. With no size set, the output renders at its display's resolution on this computer, or 1920 × 1080 with no display; a gray dot marks a changed size, and a double-click on **Width** or **Height** puts the display's value back.
   - Each scene renders once, at the size its largest surface needs: the box of that surface's corners (and mesh points) on its output, rounded up to 16 px and never past the output's render size. Other surfaces showing it get it shrunk or stretched. A selected surface says so: **Scene 1 renders at 1920 × 1080 for its largest surface.**
   - The size follows a corner when its drag or its run of arrow keys ends. A scene's effects that remember start over when its size changes.
   - A scene on no surface, and its Prepare preview, take the first output's render size.
13. The canvas takes all the spare width. Drag the border between **Outputs** and the panel, or between the panel and the canvas, to widen the column at its left, as in Prepare. A column stops growing when the canvas is 386 px wide, and never gets narrower than its default width (Outputs 280 px, the panel 480 px). All three columns fit in the smallest window. Focused (Tab), a border moves 16 px with Left and Right; Home or a double-click puts the default width back. The widths are kept on this computer, for every project, apart from Prepare's and Run's. A width the window has no room for gives way, the panel first.

Map while On Air ([Run](run.md)):

1. Map opens protected: you can select and inspect everything, and nothing changes.
2. Click **Enable live editing** above the canvas, then confirm. The output shows **LIVE EDIT**, above the canvas and in the list. Its surfaces' corners, mesh and shape points, **Reset to full frame**, **Starts with**, and **Opacity (%)**, its masks' points, **Feather (px)** and **Invert**, and its **Edge blend**, can change; they go straight to its On Air output. Points show on the canvas only once live editing is on.
3. **Lock destination** protects it again. LIVE EDIT also ends when you leave Map, when the output stops projecting, or when On Air ends.
4. Some changes ask first, with what they will do to the show: what a surface starts with (**Change scene**), an output's display, stopping projection, and a test pattern. Turning a test pattern off never asks.
5. **Review live changes** (above the canvas, at the right) lists each LIVE EDIT session and its changes, with **Undo last live change** and **Revert all session changes** (as one change you can undo).

Record an output to a video file:

1. Start projecting the output. **Record…** sits in its toolbar, after the projecting button; it is refused with "Start projecting first." until then.
2. Click **Record…**. The save window opens in the folder of your last recording (kept for this computer), or in Videos the first time, with the name "<project> · <output> <date time>.mp4".
3. While it records, the button shows a lit dot and the running time, and the header shows the same mark in every view. Click the mark to show that output in Map.
4. Click the button again to stop. The file is an MP4 with H.264, at the output's size, 30 frames a second.
5. One output records at a time; the other outputs' buttons say which one records. Show health shows a **Warning** while a recording runs, and On Air arms with it as an accepted warning.

## Settings

| Setting | What it does |
| --- | --- |
| **Name** (output, surface) | The name in the list and on the Grid pattern. |
| **Display** | The display this output shows on, on this computer only: it is never saved in the project. A display another output uses can't be chosen. |
| **Starts with** (surface) | The scene the surface shows when the project opens, or **None**. A surface that starts with nothing stays empty until Run picks a scene. |
| **Opacity (%)** (surface) | How much of its scene the surface shows, 0 to 100. |
| Corner **X**, **Y** | Each corner's place in the output. **px** counts pixels of the display; **%** counts percent of the frame. With no display there are no pixels to count, so the values are in percent. A corner may sit outside the frame. |
| **Test pattern** | **Off**, **Grid**, or **White**, per output. Never saved, never undone. |
| **Render size** (output) | **Width (px)** and **Height (px)**, from 64 to the display's resolution (to 7680 × 4320 with no display). None set: the display's resolution, or 1920 × 1080. A smaller display shows the size lowered to fit; the saved value comes back with a larger display. |
| **Keep the display’s shape** (output) | The chain sign: on by default, Width and Height keep the display's shape (16:9 with no display). |
| **Columns**, **Rows** (surface) | The mesh grid, 1 to 8 each. A mesh is saved only above 1 × 1. |
| **Shape** (surface) | **Rectangle**, or **Free shape** (3 to 32 points) that cuts the surface's picture. |
| **Width (px)**, **Power**, **Gamma** (edge blend) | Per edge: how many pixels fade to black (1 to 1000) and how the fade bends (0.5 to 4, 2 by default). Per output: the projector's gamma (1 to 3, 2.2 by default). |
| **Name** (mask) | The name in the list. |
| **Feather (px)** (mask) | The soft edge, 0 to 200 pixels of the output. |
| **Invert** (mask) | Show only the inside of the mask. |

An output's state, shown in the list with a shape and a word:

| State | Meaning |
| --- | --- |
| **○ Not projecting** | It has a display and is not projecting. |
| **○ No display** | No display is chosen yet. |
| **◔ Starting** | The projection window is opening. |
| **● Projecting** | Projecting. |
| **✕ Display not connected** | Its display was unplugged, or came back changed and must be chosen again. Projection stopped; everything else is kept. |
| **◇ Ready to review** | The same display is back. Check it, then start projecting again. |
| **! Failed** | The projection window did not open. |

## Safety

- Opening a project never starts projection, a test pattern, or anything else on a display.
- A disconnected display stops only its own output. Content never moves to another display, and a returning display never resumes by itself. A display that comes back with another name or resolution must be chosen again.
- One display serves one output at a time.
- **Start projecting** stays in place when the output can't project, and says why beside it.
- Corners that cross or fold in show nothing on that surface; the panel says so, and the outline is dashed. A free shape or a mask whose points lie on one line shows nothing or hides nothing, and the panel says so.
- A mask is fixed: no Bind, no React, no Timeline.
- Colors are never the only sign: states have a shape and a word, and the selected surface is pressed in and thicker.
- Deleting a surface or an output that a binding shows a scene on asks first and takes those bindings along; Undo brings them back (see [Controllers](controllers.md)).
- After a delete, the keyboard focus keeps a place: the panel, else the selected surface in the list, else **+ Surface**, else **+ Output**.
- Closing the project or the editor closes every projection window. The projection page holds only the picture: no editor code and no access to files.
- A disconnection, a failed projection, or a projection window closed from outside is announced once, without taking focus.
- A projection window closed from outside (Alt+F4, the taskbar, Esc) stops only its own output, and Run's Health reads it as **Closed**. On Air it is a Critical incident.
- Run's Health offers **Show on display** on the line of each output that is not projecting and whose display is ready, On Air or Off Air. It opens the output on the display it had.
- On Air, **Start projecting** works with no live editing for an output that is not projecting. Stopping one still needs live editing.
- **Settings > Render > Close output windows On Air**, on by default and kept for this computer: off, Alt+F4, Esc and the taskbar cannot close a projection window On Air. Stop, Off Air and closing the app still close it.
- The preview and every output are drawn once per display refresh. Changes that arrive between two refreshes (reactions, the Timeline, controllers, new pictures) show together at the next one. If the system stops giving refreshes, the app still draws 20 times a second.
- On Air, adding, duplicating, renaming, or deleting outputs, surfaces and masks, and changing a render size, wait until Off Air. Edge blend can change with LIVE EDIT on and is listed in Review live changes.
- On Air, a Run launch that puts a scene on a larger surface makes it render larger, so its effects that remember start over.
- A recording is written to disk as it runs, so a crash or a full disk keeps what was written. A full disk or a refused write stops it and says how much was kept.
- A recording never slows the show to keep every frame: when the encoder falls behind, it leaves frames out. A still picture keeps being drawn at 30 frames a second while recording.
- A recording stops with its output: stopping projection On Air asks first and says "The recording stops too."; a lost display stops it with a note. Closing the project or the app finishes the file first.

## Limits

- Checked on Windows only. macOS is still to check.
- The arrow keys have no finer step with Alt: one display pixel is the smallest move. The Delete key does not delete a whole surface or mask; use the panel's button.
- The mesh bends in straight lines between its points: no curve handles. Masks are free shapes only: no quick rectangle or ellipse yet.
- Edge blending and 3D arrangement come later.
- Checked on one display only: the mesh, masks and free shapes on a projector and a real wall are still to check. Edge blend was read as pixel values on one screen; two real projectors are still to check.
- Edge blend has no black-level compensation: the dark outside the overlap is not lifted to match the strip. No wall layout either: you set each Width to match the physical overlap.
- No canvas zoom or pan yet.
- Surface colors are not saved, and repeat after six surfaces on one output.
- Recording keeps the show's timing first: frames can be left out under load. Rendering every frame to a file, slower than real time, is planned.
- A recording is one output at a time, at its output's size (at most 4096 px a side), with no sound.
- Recording cost was measured on the desktop only; the laptop (Iris Xe) is still to measure.
