# Keys and bindings

What it does: **Keys and bindings** lists every key and mouse gesture of Projoloop in one sheet, grouped by where it works. It opens on the group of the place you are working in, so the keys you need are on top. The menus, the views and the sheet all use the same keys, so the sheet always matches the app.

## How to use it

1. Press **F1**, or choose **Help > Keys and bindings**. It works in a project, On Air, and on the start screen.
2. The sheet opens with two groups unfolded: the place you are working in, then **Everywhere**. The place is the area that holds the focus (the layers list, the Inspector, the Timeline, the Map, the arrangement tracks, the Stage, Settings). If you have not clicked in the page since switching views, it is the view's own group: **Layers and effects** in Prepare, **Map** in Map, **Arrange tracks** in Run.
3. Click a group's title to unfold or fold it. Each line shows the keys as keycaps, then what they do. Two keys for one action are parted by a slash.
4. Press Escape, or the close button, to close it. The focus goes back where it was.
5. In a project, **Your bindings…** at the bottom opens **Settings > Controllers**, where the keys, MIDI, game controller and OSC controls you bound yourself are listed.

## Groups

| Group | What it lists |
| --- | --- |
| **Everywhere** | New project, Open project, Save, Settings, the views (Prepare, Map, Run), Undo and Redo, Tap tempo, and this sheet. **Prepare** reads "(not On Air)" while On Air, since Prepare is closed then. |
| **Layers and effects** | Clear the selection; copy, cut, paste, duplicate, move and delete a layer or effect (Delete asks for a second press). |
| **Inspector** | Delete a row, move a mask or a playlist entry, move or remove a curve point. |
| **Timeline** | Its parts: **Anywhere in the Timeline**, **On the lanes**, **On the lane names**, and **Mouse** (pan, zoom, lock a drag, remove a point). |
| **Map** | Nudge a corner or point (1 px, 10 px with Shift), remove a shape or mask point, blend bands, and **Drawing a mask**. |
| **Arrange tracks** | Select, copy, cut, paste, duplicate, delete and nudge clips; the mouse with Ctrl, Shift or Alt (add to the selection, copy, keep the track, no snap, zoom). |
| **Stage** | Nudge the picked surfaces (finer or ten times farther), add or remove a surface, lock a drag, change the stage's height. |
| **Output window** | Close the output window. |
| **Settings** | On a BPM step: step by 10 or by 0.1; stop learning a control. |

On macOS the sheet shows ⌘ for Ctrl.

## How keys match

- Ctrl, Alt and Shift must match the line exactly. A key pressed with an extra modifier does nothing: Ctrl+Right arrow does not nudge a Map corner.
- A letter works in either case.
- F1 is kept for the sheet: a controller binding cannot take it.

## Safety

- The sheet reads; it changes nothing. It opens On Air without touching the output.

## Limits

- The app's own keys are fixed for now. Your own controls are bound in **Settings > Controllers**. Changing the app's keys is planned.
- No search in the sheet.
- Not tested on macOS yet.
