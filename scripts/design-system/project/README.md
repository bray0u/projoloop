Projoloop is a desktop instrument for composing and performing visuals that react to music. Its look is **Soft relief**: a slate ground, raised modules and controls, sunk fields and readouts, light from the top left, and no interface animation. Design dense, calm, dark screens that a performer reads at a glance.

## Components

- The parts are `window.Projoloop`. Load React 19 (`components/lib/react.js`, then `components/lib/react-dom.js`), then `components/bundle.js`. Load `components/bundle.css` after the tokens.
- `bundle.css` carries fallback values for the tokens, so it also works alone. Fonts come from `fonts/`.
- Mount `TooltipLayer` once per window. Mount `GlyphDefs` once where `ControlGlyph` is used.
- Set `data-theme="contrast"` on the root element for High contrast.
- Use a kit part before writing your own. A view places a part (margin, grid place, width) and never changes its look.
- Trays, readouts, keycaps, meters and status badges are classes only: see the Surfaces card.

## Content

- Write US English: color, center, gray.
- Use sentence case. A label is the answer itself: "None", not a sentence.
- Show a piece of information once. When an icon or a state says it, put the words in the tooltip.
- Add controls read "+ Thing": "+ Layer", "+ Output", "+ Mask". Use `ok` for the words.
- An empty list reads "No … yet.": "No projects yet.", "No preset yet." An empty value reads "None".
- A hint says what to do: "Choose a display to type pixels.", "Add an output to start."
- A tooltip names keys and modifiers, each with its action.
- Use no emoji.

## Color

- Put `text` on `bg`, `surface`, `raised`, `face` and `inset`. Put `text-muted` on hints, headings and labels.
- `selected` (amber) means "chosen" or "on, now". Never use it for the main button or for a warning.
- `live-value` (mint) means "what the picture does now". Amber keeps what you chose or set.
- `live` (orange-red) is live output and always carries its word: LIVE, ON AIR. It holds 4.5:1 on `bg`, `surface` and `inset`, but less on `raised` (4.3:1), `raised-inner` (3.9:1) and `face` (3.9:1): use it there for large words or marks.
- `focus` (blue) is for keyboard focus and links only.
- `ok` marks OK states and add controls. `warning` and `danger-text` mark problems. A danger button is `danger-text` on `danger-bg`.
- Never tell a state by color alone. Chosen is also pressed in. Queued is also dashed, with its words.
- `part-*` colors the parts of a frame in the performance strip. `lane-1` to `lane-6` color Timeline lanes, in order, then again.

## Themes

- **Standard** (first): raised controls have no outline. A line on a raised control always means a state.
- **High contrast**: the same look, with a `line-strong` outline on every control. `line-frame` and `control-outline` change. The chosen line grows from 1px to 2px.
- Sunk pieces (fields, grooves, readouts, keycaps) keep a `line-strong` outline in both themes.

## Surfaces and relief

- Ground: the window is a slow gradient, `linear-gradient(140deg, #2b2e33 0%, #1d1f23 100%)`.
- Module: `surface`, a `line` edge, `radius-module`, `relief-module`.
- Raised control: `face`, `relief-raised`, `radius-pill`. No raised button stands alone: it sits in a pill recess (`inset`, `line`, `relief-sunk`) with `pad` of margin.
- Held: `relief-held`. Chosen: `pressed` ground, `selected` words at weight 600, a `selected` line, `relief-pressed`.
- Sunk: `inset`, `line-strong`, `relief-sunk`.
- Floating (dialog, open list): `surface` and `shadow`. A dialog dims the window with `rgb(10 11 13 / 72%)`.
- Disabled: flat, 55% opacity.

## Shape and spacing

- Use `space-1` to `space-5` for gaps. Use `pad` and `pad-wide` inside controls.
- A container's gap spaces its parts. Paragraphs, lists and headings have no margin of their own.
- Buttons, slabs and trays are pills. Fields use `radius`. Modules use `radius-module`.
- Group actions that belong together as one raised slab cut by grooves (a dark line, then a lit one) in one recess.
- Button sizes: normal 44px with its recess, row 32px, large 52px with `text-l` words.

## Type

- Inter for text (`text-body`, 13px / 1.4). Space Grotesk for window titles and pads (`text-window-title`). JetBrains Mono for numbers and keys (`text-number`, `text-key`).
- Titles have three levels:
  1. A container's title: `text-heading` in capitals, `text-muted`, actions at the right on the same 36px line.
  2. A part's title inside it: the same capitals.
  3. A window's title: `text-window-title`.
- An item's name in a list is `text-item`.
- Line up numbers with tabular figures.

## Behavior

- No interface animation: no transitions, fades or easing. Live meters and playheads keep moving.
- Delete of a whole thing is one control that takes two clicks in place: the trash icon or the word "Delete". The first click arms it (a check, or "Confirm?", on a `danger` fill). The second runs it. Remove (the ×, "Remove") takes one click and one Undo restores it.
- Cancel at the left, confirm at the right.
- Show only the controls that fit the current state.
- Meet WCAG 2.2 AA: 4.5:1 for text, 3:1 for marks and focus, targets of 24 × 24px or more, every action by keyboard.

## Lists

- Tight lists: 2px apart. Loose lists (cards): 8px apart. Ruled lists: no gap, a 1px `line` between rows.
- A chosen row is a pressed button, never a color alone.

## Iconography

- Icons are drawn signs on a 16 × 16 grid: no fill, `currentColor` stroke 1.6, round caps.
- An icon-only control always has a tooltip. Use one icon per action in every view.
- Game controller glyphs use the Xbox layout's fixed colors; they do not follow the theme.

## Logo

- The app mark is `assets/Logos/projoloop.svg`: an amber "P" of one stem and one ring on a dark rounded tile. Use it as the file; do not redraw it.
- There is no wordmark file. Set the name "Projoloop" in Space Grotesk 700.

## Not synced

Synced from the codebase at commit {{commit}}.

- The gradients are not tokens. `components/bundle.css` declares them:
  - `--ground`: `linear-gradient(140deg, #2b2e33 0%, #1d1f23 100%)`
  - `--main-face` (primary button, with `text-on-light` words): `linear-gradient(145deg, #fbf7ec, #cfcabc)`
  - `--handle` (slider handle): `linear-gradient(145deg, #fbf7ec, #c9c4b6)`
  - `--keycap`: `linear-gradient(180deg, #3a3f46, #23262a)`
  - `--glyph-metal`: `linear-gradient(180deg, #e6e9ee, #a9afb9)`
  - `--glyph-a`: `radial-gradient(circle at 35% 28%, #b4e89a, #6cc04a 55%, #4a962f)`
  - `--glyph-b`: `radial-gradient(circle at 35% 28%, #f9a8a2, #f0625a 55%, #c5403a)`
  - `--glyph-x`: `radial-gradient(circle at 35% 28%, #a8d0fb, #5aa2f2 55%, #387cce)`
  - `--glyph-y`: `radial-gradient(circle at 35% 28%, #fbe592, #f2c230 55%, #c99a14)`
- `--chosen-line` changes by theme (1px, 2px) and is not a token.
- The app's variables `--font`, `--display` and `--mono` are the families `sans`, `display` and `mono` here.
- The app icon's `.ico` file is not included.
- View-specific parts (Timeline, Map, Run, beat bar) are not components here: only the shared kit is.
- The component script carries the app's whole text catalog; the kit uses a few lines of it.
- `ColumnBorder` knows Projoloop's column names.
- `components/bundle.css` also styles bare elements (`body`, `button`, `input`, `a`) and turns off text selection outside fields.
- Not built as cards: `PopList`, the live value mark and reading, the edited dot, row panels, and pad slabs.
