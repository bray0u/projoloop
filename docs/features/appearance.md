# Appearance

What it does: Projoloop has a theme choice for the edges of its controls. **Standard** is the Soft relief look, where idle buttons have no line; every raised button sits in a dark recess, alone or in a group. **High contrast** is the same look with a light line around every button. The choice is kept on this computer, for every project. Tooltips are Projoloop's own: they show at once, or after a delay you set.

## How to use it

1. At the first start, a popup named **Choose a theme** opens on the start screen. The theme matching your system's contrast setting is preselected.
2. Pick **Standard** or **High contrast**. The whole window shows the pick at once, and each choice has a sample button.
3. Press **Continue** (or Escape) to save it. The popup does not come back.
4. To change it later, open **Settings > Appearance** (**File > Settings…**, Ctrl+,, or **Settings…** on the start screen) and pick one of the three theme cards. The change applies at once, with no restart.
5. Point at a control, or reach it with Tab, to see its tooltip. It shows under the control, or above it near the bottom of the window. Once one has shown, the next ones show at once while you move along. A press or Escape hides it.
6. To wait before the first tooltip, set **Tooltip delay (ms)** in **Settings > Appearance**, from 0 (at once, the default) to 1000.

## Settings

| Setting | What it does |
| --- | --- |
| **Standard** | Idle buttons have no line; their edge is relief only. |
| **High contrast** | Adds a light line around every idle button, so each edge is clearly visible. Nothing else changes. |
| **Tooltip delay (ms)** | The wait before a tooltip shows, from 0 to 1000 ms. 0 by default. Kept on this computer. |
| **Match the system** | Shows Standard or High contrast, following the contrast setting of Windows or macOS, also when that setting changes while Projoloop runs; its card says what it follows now. In Settings, not in the first-start popup. |

## What colors mean

| Look | Meaning |
| --- | --- |
| Pressed in, amber words, an amber line | Chosen: the view shown, the selected layer, the current preset pad, the open tab, the picked line of a list. The line is thicker in High contrast, where a chosen part shows that line only. |
| Amber without that look | On, now: a playing entry, the beat dots, the Bind sign in the Layers panel, what is being dragged. |
| Mint | What the picture does now: a setting's live value and its mark on the track; the outline of a React, Bind, or Timeline icon that is set, and its sign while it drives the value. |
| A light button with dark words | The main action of a window or panel (Add layer, Continue). |
| Orange words | A warning. |
| Red | Danger or live: Delete, Blackout, LIVE. |
| A blue line | Where the keyboard is. |

Chosen is never shown by color alone: the part is also pressed in and has its line.

## Safety

- The theme changes only the edges of controls in the editor window. The output is never touched, so the theme can change while On Air.
- Fields, sliders, and readouts keep their line in every theme.

## Limits

- With a Windows contrast theme on, Windows replaces Projoloop's colors and removes the relief, whatever theme is chosen. Controls stay readable, but selected items are no longer told apart.
- Unselected list rows (a scene, a layer) have no line in either theme.
- No other themes and no color vision options yet.
- Not tested on macOS yet.
- If the settings kept beside the application are removed or cannot be read, the popup asks again.
