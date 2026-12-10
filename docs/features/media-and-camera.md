# Media and camera

What it does: layers can show an image, an animated GIF, a video, a playlist of files or of a folder, a live camera, or a screen or window of this computer. A playlist can change entry on the bars or beats of the beat clock, with a crossfade or a fade through black. Files are linked where they are by default, or copied into the project. Playback and capture are live controls; they are not project edits.

## How to use it

1. In Prepare, click **+ Layer**. **Add layer** opens over the dimmed window, with a search field and one card per kind of layer.
2. Under **Media**, choose **File…**, **Playlist…** or **Image sequence…**, then pick the files or the folder. Each kind of pick window (image, video, files, folder, image sequence, LUT) opens where its last pick was made, per project, on this computer. One picture or GIF makes an Image layer, one video a Video layer; several files, or a folder through **Playlist…**, make a playlist. A folder of numbered images through **Image sequence…** makes an Image sequence: its images play as the frames of one clip.
3. **Review media** lists what will be added, with each file's kind and size. Files Projoloop can't play are named with the reason and left out. For a playlist's folder, **Include subfolders** adds the files below it. For an image sequence, the review says it in words: how many frames, the first and the last, their size; the numbers missing from the names; the frames of another size; the files that are not images and the subfolders, left out.
4. At the bottom right, choose how the files go: **Link in place** (they stay where they are) or **Copy into the project** (copies go into the project's Media folder). Each takes two clicks: the first reads **Confirm?**, the second adds. A press on the other one arms that one instead; a click elsewhere or a key calms it. The line above the buttons says what the armed one means, or what Link means before any press.
5. The new layer goes on top and starts playing. **Close**, Escape, or a click on the dimmed window close the review and add nothing.
6. For a camera, choose **Camera input** under **Capture**. On the Inspector's **Source** tab, pick the **Camera**: it starts at once. Nothing captures before a camera is picked. While the camera starts, a ring turns at the right of its status line; once it runs, the stop sign (a square, lit) ends it, and the start sign (a triangle) starts it again.
7. A paired camera runs whenever a scene that uses it is drawn: Prepare's preview, Map, On Air. It stops when no drawn scene uses it, and starts again when one does; a project that opens on its scene starts it. The stop sign holds it off until the start sign, or until its scene is drawn again. Changing Inspector tab or layer never stops it.
8. On Air, every paired camera runs for the whole show, its scene drawn or not, so a scene never waits for its camera to open. They start when **Go On Air** opens the preflight; closed without arming, the ones no drawn scene uses stop again. Leaving On Air, they follow step 7 again.
9. For a screen or a window, choose **Screen capture** under **Capture**. The layer starts with **No surface chosen** and captures nothing. On its **Source** tab, **Choose…** opens **Choose a surface**: one card per screen and per window, with its picture and name, under **Screens** and **Windows**, and **Refresh** at the right of the search. A card chooses at once and the capture starts. A Projoloop window reads **Projoloop window: it would feed back** and takes two clicks (the first shows **Confirm?**). **Close** or Escape leaves things as they were. The choice lasts until the project closes: it is not saved.
10. A chosen surface runs like a paired camera (step 7). On Air, it runs for the whole show like a camera (step 8).

## Settings

All media layers show a **State** line, such as **Ready · Playing · Video** or **Failed · Missing reference**. A playlist shows it only while it loads or something is wrong: its entries already say what plays.

Image or GIF, and video:

| Setting | What it does |
| --- | --- |
| **File** | The file's name and **Linked in place** or **Copied into the project**. |
| **Replace file…** | Picks another file and puts it in at once, the way the replaced one was added (linked or copied): no review. A file that can't be used is named on a line under the button, with why. |
| **Play** or **Pause**, **Restart** | Video, animated GIF and image sequence only. One grouped button with icons: **Pause** shows while it plays, lit amber, **Play** otherwise; a playlist has **Previous** and **Next** around it. Live controls, not saved and not undone. The scene’s **Pause** holds them too ([Prepare](scene-view.md)). |
| **At the end** | Video, animated GIF and image sequence: **Repeat**, **Hold last frame**, or **Clear**. |
| **Bind** (the controller sign after the playback buttons) | Video, image sequence and playlist. Opens **Bind: (layer) › Playback** under the buttons: one line per action, with the icons and order of the playback buttons (the name in the tooltip): **Play / Pause** and **Restart**; a playlist adds **Previous** and **Next**. Each line has **Bind**, then its controls. **Bind** listens on its own line (**Press a control. Escape cancels.**, with **Cancel**). While MIDI is not allowed, **Allow MIDI access** shows once, at the top of the panel. A press works in every view and On Air. The sign is outlined once one of them has a control. |
| **Restart when shown** | Video, playlist and image sequence. When the layer turns visible (its eye, or a bound control), the video, or the playlist from its first entry, starts over. Off by default. |
| **Folder**, **Replace folder…** | Image sequence: the folder's name, how many frames, and **Linked in place** or **Copied into the project**. Replace folder… picks another folder and puts its images in at once, the way the replaced one was added. A frame that can't be read is named under the line; the frame before stays on screen. |
| **Frame rate (fps)** | Image sequence. 1 to 60 frames a second, 30 by default. When a frame takes too long to read, the next ones are passed over: the sequence never slows down. |
| **Speed (%)** | Video. 10 to 400 %, 100 % by default: the file at its own speed. It can react, be bound, and go on the Timeline. A change never starts the video over. |
| **Start from (s)**, **End at (s)** | Video. Where it plays from and to, in seconds; shown once the file's length is known. By default, the whole file. **At the end** acts at **End at**: Repeat goes back to **Start from**, Hold stays on End at's picture, Clear clears. **Restart** and Play after the end start at **Start from**. Both can react, be bound, and go on the Timeline; a controller or a reaction sweeps the whole file. End at before Start from plays one frame. **Replace file…** and **Change source** play the whole new file (Speed stays). A linked layer with a Time offset follows its original's Speed and points. |

Playlist (the whole-playlist settings sit in the **Playlist** box, the entries in the **Entries** box; each box folds to its title line by its arrow, and stays folded for every playlist until the app closes):

| Setting | What it does |
| --- | --- |
| **Order** | **Sequential**, **Shuffled**, or **Manual** (only **Next** and **Previous** move on). |
| **Change every** | **Bars** or **Beats** of the beat clock, with how many (1 to 64), or **Per entry** (each image for its seconds, each video to its end). New playlists: 1 bar. Hidden in Manual order. |
| **Transition** | **Instant**, **Crossfade**, or **Fade through black**. |
| **Change after** | How many bars or beats, 1 to 64: a slider with its box. Shown with **Bars** or **Beats**. |
| **Transition length (beats)** | A slider that moves by quarter beats. 0.25 to 16, starting at the change. Never longer than one entry. |
| **Repeat playlist** | Starts again after the last entry. |
| **After the last entry** | Without repeat: **Hold last frame** or **Clear**. |
| **Speed (%)** | Every video entry plays at it, 10 to 400 %, unless it has a Speed of its own (which replaces it). It can react, be bound, and go on the Timeline. |
| **Entries** | In play order, one line each: **Now playing** (the entry on screen, with the playback buttons on its line), **Next up** (entries queued by hand, shown when there are some), then **Then, from the playlist** (what the playlist brings, starting after the playing entry and wrapping round when it repeats; the numbers stay the playlist's). Shuffled, the entries this round already played follow, dimmed, under a dashed line. While the playlist does not play, the entries are in playlist order. Drag an entry by its grip to move it in the playlist, or focus the grip and press Alt+Up, Alt+Down, Alt+Home, or Alt+End. The bin removes it (two clicks); a playlist keeps at least one entry. The entry on screen has the bin too: removing it plays the next entry at once. Moving or removing other entries while the playlist plays keeps the entry on screen playing. Pointing at an entry shows its full name, and its picture when it is an image, on a card drawn over the window: under the line, or above it with no room under; nothing in the Inspector moves. **Delete** (or Backspace) on an entry's grip or buttons arms its **Delete**, and a second press removes the entry, the focus going to the next entry's grip, else the one before; where Delete is unavailable, the key does nothing. Folded, the **Entries** line keeps the count and the playback buttons. **Add files…**, at the right under the entries, adds more at once, with no review, the playlist's way: **Copy** or **Link**, beside it, shows that way (the one chosen when the playlist was made) and a press changes it for the next adds (one Undo step; files already in the playlist stay as they are). A file that is not media or could not be read is skipped: one line under the button names each and why, until the next add. A failed add says why there and adds nothing. |
| **Add next** | On a playlist line: puts the entry at the top of **Next up**; the playlist's order does not change. An entry can be queued more than once. Drag a line onto **Next up** to queue it at that place (while Next up is empty, a **Drop here to play next** zone shows during the drag); drag inside **Next up** to reorder it. **Remove from Next up** takes it out. Next up is live: not saved with the project, and a queued entry leaves it once played. |
| **Seconds** | Images, with **Per entry** only: how long the image shows, 0.1 to 3600. |
| **Skip** | On every entry line, between **Add next** and **Delete** (an arrow going over a dot); pressed in while on. A skipped entry stays in the list, dimmed and struck through, in its place, and never plays: Next and Previous pass over it, and **Add next** is unavailable on it. The last entry that is not skipped can't be skipped or removed. Skip on the entry that plays goes on with the next one at once. |
| An entry's values | A click on a video entry's line opens **Start from (s)**, **End at (s)** and **Speed (%)** under it, one entry at a time; another click closes them. A gray dot after a name marks a value of the entry's own; a click on it puts the default back (Speed: the playlist's). An entry without a Speed of its own shows the playlist's. The points show once the file's length is read. A change applies to the entry that plays without starting it over. These values can't be bound, react, or go on the Timeline. |
| **Previous**, **Next** | Live controls: they act at once, with the transition, and the beat timing goes on from there. **Next** plays the top of **Next up** first; once Next up is played out, the playlist goes on after the entry that played before it. **Previous** goes one place back in the playlist; from a queued entry, to the entry that played before the queue. |

On bars or beats, changes land on the beat clock's grid (4 beats a bar), counted from the start of the bar or beat the entry started in. A tempo change or a Tap moves the next change with it. A video shorter than its length loops until the change; a longer one is cut. The next entry loads ahead, so the change shows at once.

Camera:

| Setting | What it does |
| --- | --- |
| **Camera** | The camera on this computer. The pairing is saved for this computer only, not in the project. |
| **Start camera**, **Stop camera** | The triangle and the square at the right of the status line; the name is in the tooltip. A paired camera starts by itself while its scene is drawn; Stop holds it off until Start or the next time its scene is drawn. Start needs a camera chosen. While the camera starts, a ring turns (it stays still when Windows' Animation effects are off). Live controls. |
| **Camera settings in Windows** | The sliders sign after Start / Stop. Opens Windows' **Settings > Bluetooth & devices > Cameras**: pick the camera there to change its brightness, contrast and the rest. A change shows at once, On Air too. Windows 11 only. |
| **Mirror** | Flips the picture left to right. Saved in the project. |

Screen capture:

| Setting | What it does |
| --- | --- |
| **Surface** | The line above the status: the chosen screen's or window's name. **Choose…** at the right of the status line picks another; the new one replaces the old at once. Kept until the project closes, never saved. |
| **Start capture**, **Stop capture** | The camera's triangle and square. Start needs a surface chosen. Stop holds it off until Start, a new choice, or the next time its scene is drawn. Live controls. |
| **Show cursor** | Asks for the mouse pointer in the picture. Off by default. Saved in the project. A change restarts the capture. Off cannot hide the cursor today: see Limits. |
| **Frame rate** | Frames a second asked of the capture, from 5 to 60 (30 by default). Saved in the project. A change applies to the running capture. |

## Linked layers

A linked layer shows the picture of another layer of its scene, its original, on the same frame. It adds no player and no decoder: two layers, one picture. Use it to show one video twice with different effects, blend, or opacity, without the two drifting apart.

1. Select an image, video, playlist, or camera layer. In the grouped button of its inspector's head, choose **Duplicate linked** (two sheets and a link). The new layer sits right above, with a copy of the effects.
2. In the Layers panel, the linked layer's line has a link icon, and its original's name in place of a media type. The tooltip says **Linked to (name)**.
3. Select that row. The Inspector's **Source** tab says whose picture the layer shows.
   - **Go to (name)** selects the original's source, where the file, Play, Pause, and Restart are.
   - **Unlink** gives the layer its own copy of the source and its own player. The two can then drift apart.
4. On the original's source, a line names the layers that show its picture; each name selects that layer's source.
5. When the original is a video, the linked layer's source has a **Time offset**: type a number and choose **Seconds**, **Beats**, or **Frames**. Positive plays later in the file than the original, negative earlier. At 0 the two show the same frame.

What a linked layer shares, and what it keeps:

- Shared: the picture, before the original's effects. Replacing the file on the original changes both.
- Its own: effects, masks, opacity, blend, fit, and visibility. Hiding the original does not hide the linked layer.

How Time offset behaves:

- The linked layer gets a second player on the same file, held at the original's position plus the offset. The inspector says so: **Uses a second player for this file.** It costs what a second video costs.
- It stays within about one frame of its place while both play (measured: 99 % of the readings within one frame, a frame and a half at worst). After a new offset, **Restart**, **Play**, or a loop of either player, it is back within two frames in under half a second, and within one frame a few seconds later.
- **Pause** on the original pauses it at its place; **Play** starts both.
- **Beats** follows the tempo: when the tempo changes, the distance in seconds changes with it. **Frames** uses the file's own rate, read from the frames it shows.
- With **At the end** on **Repeat**, the offset wraps around the file's length. With **Hold last frame** or **Clear**, the shifted layer does the same at its own end; with a negative offset it shows the first frame until its time comes.

What the other actions do:

- **Duplicate** on a linked layer makes a separate layer, with its own copy of the source.
- **Duplicate linked** on a linked layer links the copy to the same original.
- **Delete** on an original hands its source to the lowest linked layer in the stack, which becomes the original; the others link to it. One Undo step brings everything back.
- **Duplicate** on a scene keeps the links, inside the copied scene.

## A missing file

- **One file:** a source whose file is missing has **Locate…** at the end of its status line. Point to the file: the same name and size link it again at once, and every layer and playlist entry that uses it shows it again. Another file says what differs (its name, its size), with **Cancel** and **Use this file**. A file of another kind (an image for a video) is refused. **Replace file…** stays, for another file altogether.
- **An image sequence:** while its folder is missing, **Locate…** asks for the folder. The same folder name and size (all its frames) link it again at once; another folder says what differs, with **Use this file**. The folder search below looks for files only: locate a sequence from its own **Source** tab.
- **A playlist entry:** the missing sign (a broken link, in the warning color) before its name, and **Locate** in its actions.
- **When a project opens with missing files:** one line under the header names them, each file once, with **Dismiss** and **Locate…**. Locate… asks for a folder and looks there and in its subfolders: **Locate missing media** lists each missing file, what uses it, and what was found (a copy's " (1)" counts as the same name). The same name and size is checked; another file waits for your check; nothing found is grayed. **Relink N files** links them all as one Undo step; **Choose another folder…** looks elsewhere.
- **One file, one item:** linking a file the project already links (the same place and size) reuses it, for a new layer, playlist entries, **Change source**, or **Replace file…**. Locating it links every use at once. **Copy into the project** always makes a new copy.
- A linked file is linked at its new place (kept for this computer, and relative in the project). A copied file is copied back into the project's Media folder.

## Safety

- Projoloop asks for a camera only once one is picked in the **Camera** list; after that, a drawn scene that uses it turns it on (its light comes on). Scene pictures (the tabs' and Run's thumbnails) never turn a camera on. Microphones are never asked for here.
- A camera that fails (refused, unplugged) shows why. It is tried again the next time its scene is drawn, never in a loop. On Air too: a camera stopped by hand starts again when its scene is drawn.
- A camera kept on for a scene not shown is a **Warning** in the preflight and Show health while it starts or fails: **Arm with warnings** still goes On Air. A camera of a shown scene stays **Critical**.
- A camera kept on but not drawn costs no GPU work: its frames are dropped before the render. Measured with Chromium's test camera (640 × 480): no change in frame time. A real 1080p camera is not measured.
- Two camera layers paired with the same webcam each open their own capture.
- A screen capture takes no sound, ever. Nothing is captured before a surface is chosen in **Choose a surface**, and a reopened project captures nothing until one is chosen again. A window that closes shows **Disconnected**; nothing takes its place.
- A missing file shows **Failed · Missing reference**. Projoloop never searches other folders by itself: only the folder you choose with **Locate…**.
- A file that can't be decoded shows **Failed** with the reason (**Codec**, **Format**, **Invalid media**). If the app is refused the pictures of a video that plays, it shows **Failed · Picture refused by the runtime**, never Playing. The layer shows nothing; there is no substitute picture.
- A playlist passes over an entry whose file is missing: the entry keeps its place, with the missing sign. When every file is missing, the playlist shows **Missing reference**. It stops at an entry that can't play for another reason, and shows why; **Next** moves on. A transition into an entry that failed is instant.
- A camera that is unplugged shows **Disconnected**. A pairing whose camera is absent stays as **Paired camera (not connected now)**.
- The project never stores a file's full path on this computer. Linked paths are kept in Projoloop Data beside the app.

## Limits

- **Settings > Render > Video decoding** picks what decodes every video: **CPU** (default) or **GPU**. It is kept on this computer and applies at the next start. With **GPU**, a video can slow or freeze while the GPU is busy. With **CPU**, each 1080p 60 fps video takes about half a processor core (measured with two videos; 4K is not measured), and an H.265 (HEVC) video shows **Failed · Codec**: choose **GPU** for those.
- A screen capture always draws the mouse pointer, also while another window covers the captured one: the runtime (Chrome 156) ignores **Show cursor** off. A note under the setting says so.
- No reverse play: the video element refuses a negative speed, and stepping back is too slow on 1080p files. The **Reverse** effect replays the last seconds backward.
- **Restart when shown** does not react to a Timeline lane on **Visible**: only the eye and bound controls.
- Playlist transitions are Crossfade and Fade through black only; no wipes, slides, or shader transitions. Run's scene picks have no transitions yet.
- **Change every** and **Transition** can't be bound to controllers or driven by reactions.
- A folder playlist is a snapshot: files added to the folder later do not appear.
- No stream URLs.
- Screen capture: Windows has no system picker for it in Electron, so **Choose a surface** is the app's own. A screen that holds the editor is not marked as feeding back; only Projoloop's own windows are. A minimized window gives no picture, and protected content shows black. **Show cursor** depends on the runtime honoring the cursor request. No global **Active visual captures** area yet. On Air, Prepare is closed: **Choose…**, the camera pick and the settings cannot change. A lost camera or window is picked again from **Pick…** in Run's **Health** tab, On Air too: a camera plugged back can be picked as it was. Its settings stay as they were. Not yet run on macOS, which needs the Screen Recording permission.
- Image sequences: a frame rate only, no length in beats, no Speed, Reverse, Start from or End at. The frames are fixed when added: images added to the folder later do not join, and there is no Refresh folder. Subfolders are left out. A sequence can't be a playlist entry or the original of a Time offset. The size of an AVIF frame is not read for the review. Measured: a 1920 × 1080 PNG decodes in about 31 ms and a JPEG in about 8 ms; read three at a time, that is about 86 and 255 frames a second (on Windows, the disk read not counted).
- Video sound is not played or captured.
- A file on another drive than the project (no relative path saved) is never matched to another use.
- Linked layers: a link stays inside one scene. Gradient and Solid color layers can't be linked to. Any image can be, a still one too.
- Time offset: video originals only (not animated images, playlists, or cameras). It is typed, not dragged, and can't react to audio, be bound to a control, or go on the timeline. A file with no known length (some recorded WebM) can't be held: its second player runs on its own. Measured on one H.264 file at 30 frames a second on Windows; other codecs, 4K, and a loaded machine are not measured.
- When an original is deleted, the linked layer that takes its place loses its own Time offset; the others keep theirs, now counted from it.
- Unlinking a layer linked to a camera leaves it with no camera chosen: pick one again.
- **Camera settings in Windows** opens the list of cameras, not the paired one's page: the app does not know Windows' own name for the camera. No button on Windows 10 or macOS, and no camera maker's dialog.
- Not yet run on macOS.
