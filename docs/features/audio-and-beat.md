# Audio, beat clock, and reactions

What it does: the project listens to audio inputs (a microphone, a line-in, or Windows system audio), keeps one beat clock (a BPM you set or tap, the tempo found in the music, an Ableton Link session, or MIDI clock), and lets any numeric setting react to the audio or to the beat. The beat clock and its audio inputs are set on one page: **Settings > Beat clock**. Nothing is ever played: audio is only analyzed.

## How to use it

1. The project header shows the beat zone: the beat readout (the BPM, four beat dots with a ring around beat 1, the bar and beat such as 17.2), one slot after it, and **Tap**. The slot says one thing: **Set up beat clock** while no input is paired on this computer; **Start audio** while an input is paired and none listens (it starts every paired input); else the clock's state: **Manual**, or the audio state (**Listening…**, **✓ Audio locked**, **Holding tempo** in orange) with five confidence bars and a percent. A click on the state opens **Beat clock**. Nothing in the zone moves when a value changes. The bar counts up to 99999, then starts again from 1. Under 1280 px of window width the bar and beat number is hidden.
2. Click the beat readout: **Settings** opens on **Beat clock**. **File > Settings…** (Ctrl+,) and the gear in the header open it on **Controllers**, its first section (see [Controllers and bindings](controllers.md)). The X, Escape, or a press outside closes it.
3. **Beat clock** shows the audio inputs first (under **Audio input**), then the tempo (under **Tempo**). Each input has a card. A new project has one, **Main audio**. Under **Source**, pick a microphone or line-in, or **Windows system audio**. The choice is kept on this computer, not in the project.
   - First setup (no input paired yet, opened by **Set up beat clock**): on Windows, **Windows system audio** is already chosen. Nothing is kept until **Start listening**: that press keeps the source, starts listening, and sets the tempo to **Follow the music** on that input. A later change of source never touches the tempo choice.
4. Click **Start listening** on the card. Capture starts only then; opening a project or Settings never starts it. The card's state reads **Capturing** with the source's name, and the meters (**Level**, **Low**, **Mid**, **High**) move while audio comes in. **Stop listening** stops that input alone.
5. Beat clock by hand: in **Beat clock**, keep **I set it myself**. Type the **BPM**, step it with **−** and **+** (1 BPM; 10 with Shift; 0.1 with Alt), or tap: click **Tap the beat** or the header's **Tap** (or press T when no text field has the keyboard) on the beat, at least twice. Each tap lights **Tap** amber for a tenth of a second, in the header and in Settings. The tapped tempo shows at once and is saved two seconds after the last tap, as one Undo step (**Tap tempo**).
6. Beat clock from the music: choose **Follow the music** and the input under **Listen to**. **Now** shows **Listening…** until a tempo has held steady for two seconds, then **Locked**; the header shows **✓ Audio locked**. A tap then marks beat 1. Five small bars and a percent show how sure detection is; the bars turn gray when it is too unsure to follow.
7. Beat clock from MIDI clock (a drum machine, a DJ app, a sequencer): choose **MIDI clock**. The first time, **Allow MIDI** asks to use MIDI. Under **Device**, pick the device that sends the clock; it is kept on this computer. **Now** shows **Receiving · 120.0 BPM** while ticks come in, and **No MIDI clock · keeps 120.0 BPM** in orange when none came for 2 seconds (the clock keeps that tempo). Start on the device puts the clock on beat 1 of a bar; Continue goes on; Stop leaves the clock running at the last tempo. A tap marks beat 1. The header says **MIDI clock** or **No MIDI clock**; no audio input is needed. On Air, the check warns when no clock comes in or the device is not connected.
8. Beat clock from Ableton Link (Ableton Live, Traktor, a DJ app, a phone app on the same network): choose **Ableton Link**. **Session** shows the other apps and their tempo, such as **3 other apps · 124.0 BPM**; **Place in the bar** shows the beat Link gives, such as **From Link · beat 3 of 4**. Projoloop only follows: it never changes the session's tempo or start. With no other app, **Session** reads **No Link session · keeps 120.0 BPM** in orange and the clock keeps its last tempo; a tap then marks beat 1. The header says **Link · 3 apps**, or **No Link session** in orange; **Tap** is hidden while Link gives the place in the bar. No audio input is needed. The first time, Windows may ask to let Projoloop use the network: allow **Private networks**. Projoloop joins the network only while **Ableton Link** is chosen. On Air, the check warns when no other app is in the session.
9. If the projector shows beat-timed changes late, move **Shift beat-timed changes** to the left (try 20 to 60 ms earlier) until changes land on the beat. The line under it says **No shift**, **40 ms earlier**, or **25 ms later**. The beat readout's tooltip shows **Compensation -40 ms** while it isn't 0.
10. To make a setting react, select its layer, visual source, or effect, and click **React** beside the setting. Choose the **Signal** and shape the reaction. Add several to one setting if needed: they add up.
   - Or drag a reading of the **Audio** block (above the preview) by its grip onto a number setting of the Inspector: the setting under the pointer gets an amber line, and the drop makes the reaction **React** would make, with that reading's signal and input (**Beat**: the beat clock). The **Bar** line makes a Bar ramp at Depth 100%, 1 bar, as on a new effect. Its panel opens under the row; one Undo takes it back. Like every drag, a release away from a setting drops on the last one marked; before any was marked, nothing is made.
   - A setting the Timeline drives reacts around the lane's value: the reaction adds to it.

## Settings

Settings > Beat clock, Audio input, per input:

| Setting | What it does |
| --- | --- |
| **Start listening**, **Stop listening** | Starts or stops capture of this input alone. Off, with its reason, while the input is not paired. |
| **Rename** (the pencil on the card) | Changes the input's name in the project. Enter saves; Escape keeps the old name. |
| **Delete** (the bin on the card) | Deletes the input. When reactions listen to it, the app asks first, says how many go with it, and Undo brings them back. Off while the beat clock listens to the input: choose another input for the beat clock first. |
| **Source** | What feeds it on this computer: **Not paired**, **Windows system audio**, or an input device. A paired device that is unplugged stays listed as **Paired device (not connected now)**. |
| **Boost** | Raises or lowers the analyzed signal, -24 to 24 dB. A double click on the slider puts it back to 0. It never changes the device or system volume. |
| **+ Input** | Adds a named input to the project. |

Settings > Beat clock:

| Setting | What it does |
| --- | --- |
| **I set it myself** | The tempo is the **BPM** you type, step, or tap (20 to 300). |
| **Follow the music** and **Listen to** | The tempo and beats come from the chosen input. Needs at least one audio input. |
| **Ableton Link** | The tempo and the place in the bar come from the Link session on the local network. Listens only. |
| **MIDI clock** and **Device** | The tempo comes from the device's MIDI clock; Start marks beat 1. |
| **Shift beat-timed changes** | Moves beat-timed changes earlier (left) or later (right), 250 ms at most each way, in whole milliseconds, to make up for display delay. It moves Timeline values, the **Beat** reaction, playlist beat timing, launches, and what the beat readout, Run monitor, and Timeline playhead show. It never moves level, band, or onset reactions, and never what Tap or detection hear. Off Air only; saved in the project. |

A reaction:

| Setting | What it does |
| --- | --- |
| **Signal** | **Level**, **Low (20-150 Hz)**, **Mid (150-2000 Hz)**, **High (2000-16000 Hz)**: how loud the input is, overall or in a band. **Onset**: a pulse each time a sound starts. **Beat (beat clock)**: a pulse on each beat, with no input needed. **Bar ramp**: rises evenly from 0 to 100% over its Length, from bar 1 of the beat clock, then starts again; no input needed. |
| **Input** | Which input it listens to (not for Beat or Bar ramp). |
| **Length (bars)** | Bar ramp only: **1**, **2**, **4**, or **8** bars for one rise. Default 1. |
| **Depth (%)** | How far it can move the setting, as a part of the setting's whole range. |
| **Direction** | **Up** adds, **Down** subtracts, **Both ways** swings around the setting's value (below it when quiet, above it when loud). |
| **Attack (ms)**, **Hold (ms)**, **Release (ms)** | How fast it rises, how long it keeps a peak, and how fast it falls back. 0 is instant. Hidden for Bar ramp: it is already smooth. |
| **Delay (ms)** | A slider, like Depth. Waits before reacting, up to 2000 ms, to line up with the picture. |
| **Remove reaction** | Takes it off. |

Settings that can react: layer **Opacity**; Gradient **Angle**, **Center X**, **Center Y**, **Radius**; Solid color **Alpha**; Color adjustment **Brightness**, **Contrast**, **Saturation**, **Gamma**, **Amount**. A moved value stays inside its range; the Gradient angle, every effect's **Phase**, and Hue shift's **Hue** wrap around, so a Bar ramp at Depth 100% turns them once per Length.

A new Ripple, VHS, or Hue shift starts with a Bar ramp on its Phase (Hue shift: its Hue) at Depth 100%, Up, 1 bar: it runs once a bar as soon as it is added. It is a normal reaction: change or remove it. Strobe gets none: add one with **React** to make it flash. Duplicate and a copy by drag take no reaction, so no ramp. Shift beat-timed changes and Delay move a Bar ramp like the Beat reaction.

## Safety

- Opening a project or **Settings** never starts capture or asks for permission.
- On Air, Settings says so at the top of the project sections: only the BPM, Tap, and **Stop listening** work there. **Start listening**, **Source**, and every other change are off, with the reason; leave On Air to make them. The header's **Start audio** still works On Air.
- Reactions never change the saved settings: the inspector keeps showing the saved value, and Undo never sees a reaction's movement.
- When audio stops or an input goes silent, its reactions fall back through their **Release**, with no jump.
- Beat detection only takes a tempo that has held steady and confident for two seconds. When it loses the beat, or is too unsure (gray bars), the clock keeps the last tempo and phase (**Audio · Holding last tempo**). The clock never runs backward: it jumps forward once to lock, then corrects by small tempo changes.
- The shift of beat-timed changes never runs the beat backward: raising it, or a tempo change while it is set, holds the beat until real time catches up (at most a fraction of a beat). On Air preflight reminds you of a value that isn't 0, since it belongs to the projector setup.
- A refused or missing source shows **Failed** with the reason (**Permission denied**, **Source not available**, **No audio from this source**), or **Disconnected** when it goes away.

## Limits

- Windows system audio only on Windows; one specific application's audio comes later.
- The meter is 4/4. Link's bar is 4 beats.
- Ableton Link: listens only (it never sets the session's tempo, start, or stop). Not yet checked with a real Link app (Ableton Live or another). Needs the Link add-on, built with `npm run build:native`; a copy built without it says **Unavailable on this runtime**. The network card is the system's choice: no way to pick one.
- MIDI clock gives no place in the bar: only Start says "beat 1". Without a Start, tap on beat 1. Song Position is not read. Not yet checked with a real device or app that sends clock.
- Response and envelope curves are linear; no **Calibrate analysis** yet.
- Beat detection looks for 70 to 180 BPM. Very slow or very fast music may be found at double or half its tempo.
- Analysis uses 1024-sample windows: low notes leak a little from **Low** into **Mid**.
- Detected beats arrive slightly late (analysis time); the shift of beat-timed changes does not correct that yet.
- Not yet run on macOS.
