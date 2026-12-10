# Timeline

What it does: each scene has a timeline that changes its settings over bars and beats. Control points on a lane set a setting's value at a beat, and the way to the next point shapes how it moves. The timeline loops on the shared beat clock, so the changes stay in time with the music.

## How to use it

1. In **Prepare**, select a layer or an effect and open the Inspector's **Timeline** tab, just before **Cost** ([Prepare](scene-view.md)). With nothing selected (a click on the Layers panel's empty space), the Inspector shows **Timeline of** the scene, every lane of it.
   - The Layers panel and the preview column stay where they are. The tab shows the Timeline over **Add a setting**; the point inspector takes the place of the Audio block above the preview.
   - Edits change this scene on every surface that shows it.
2. The lanes follow what is selected in the Layers panel, and only a setting that changes over time has a lane:
   - a layer: its own settings, its source's, and its own masks';
   - an effect: its settings and its masks';
   - never a child's or a parent's: an effect's lanes don't show for its layer, nor the layer's for an effect;
   - nothing selected: every lane of the scene. A click on the Layers panel's empty space clears the selection.
   - With no lane to show: **No setting changes over time yet.**
3. **Add a setting**, under the Timeline, lists the settings of the same part, in a sunk well. Its search field names where it looks (**Search in Color adjustment…**); Enter takes the first match, Escape clears the search.
   - Each line has the setting's name, then at the right only what the Layers panel does not say (**Source**, a mask's name, or the full path with nothing selected), then its icons.
   - A click adds the setting's lane, with one point at beat 1 that holds the current value, so the picture does not change. The keys go to that lane on the canvas.
   - A setting already on the timeline shows the amber Timeline icon; a click on it goes to its lane.
   - The Timeline icon on a setting's row in the Inspector also adds the lane, then opens the Timeline tab on it.
4. Each lane shows its name on the left, in the lane's color: the setting's name, with **Source** or the mask's name before it when the setting is not the selected part's own (with nothing selected, the full owner). A name too long is cut with "…". Its grouped button has:
   - **Go to inspector** (the Inspector's sign): selects the layer, source, or effect that owns it, on the tab of the setting;
   - **Remove from timeline**: deletes all its points. The setting goes back to its own value, and the keys go to the search. One Undo brings them back.
5. To add a control point:
   - click the lane's empty space, where the hollow point shows. A beat that already has a point on that lane shows none, and a click there adds nothing;
   - or focus the lane with Up / Down and press Enter, which adds it at the preview cursor. Where the lane already has a point, Enter selects that point instead.
   The new point keeps the value the setting had there.
6. Drag a point sideways to move it in time, and up or down to change its value. On an On/Off lane the top half is **On**; on a choice lane (like **Blend**) the height picks the choice drawn there, the first at the bottom. There, a sideways drag keeps the value. It snaps to the **Snap** grid; hold Alt to place it freely. The drag follows the pointer anywhere in the window: outside the lanes, the point goes to the nearest spot inside them (over the preview, the last beat shown). A release anywhere places it. Escape or a right-click cancels a drag.
   - Hold Shift to lock the drag: more sideways, only the beat changes; more up or down, only the value.
   - Hold Ctrl to copy: the dragged points stay, and their copies go where the drag ends and come selected. A copy replaces a point on the very same beat. Let go of Ctrl during the drag and it is a move again. One Undo removes the copies.
7. Hover a point: a tooltip shows its value. While you drag it, the tooltip stays on and shows the new value, rounded as it will be saved (4 significant digits). Right-click a point to delete it, as one Undo step. A lane's last point stays: **Remove from timeline** removes the lane.
8. Select several points with Ctrl+click (it takes a point in or out, at the release), Shift+click (a range on one lane), or a box drawn on empty canvas; with Ctrl held, the box adds to the selection. A click on one point of a selected group selects it alone. **Ctrl+A** selects every point of the lanes shown. A click on a lane's name selects all its points and focuses the lane; Ctrl+click on a name adds them. A click on empty canvas keeps the selection; Escape clears it.
9. Copy, cut, paste and duplicate points:
   - select points of one lane, press Ctrl+C, or Ctrl+X to cut them. Cutting every point of a lane takes the setting off the timeline, as Delete does;
   - focus another lane (a click on its name, or Up / Down), press Ctrl+V.
   - The first point lands on the preview cursor when one is set (**Paused · beat n**); else the points keep their beats. The spacing and the ways to the next point are kept. A pasted point replaces one on the very same beat. The pasted points come selected; one Undo removes them.
   - A number keeps its place along the slider: a point at the top of **Opacity** lands at the top of **Size**. On/Off goes only on On/Off, a choice only on a setting with the same choices, in the same order.
   - Points past the loop's end are left out. A copy from several lanes, another kind of setting, and nothing left to paste are refused. A screen reader hears why.
   - **Ctrl+D** copies the selected points after themselves, on each lane: the copies start one grid step after the last selected point, keep their spacing, and come selected. Copies past the loop's end are left out.
   - The copy lasts until the project closes, in every scene. It is not the system clipboard: a text field keeps its own Ctrl+C and Ctrl+V.
10. The point inspector (right, above the preview) edits the selection. With no point selected it lists the mouse binds, one a line. Selecting another part drops the selected points whose lane leaves the view.
   - **Beat**, counted from 1;
   - **Value**: the setting's own slider and number, **On** / **Off** for a switch, or a list for a choice. One slider drag is one Undo step;
   - **Way to the next point**.
   With several points selected it shows their count, edits what they share, and says **Mixed** where they differ.
11. The ruler (top of the lanes) shows bars and beats, the end of the loop, and the global playhead. Click or drag in it to inspect a beat: the preview shows the scene at that beat, and the button beside the scene's name, in the head of the frame, reads **Paused · beat n**. A click on it plays again (**Playing**); while playing, a click pauses on the beat now.
12. The toolbar (top) has two grouped buttons: **Loop** and **Snap**. The chosen ones are pressed in. The toolbar wraps when the center is narrow. The time scrollbar sits right under the ruler, as wide as the lanes; the zoom buttons (**Zoom out**, **Zoom in**, **Fit loop**, as icons) sit just left of it, under the lane names. The lanes keep at least three lanes of height and scroll when they do not fit.
13. In **Run**, the playing scene's tile shows how far its loop is, as a thin bar.

The loop is drawn three times: the editable one in the middle, with a faded copy before and after, so the seam between loops is easy to see.

## Settings

| Setting | What it does |
| --- | --- |
| **Loop** | How long the loop is: **1 bar**, **2**, **4**, or **8** bars, or **Custom…** (a whole number of beats, 1 to 1024). Default: 1 bar for a new scene; a scene saved without a timeline reads as 4 bars. It can't get shorter than a control point's beat; the toolbar names the points in the way. |
| **Way to the next point** | How the value moves to the next point: **Straight**, **Jump** (holds, then jumps), **Ease in**, **Ease out**, or **Ease both**. Each button shows its curve as a sign; its name is in its tooltip. The last point joins the first across the seam. On/Off and choice settings always jump. |
| **Snap** | The grid points snap to: **Bar**, **Beat**, **1/2**, **1/4** (default), or **1/8** of a beat. Alt bypasses it. |

### Keys

| Key | What it does |
| --- | --- |
| Left / Right | Move the preview cursor one snap step |
| Up / Down | Move between lanes |
| Enter | Add a point on the focused lane, at the preview cursor; select the point already there |
| Alt+Left / Alt+Right | Move the selected points one snap step |
| Shift+Alt+Left / Shift+Alt+Right | Move them one beat |
| + / − | Zoom in / out |
| F | Fit loop |
| Delete | Delete the selected points |
| Escape | Clear the selection |
| F6 / Shift+F6 | Move between the toolbar, lane names, canvas, Add a setting, and the point inspector |
| Ctrl+I | Go to the inspector |
| Ctrl+C / Ctrl+V | Copy the selected points of one lane / paste them on the focused lane |
| Ctrl+X | Cut the selected points of one lane |
| Ctrl+D | Copy the selected points after themselves |
| Ctrl+A | Select every point of the lanes shown |
| Enter / Space on a lane's name | Select all its points (Ctrl adds them) |

The keys can't be rebound. A thin blue line frames the part of the Timeline that holds the keyboard.

## Safety

- The timeline wins over controllers: a setting with control points follows the timeline. In **Layers** its Timeline icon is amber, and the **Bind** panel says **Timeline drives this setting.**
- The eye wins over the timeline: a layer hidden or an effect bypassed with its eye in **Layers** stays off, whatever its lane says. While the eye is on, the lane turns it on and off.
- Each edit is one Undo step, **Remove from timeline** included. Deleting a layer or an effect removes its lanes in the same step; moving an effect keeps them; a copied effect starts with none.
- Timeline values are never saved into the settings: closing the project keeps only the control points.
- Inspecting a beat never moves the global playhead or what the outputs show.
- Lane colors are never the only sign: each lane keeps its name. The colors follow the order shown, so a lane's color can change with the selection.
- **Show mask** and a color pick end when the Timeline opens.

## Limits

- Control points only: no events or timed spans yet.
- Every surface showing a scene plays it at the same beat; a time offset is planned.
- In Run the timeline can't be edited; editing there, and taking manual control of a driven setting, come later.
- The loop length can be changed while On Air.
- No touch editing. No paste onto a setting that is not on the timeline yet.
- Checked on Windows only. macOS is still to check.
