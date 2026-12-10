# Remote: Run from a phone

What it does: the desktop app serves one small page on the local network. A phone or a tablet on the same Wi-Fi opens it in its browser and fires what [Run](run.md) already has: Blackout, Auto, a show preset, an arrangement. The page edits nothing in the project. The computer stays the master: with the phone gone or the Wi-Fi down, the show goes on unchanged.

## How to use it

1. Open **Settings > Remote** and click **On**. If Windows asks about the firewall, allow private networks.
2. Click **Show code**. Scan the code with the phone's camera, or type the address shown beside it. **Phones** counts the devices connected.
3. The page shows the open project's name, a sign (**OFF AIR** or **ON AIR**), **Blackout**, then the pads: **Auto**, **Show presets**, **Arrangements**. A pad lights while it is on and says when it waits for the next beat or bar, as in Run.
4. Press a pad once. It does what the same pad does in Run, at the timing set on the computer.
5. **Blackout** takes two presses: the first asks (**Black out?**, a dashed red line), the second blacks out. A press anywhere else puts it back.
6. The release takes two presses too (**Release?**). It follows the computer's **Review output**: while an output has a warning or a critical problem, the button reads **At the computer** and the release stays there. With no output showing, that is the case.
7. A shader that reads a mouse adds a pad under **Arrangements**: a finger on it moves the shader's mouse (see [Shaders](shaders.md)). With several shaders, pick one by its button.
8. With the link lost, the page reads **Not connected** over dimmed pads and comes back by itself.
9. **Disconnect all** gives a new code: every phone must scan again. **Off** stops everything.

## Settings

| Setting | What it does |
| --- | --- |
| **Run from a phone** | **Off** or **On**. Kept on this computer, for every project. Off by default. |
| **Show code** / **Hide code** | Shows the code to scan and the address. Hidden until asked: the address carries the access key. |
| **Disconnect all** | A new access key at once. The old code opens nothing. |
| **Pad rate** | 10 to 60 places a second sent by a phone's mouse pad. 30 by default. Kept on this computer. Shown while Remote is on. A change reaches the phones at once. |
| **Listen for OSC** | **Off** or **On**: OSC messages from a phone app, a tablet, or a lighting desk drive the bindings set in **Settings > Controllers** (see [Controllers](controllers.md)). Apart from **Run from a phone**. Kept on this computer. Off by default. Waits for Off Air. |
| **Port** | The UDP port OSC listens on, 1024 to 65535, 8000 by default. Kept on this computer. Waits for Off Air. |
| **Send to** | While OSC listens: this computer's address and the port, to type into the sending app. |

## Safety

- Off, nothing listens on the network.
- Every request must carry the access key (128 bits, new each time Remote goes on, at each start, and at **Disconnect all**) and name this computer's own address.
- The key leaves the phone's address bar once the page is open. A reloaded page still opens.
- A phone can't go On Air, can't edit the project, and can't release a Blackout that the computer's review holds.
- Each phone is limited to five presses a second. Pad places are limited to the **Pad rate** plus a fifth, so a late place still gets through.
- A fast sweep at a high **Pad rate** can make a shader flash as often. The start screen's notice covers it; there is no warning of its own.
- Use your own network, not the venue's: on a shared Wi-Fi, others can read the code off the screen and the traffic is not encrypted.

## Limits

- The local network only: no access from the internet.
- No timing choice, no scene picks per surface, no Map, no Prepare on the phone.
- With no project open, the page says **No project open**.
- The firewall help names Windows only.
- Not tried on macOS. One real phone was tried; a tablet was not.
- A **Review output** dialog open at the computer stays open when a phone releases under it.
