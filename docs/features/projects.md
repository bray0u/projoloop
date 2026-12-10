# Projects

What it does: a project is a folder on disk holding `project.json`, with its copied media and its added fonts ([Text](text.md)) beside it. Projoloop starts on the **start screen**, where you create or open a project. Every applied edit is saved when you pause, without pressing Save, and the header shows whether the newest edit is on disk.

## How to use it

1. Start Projoloop. The start screen shows **New project** and **Open…** with their keys, **Settings…** at the top right, your recent projects, and a short photosensitivity notice at the bottom.
   - Each recent project is a card: the picture of its first scene as it looked when last open (or the name's initial), its name, when it was last opened here, and its folder. The whole card opens the project: click it, or Tab to it and press Enter. Pointed at, it gets a lighter fill and a stronger edge. The newest is first; twelve are kept.
   - A project whose folder is gone keeps its card, dashed, with **Folder not found**; that card does not open. A folder deleted while the start screen shows is found when its card is clicked: the open fails, and the card turns to **Folder not found**. **Locate…** asks where it is now and accepts only a folder holding the same project. **Remove** takes the card off the list.
   - If Projoloop stopped unexpectedly with a project open, a banner says which one, with **Reopen** and **Dismiss**.
2. **New project** opens a small form over the window:
   - **Name**: "My project" is filled in and selected, so typing replaces it. When that name is taken in the Location, the form starts on "My project 2", and so on.
   - **Location**: the folder the project goes into. It starts in the folder that holds the project made or opened last on this computer; the first time, or when that folder is gone, a Projoloop folder in Documents. Type or paste a path, or click **Choose…** to pick a folder.
   - The line under the fields says the folder **Create** makes ("Creates D:\Shows\My show"). When the Location does not exist yet, it says so, and Create makes it too.
   - **Create** (or Enter in either field) creates the folder, holding `project.json`, and opens it in the Scene view. The new project has one scene with one layer showing the default Gradient. **Cancel** or Escape closes the form with nothing made; a click outside it does not.
3. **Open…** asks for a project folder: the folder that holds `project.json`, not the file itself. It starts where New project's Location starts. While the Projoloop folder in Documents does not exist yet, it starts in Documents; Open makes no folder. **Locate…** starts there too.
4. The header shows the project name (the folder name) and the save status, at the right, just before the gear. The views (**Prepare**, **Map**, **Run**) stand alone at the left; the beat, On Air and Blackout, the name, and the gear are at the right. The window title is "*name* — Projoloop".
   - **View > Prepare**, **Map** and **Run** (Ctrl+1, Ctrl+2, Ctrl+3) show the same views. They are gray with no project open; **Prepare** is gray On Air, where Prepare is closed.
5. Edit as usual. Each applied edit, Undo, and Redo is saved once edits pause for 0.3 s: the status shows **Saving…** from the edit, then **Saved**. During a long drag, the project is still saved at least every 2 s.
6. **File > Save** (Ctrl+S) saves now, without waiting for the pause. It is only needed after **Save failed**, because saving is already continuous.
7. **File > Close project** goes back to the start screen. Quitting closes the project the same way.
8. **File > New project** (Ctrl+N) and **Open…** (Ctrl+O) also work while a project is open. The open project is saved first and stays open if you cancel.
9. **File > Open recent** lists the recent projects by name, newest first. A line opens that project, saving the open one first, as from its card. The open project's line is gray; so is a project whose folder is gone, which reads "*name* (folder not found)". **Clear list** at the bottom empties the list, the open project included; with no project, the submenu says **No projects yet**.
10. **File > Quit Projoloop** (Windows) closes the open project, as the window's close button does, then quits. On macOS, Quit is in the application menu.
11. Backups are taken on their own: a copy of `project.json` in `Projoloop Backups\<project ID>\`, in the folder that holds the project folder. One is taken when a project opens and differs from its newest backup, then every 5 minutes after an edit.
12. **File > Restore a backup…** (under **Save**) lists the backups, newest first, under day headings (**Today**, **Yesterday**, then "Sat, Dec 6"). Each line shows its time and what changed since the backup before it, as counts ("+1 layer · 2 effects changed"). The oldest line reads **Oldest kept** with the project's size.
    - Click a line. **Since this backup** lists, item by item, what a restore would take back, with + (added), − (removed) and ~ (changed) signs. Their words are in the tooltips.
    - **Restore** puts that backup in place of the open project as one edit. **Edit > Undo Restore a backup** gives the changes back. Media are not touched.

## Settings

| Setting | What it does |
| --- | --- |
| **New project** | Opens the New project form. |
| **Name** | The project's name: its folder's name. |
| **Location** | The folder the project goes into: typed, pasted, or picked with **Choose…**. Made when it does not exist yet. |
| **Create** | Creates the project folder and opens it. Off while the form shows a problem. |
| **Open…** | Opens a project folder. |
| **Save** | Saves now; after a failure, tries again. |
| **Retry save** | Shown next to **Save failed**: tries to save again. |
| **Close project** | Saves, then returns to the start screen. Off without a project. |
| **Open recent** | A recent project by name; opens it. |
| **Clear list** | Empties the recent list. No project folder is touched. |
| **Quit Projoloop** | Closes the open project, then quits (Windows). |
| **Restore a backup…** | Opens the list of backups. Gray with no project open and while On Air. |
| **Restore** | Puts the chosen backup in place of the open project, as one edit Undo takes back. Off when nothing changed since that backup. |
| A recent project's card | Opens that project. |
| **Locate…** | For a card whose folder is gone: points the card at the folder you choose, when it holds the same project. |
| **Remove** | Takes the card off the list. The project folder is not touched. |
| **Settings > Startup > When Projoloop starts** | **Show the start screen** (the default) or **Reopen the last project**. Kept on this computer. |

## Safety

- **Saved** appears only once the newest edit is on disk. Until then it says **Saving…**.
- Closing, quitting, opening another project, and **Restore** save at once: nothing waits for the pause.
- A drag writes the project once after you release it, not on every move. Editing writes about 8 MB an hour (see the README's "Disk use").
- A save never leaves a half-written file: the new text is written next to `project.json` and then replaces it in one step. If anything fails, the last good file stays.
- **Save failed** names the reason, such as "The disk is full." or "The folder can no longer be found.", and stays until the newest edit is on disk. Editing goes on in memory meanwhile.
- Closing or quitting after a failed save asks first: **Retry save**, **Close without saving** (the changes since the last good save are lost), or **Cancel**. Escape cancels.
- A folder that is not a valid project opens nothing. A banner says why, for example "This folder has no project.json…", "project.json is damaged…", or that it was saved by a newer version. The file is never changed.
- New project refuses a folder that already exists, so nothing of yours is overwritten. The form says what stops it, one problem at a time: an empty name, a character a folder name cannot hold (`\ / : * ? " < > |`, refused on every system so a project can travel), a name ending with ".", a name Windows keeps (CON, NUL, COM1…), a Location that is not a full path, or one that cannot be made (a missing drive, a file on the way). Create checks again when pressed.
- The Undo history belongs to the open project and ends when it closes. Opening a project never starts projection.
- Before **Restore**, the open project is saved and backed up; that backup's line reads **Before restore**. If that backup fails, nothing is restored and the dialog says why.
- A backup is a copy only: the project's media are never copied, moved or deleted.
- Kept backups: the 20 newest, one per hour for the last 24 hours, one per day for the last 30 days. An older one is deleted only after the newer one is on disk.
- A failed backup never stops editing or saving. The header shows **Backup failed** with the reason. When the folder beside the project cannot be written, backups go to `Projoloop Data\Backups\` and the header says **Backups go to** that folder.
- A backup that no longer reads as a project is listed gray as **Damaged: cannot be read** and cannot be chosen.
- **Reopen the last project** never starts projection and never goes On Air. It is skipped after an unexpected stop (the banner shows instead) and when the last project's folder is gone.
- The recent list, the startup choice, and the note of which project is open are kept on this computer, beside the application, never in a project. **Remove**, **Locate…** and **Clear list** never change a project folder.

## Limits

- A card's picture is the first scene only, and only once the project has been open in Run or Prepare long enough for a picture to be taken.
- No **Save As…** or **Save a copy…**, so **Save failed** offers only **Retry save**.
- No recovery after a crash beyond the backups: after an unexpected stop, the banner offers to reopen the project, and edits not yet saved are lost (at most the last 2 s). Run's state (the scene on each surface, manual values) is not kept.
- Backups have no custom folder, no storage limit, and no names. **Save** does not take one.
- Restore is refused while On Air.
- No check for changes made to `project.json` by another program while it is open.
- **Open recent** shows names only: two folders with the same name show the same line.
- After **Clear list** with a project open, **Reopen the last project** finds nothing at the next start, and the unexpected-stop banner's **Reopen** does nothing, until a project is opened again.
- Not yet run on macOS. The New project form's example path ("D:\Shows") is a Windows one.
