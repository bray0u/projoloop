# Run

What it does: the **Run** workspace performs the show. One page: the **stage** on top (every surface, with its live picture), under it one container that shows either the **arrangements** (scenes laid out over time, one track per surface) or the **show presets** (a scene per surface, recalled in one press). The right column plays the show from pads, changes scenes by itself with **Auto**, and holds the show's health. **On Air** protects the show from accidental edits, and **Blackout** blacks every On Air output in one press.

## How to use it

1. Click **Run** in the workspace bar. Prepare and Map keep running in the background.
2. The stage is always on top (see [The stage](#the-stage)). Under it, the switch at the right end of the tab line chooses what the container holds: **Arrangement** (the default) or **Preset**. The tab line then lists the arrangements or the show presets, with a green plus to add one.
3. The right column has two tabs, as icons: **Show** and **Health**. Their names are in the tooltips.
4. The **Show** tab, from the top: **Launch timing**, **Start transition** and **End transition**, then **Show presets** (the **Auto** pad, then one pad per preset), then **Arrangements** (one pad per arrangement, once there is one). The pads of a group are one block in a recess, cut by lines.
5. Click a preset pad to bring back the scene of each surface it holds, on its outputs, at the launch timing. With **Next beat** or **Next bar**, the pad gets a dashed line and counts down ("Next bar · in 2 beats"); click it again to cancel. The pad of the preset in use has an amber line and a darker background. A preset whose output, surface, or scene is gone is dimmed, and the reason is written under the pads. Off Air with Editing unlocked, a click on a preset or arrangement pad also opens its tab under the stage, and the switch goes to the pad's kind. On Air or with Editing locked, the pad runs only. A bound control never changes the view, and the **Auto** pad opens nothing.
6. The **Auto** pad changes scenes, show presets and arrangements by themselves. Click it to turn Auto on or off.
   - Off, its note says what it does: "Scenes in order · every 8 bars". On, it is amber and names the next change: "Next: Scene 2 · in 3 bars".
   - Each change shows a scene on every surface (or each surface its own, see **Surfaces**), shows a show preset's scenes, or starts an arrangement, at the launch timing. Counting bars, it lands on the bar.
   - An arrangement turn starts the arrangement and Auto stays on. While it plays, the note reads "Playing Intro" and nothing counts. Once it ends (a looping one: after one pass) the count starts again and Auto goes on with the item after it. Starting an arrangement by hand still turns Auto off.
   - A recall of your own wins: the count starts again from it, and Auto goes on from what shows.
   - The setup button under the pad opens the setup under the whole group. Off Air it changes freely; On Air it needs Editing unlocked, and Auto still turns on and off while Editing is locked.
   - With fewer than two items to go through, the pad is grayed and its tooltip says why.
7. Under each pad, and under Auto, a small button binds a key or a controller: it opens **Controls for …**, which listens at once, so move the control and it is bound, then **Done**. A press on the pad itself always runs the pad. Once bound, the button shows the control's glyph. Binding is Off Air only: On Air the buttons are dimmed and say why.
8. Click the On Air control in the project header (**OFF AIR · Go On Air**; it is there in every workspace). A preflight check lists anything not ready, by level (**Healthy**, **Advisory**, **Warning**, **Critical**), each with a way to fix it (**Open Map**, **Open Prepare**, **Open Controllers**, **Retry save**). Critical problems block arming; warnings need **Arm with warnings**.
9. On Air, the control turns orange-red and says **LIVE · Leave**. Prepare is locked, and Map is protected (see [Output and Map](output-and-map.md)). Editing is locked (see **The running view** below). Click **LIVE · Leave** to leave On Air.
10. **Blackout** (beside the On Air control, or bound to a control) blacks every projection at once; the header shows **LIVE · BLACKOUT** and the button becomes **Restore output…**. The stage keeps showing the show. **Restore output…** opens **Review output**, which checks the outputs again; **Restore output** there brings the picture back. Off Air, a right-click on Blackout opens its controls, to bind it.
11. The **Health** tab holds the show's health: **Show is healthy**, or the worst problem and how many more, then each output's state, the beat clock, inputs and controls (one line per problem; a camera or screen that failed or was never picked has **Pick…**, which opens the camera list or **Choose a surface**, On Air too), project safety, and **Incidents this session**. While something needs attention, a red ✕ shows before the tab's icon; the tab never opens by itself, except when the performance strip asks for it. **Full details** adds the display of each output, the rendered scenes, what waits for its beat, the last show preset, and **Performance**; under it, **Frame time capture** measures the whole show (see [Diagnostics](diagnostics.md)).
12. Drag the border at the left of the right column to change its width, as in Prepare. It starts at 480 px, goes from 480 to 760 px, and stops growing when the page is 386 px wide. Focused (Tab), the border moves 16 px with Left and Right; Home or a double-click puts 480 px back. The width is kept on this computer, for every project.
13. In a window 1280 px wide or less, the right column folds behind a button at the right end of the tab line, after the switch. A press opens the column over the page, from under the header down, at its width. The same button, at the right end of the column's own tab line, closes it; so does a click outside it. Health's red ✕ shows on the button too.

## Show presets

A show preset holds one scene (or Off) per surface, on the outputs it includes, and the live controller values of the moment.

1. Switch to **Preset**. Each preset is a tab. The green plus makes a preset at once, with no dialog: the next free name ("Preset 3"), every output, the scenes shown now, and the live controller values. Its tab opens with the name ready to type: Enter saves it, Escape keeps the name it got.
2. A tab opens its preset to look at and change. Opening it recalls nothing.
3. The toolbar: **Recall** (at the launch timing; it reads **In use** while the preset is the one in use), then **Update** (at once: the scenes shown now and the live controller values, on the outputs the preset includes; one Undo step), **Rename** (the name is typed in the tab; a double-click on the tab does the same), **Duplicate**, and **Delete** (two clicks). Deleting a preset a binding recalls asks first and takes the binding along; Undo brings both back.
4. **Outputs**: one box per output. Clear a box to leave an output out: its rows wait, dimmed. An output ticked back in comes back with its surfaces Off. The last output can't be cleared.
5. **Live controller values**: checked while the preset stores some, with their count ("2 stored"). Clear the box to drop them. **Update** stores them again.
6. Then one row per surface, grouped by output: every scene of the project with its picture, then **Off**. The lit one is the preset's, with the show's start mark before its picture. Click another to change it. A long row scrolls sideways.
7. While a preset is open and nothing plays Off Air, the stage shows its scenes. A preset opened by its pad is the exception: the stage stays on what projects, so the pad's fade is seen, until the preset changes, **Update** or the plus is pressed, or another preset's tab is clicked.
8. A change to the preset in use shows at once, whatever the launch timing; Undo puts it back.
9. On Air, presets are locked until Editing is unlocked: an orange line says so, and the rows are dimmed. **Recall** still works.

## Settings

| Setting | What it does |
| --- | --- |
| **Launch timing** (Show tab) | **Immediate**, **Next beat**, or **Next bar** (4 beats). Applies to recalls, Auto, and arrangement pads. Changes Off Air; On Air, a line says why it can't. |
| **Start transition** (Show tab) | How a scene comes in on a surface: **Cut** (the default), **Fade**, or **Crossfade**. The show's default: a clip may set its own. Changes Off Air. |
| **End transition** (Show tab) | How a scene leaves: **Cut** (the default) or **Fade**. The show's default: a clip may set its own. Changes Off Air. |
| **Start length** and **End length** (Show tab) | In the unit of **Fade lengths**: 0.25 to 16 beats, by quarter beats, or 0.1 to 30 seconds, by tenths (the default is 1). Both lengths are kept. Shown unless the side is Cut. |
| **Fade lengths** (Show tab) | **Beats** (the default) or **Seconds**: what a change made by hand (a preset, a pad, a bound control, Auto) times its fades on. In Seconds a fade lasts the same at any tempo. An arrangement does not read it: counted in bars it uses the show's beats, counted in seconds or minutes the show's seconds. Shown unless both sides are Cut. Changes Off Air. |
| **Editing** (the lock, first part of the **Arrangement** / **Preset** switch) | Off Air a project opens unlocked. Going On Air locks. Locked, nothing in Run can be edited and the running view shows under the stage. Two clicks on **Arrangement** or **Preset** unlock. |
| **Full details** (show health) | Shows more. Frame times are measured only while its Performance list is on screen. |
| **Goes through** (Auto setup) | Three check boxes: **Scenes** (the default), **Show presets**, **Arrangements**. A box shows once the project has some of that kind; the last checked box can't be cleared. |
| **Order** (Auto setup) | Over all checked kinds joined (scenes, presets, arrangements): **In order**, back to the first after the last, or **Random**, never the same twice in a row. |
| **Surfaces** (Auto setup, with two surfaces or more) | For a scene turn: **All together** (the default) or **Each its own**. Each surface gets its own scene, never its own last, and no two share one while there are scenes enough. A preset or an arrangement turn sets its own surfaces. |
| **Every** and **Count** (Auto setup) | How often: 1 to 999 **Bars** (the default is 8), **Seconds** or **Minutes**. Counting bars, Auto waits while the beat clock is paused. |
| **Includes** (Auto setup) | One box per item of the checked kinds, a heading per kind. Clear a box to leave it out. A show preset that can't be recalled, or an arrangement with no clip that can play, is passed over. |

Every preset, arrangement, Auto, and Blackout can be bound to a key or a controller. See [Controllers and bindings](controllers.md).

## The running view

1. Click the lock, the first part of the **Arrangement** / **Preset** switch. Editing is locked, Off Air or On Air. Going On Air locks by itself.
2. Under the stage, the tabs give way to one lane per surface, grouped by output. A fixed line marks now; the scenes roll left under it. What played is dimmed at its left; what comes is at its right.
3. Pads still work. A press shows on the lanes at once: a change that waits for its beat or bar is dashed and amber until it lands; Auto's next turns are lighter and dashed; a playing arrangement shows its clips ahead.
   - Each clip shows its start and end marks, read-only. A scene asked by a pad, a preset or Auto shows its start mark only: its end is not known yet.
   - The parts there are as wide as their beats too. The playing scene's picture and name stay pinned just right of the now line; while a start plays, they wait at the start part's inner edge.
   - Touching clips with the same scene show as one: the first clip's start, the last one's end.
4. The scale is fixed: 16 bars across. The ruler counts the playing arrangement's bars, else the beat clock's.
5. Nothing on the lanes can be clicked. Locked, Run refuses edits: presets, the Auto setup, arrangements, clips and stage places.
6. To unlock, click **Arrangement** or **Preset**: the part asks, a second click unlocks and opens that view.

The past on the lanes is kept since the project opened and is not saved.

## Transitions

A scene on a surface has two transitions: a **start** (how it comes in) and an **end** (how it leaves).

- Start kinds: **Cut**, **Fade** (rises from nothing), **Crossfade** (blends from what the surface shows). End kinds: **Cut**, **Fade** (falls to nothing).
- The show holds a default start and a default end (Show tab). A clip of an arrangement may set its own for each side; a side it does not set follows the show.
- A **Fade** rises and falls evenly for the eye: halfway through, the scene looks about half as bright.
- A **Crossfade** blends the two scenes, with no dark dip midway, even on a surface below 100 % opacity or with a mesh.
- Each follows the beat clock, tempo changes included.
- Where a Fade or Cut shows nothing, what is under the surface shows (black where nothing is).

In an arrangement:

- A clip's start begins at the clip's start. Its end finishes at the clip's end: the scene is gone when its clip is over.
- Two touching clips, an end Fade then a start Fade: the picture dips to black between them.
- A start Crossfade blends from the clip before, which plays whole up to there: its end is not played. After a gap it blends from nothing.
- A start and an end longer than their clip together are shortened in proportion to fit it.
- The same scene on two touching clips just goes on: no end, no start. So does a scene already on the surface when its clip starts.
- A loop's wrap counts as touching when the last clip ends at the arrangement's end and the first starts at 0. A loop of one clip plays its end, then its start, at each wrap.
- **Hold** and stopping play no end: the scene stays.

Everything else (a pad, a show preset recall, an Auto turn, a bound control) uses the show's start and end, never a clip's:

- From where the change lands (its beat or bar), the leaving scene's end runs, then the new scene's start. A Cut side takes no time. For both scenes on stage at once, choose Crossfade.
- To or from **Off**, the picture fades out or in.
- A new change on a surface during its transition ends the running one at once.

The show's transitions and each clip's own are saved with the project. A new project has Cut and Cut, 1 beat.

## Arrangements

An arrangement lays scenes out over time: one track per surface, grouped by output in Map's order. Each clip on a track shows one scene for a while; between clips the surface shows nothing.

1. With the switch on **Arrangement**, click the plus on the tab line to add **Arrangement 1**. Each arrangement is a tab; **Rename**, **Duplicate** and **Delete** (two clicks) sit beside **Play**.
2. The **Scenes** list is at the right of the tracks: every scene, with its picture.
3. A click on a track's name picks its surface; Ctrl+click adds or removes one. A picked name is amber with a bar at its left; on the stage, a picked surface is amber with its name filled amber, and the selected clip's surface has a dashed outline.
4. Drag a scene from **Scenes** onto a track. The clip starts at the snapped time and lasts 4 bars (10 s in Seconds), cut short by the next clip. A drop on a clip that plays there cuts that clip. A drop on a picked track goes on every picked track: the dashed box shows on each.
5. A click selects a clip. Ctrl+click adds or removes a clip. Shift+click selects the clips of that track from the last clip clicked to this one. A drag from an empty part of the tracks draws a box that selects the clips it touches (Ctrl adds). Escape or a click on an empty part clears the selection; with no clip selected, Escape unpicks the surfaces picked by their track names. During a drag or a box, Escape cancels it: nothing changes.
6. Drag a clip to move it, along its track or onto another one; a group moves as one. Where there is no room, the clip shows red and goes back when let go. Ctrl+drag leaves the clip and drops a copy (a plus sign shows on it). Shift+drag keeps the clips on their track. A clip's tooltip names the three drag keys (Ctrl, Shift, Alt).
7. Drag a clip's left or right edge to change its start or its end; every selected clip's same edge follows. An edge stops at the next clip; the shortest clip is one Snap step (with Alt, 1/4 beat or 1/10 s).
8. Keys on the selection: the arrows move it by a Snap step, by 4 steps with Shift, by the finest step with Alt (1/4 beat, 1/10 s; 1 s in **Minutes**); Delete removes it; Ctrl+A selects every clip; Ctrl+C copies, Ctrl+X cuts, Ctrl+V pastes at the cursor (tracks and gaps kept), Ctrl+D duplicates right after the group. Each is one Undo step.
9. A clip is a three-part slab: its start part, its scene's picture and name, its end part. A Fade or Crossfade part is as wide as the time it plays at the current zoom (beats in **Bars**, seconds in **Seconds** and **Minutes**, at any tempo), with its line drawn over it (rising for a start Fade, falling for an end Fade, a cross for Crossfade). A Cut part is as wide as the length it keeps for a later Fade, with its sign on a hatch; in the running view a Cut stays narrow. A side that is not played (an end before a Crossfade, the last end of an arrangement that holds) keeps its sign alone. A part is never narrower than 24 px, so it stays easy to click. A muted part follows the show; one in the text color is the clip's own. To give a clip another scene, delete it and drop the other scene.
10. Click a clip's start or end part to change that side. Its list opens under it: **Show default**, then the kinds. A Fade chosen on a Cut takes the length the Cut kept. The part is amber while the list is open; a press outside closes it. With several clips selected, the change goes to the same side of all of them, in one Undo step. A drag from a part still moves the clip. A copied clip keeps its own sides.
    - To set a side's length, drag the part's inner edge (the last 6 px toward the picture; the pointer turns into a resize arrow). While dragging, the edge is amber, the length reads above it ("4 beats", or "2 s" in **Seconds** and **Minutes**), and a dashed line marks where the edge was. The drop is one Undo step.
    - The length lands on **Snap** and is never under one step, nor over 16 beats; hold **Alt** for the finest step. In **Seconds** or **Minutes**, the length is in seconds, 0.1 to 30, and a 10 s or 1 min snap uses 1 s.
    - The part stops at the other part. With several clips selected, the same side of each changes, each stopping at its own room.
    - A side that follows the show becomes the clip's own when dragged; the show's default never changes. A Cut stays a Cut: only the length it keeps changes.
    - No edge to drag: a side that is not played, a Cut with no room left beside the other side's Fade, and the running view.
    - A clip narrower than 72 px drops its name, then both parts; the picture stays. Zoom in to change its sides.
11. Click the ruler to set the cursor. **Play** starts there and reads **Playing** while it plays; click it to stop. The outputs and the stage show it.
12. In the **Show** tab, each arrangement has a pad ("16 bars · Loop"). A press starts it at the launch timing's boundary, from its beginning; it reads "Bar 3 of 16" (in Seconds "0:42 of 2:00") while it plays. A second press stops it; the scenes stay.
13. A show preset you recall wins on its surfaces. The arrangement goes on on the others and takes each one back at its next clip.
14. On Air, an arrangement is protected, as Map is: it refuses changes. **Enable live editing** (confirmed) opens one arrangement at a time to changes, a clip's start and end included: **LIVE EDIT** shows, **Review live changes** lists each one, with **Undo last** and **Revert all**; **Lock arrangement** ends it. Switching to **Preset** ends it too. The tab plus, Rename, Duplicate, Delete, Time and Length wait for Off Air.

| Setting | What it does |
| --- | --- |
| **Time** (toolbar) | **Bars**, **Seconds** or **Minutes**: the unit of the arrangement's length, of its clips, and of each clip's own start and end length. Counted in seconds or minutes, nothing in it follows the tempo: a fade runs on the clock on the wall. A switch between bars and time converts every time once, at the current tempo (a length stays within its limits); the cursor and a playing arrangement keep their place. |
| **At the end** (toolbar) | **Loop**, or hold the last scenes. |
| **Snap** (toolbar) | Follows the unit. Bars: Bar, Beat, 1/2, 1/4. Seconds: 10 s, 1 s, 1/2 s, 1/10 s. Minutes: 1 min, 10 s, 1 s. Alt while dragging leaves it. |
| Zoom (above the ruler) | The buttons, the slider, or Ctrl+wheel. |
| **Length** (left of the ruler) | How long the arrangement lasts, in its unit. |

- One arrangement plays at a time. Starting one by hand turns Auto off; turning Auto on stops it. Auto starts its own arrangement turns and stays on.
- Deleting a scene or a surface that clips use asks first ("Also removes 3 clips in 2 arrangements.") and takes the clips along; Undo brings them back.
- Arrangements are saved with the project. What plays is not: a project opens with none playing.

## The stage

The band on top of the page shows every surface of every output in one picture, placed as the room looks. Placing a surface here changes nothing on the projectors.

1. Each surface starts in its Map shape and spot, in Map's colors; outputs sit side by side in Map's order. A new surface joins its output's group.
2. Each surface shows its picture live, warped into its outline as on the projector:
   - playing or On Air: what the surface projects now;
   - stopped Off Air, in Arrangement: its scene at the cursor;
   - stopped Off Air, in Preset: the open preset's scene (what the surface projects now after a pad opened the preset, until it is changed);
   - with no arrangement and no preset open: what the surface projects now.
   Where two surfaces cross, the light adds.
3. A click on a surface picks it; Ctrl+click adds or takes out one. The track names follow the picks. Escape, or a click on the stage's empty background, unpicks them all.
4. Drag a surface to move it; picked ones move together. The last picked shows a box: drag a corner to size it (its shape kept), the round handle to turn it. Shift+drag keeps a move horizontal or vertical. Escape during a drag puts the surface back. The arrow keys nudge the picked surfaces, ten times more with Shift, a tenth with Alt. Each move is one Undo step. The stage always fits every surface: no zoom, no scroll.
5. Once a picked surface was moved, a button shows at the stage's top right corner: **Back to its Map place**. It puts every picked surface back in its Map spot, unturned.
6. Drop a scene from **Scenes** onto a surface: a clip starts at the cursor on its track; on a picked surface, one on each picked.
7. Drag the band's lower border to set its height, 120 to 640 px; Home on it puts 240 px back. The height is kept on this computer.
8. On Air, the stage only picks, unless the arrangement is in live editing: then a move is listed with the clip changes, and **Revert all** puts the surfaces back too.

## Scene pictures

- A scene's picture (in a preset's rows, the Scenes list, and on clips) is a small still of its scene, kept in `Projoloop Data\Cache\Scenes\`, not in the project. Deleting that folder only means the pictures are taken again.
- It is taken about a second after you last changed the scene in Prepare, and each time the scene starts playing on a surface. It does not move while the scene plays: the stage is the live picture.
- A scene with a file or a camera gets its picture once that media is ready, the first time the scene is shown in Prepare or on a surface. Until then its place is an empty box.

## Safety

- Arming On Air runs the preflight first. Critical problems, such as a failed or disconnected output that the show uses, block it.
- From the preflight to the end of On Air, every paired camera runs, its scene shown or not: a scene never waits for its camera to open (see [Media and camera](media-and-camera.md)). A camera of a scene not shown that starts or fails is a Warning, not Critical.
- On Air, Undo and Redo stop at the moment you armed: nothing from before can be undone during the show.
- On Air, only Tap, tempo, recalls, pads, Blackout, and controller values change the show. Preset and Auto setup changes need Editing unlocked. Map alignment and an arrangement need LIVE EDIT.
- Blackout stays until you restore output. It never touches the stage, so you can still see the show.
- Recalls, Blackout, and On Air changes are announced to screen readers without taking focus.
- What is running is not saved: a project always opens with each surface on its **Starting scene** (set in Map, under **Starts with**), Off Air, no Blackout, and Auto off. The Auto setup is saved with the project.
- Auto never replaces a recall that waits for its beat: it waits for it to land, then counts again.
- An Auto turn to a show preset shows its scenes and leaves the controller values where they are. A recall of your own still brings them back.
- During a Crossfade both scenes render, so the GPU works more. Frame time capture and Show health count it.
- Stopped Off Air, a scene the stage shows that no output shows renders for the stage too: the GPU works more (about 8 ms a frame for two heavy scenes, measured on an Iris Xe). Frame time capture shows it under the scene and **Stage**. Hidden, the stage costs nothing.
- A beat clock that stands still for 0.5 s ends every running transition at once: a transition never stops halfway on stage. A scene that was leaving stays out.
- Blackout wins over a running transition; the transition goes on underneath.

## Limits

- Only an arrangement's clips set their own start and end. A preset, Auto, a pad and a bound control always use the show's.
- No Crossfade as an end, no wipes, no shader transitions.
- A clip's list opens with the mouse only.
- No pick of one scene on one surface by hand during the show, and no control bound to one: a show preset, Auto, or an arrangement changes the scenes.
- No typed values for a clip (start, length) or for a surface's place on the stage: they are set by dragging.
- Restore output restores every output at once.
- A waiting recall is replaced whole by a newer one on any of its surfaces.
- No time offset between two surfaces showing the same scene.
- No picture on preset pads.
- An arrangement's clips can't overlap on a track, and a clip has one scene: layering happens inside a scene.
- One Auto clock for the whole show: no separate clock per surface, and no cue list.
- Not yet here: Run recovery after a crash, automatic failure containment, macros, and triggers.
- Launch timing assumes 4 beats to a bar.
- The stage shows no output masks and no test patterns.
- On the stage, a scene no output shows starts its history over (Trails, Particles) when it moves to a surface of another size.
- A second physical display, real MIDI and game controllers, and macOS are not in the automatic tests yet.
