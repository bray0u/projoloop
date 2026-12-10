# Text

What it does: a **Text** layer draws typed text in a chosen font, color and size, on a see-through background. The fonts are the ones installed on the computer, the app's own, and font files added to the project.

## How to use it

1. **+ Layer** in the Layers panel, then the **Text** card under **Generated**. The new layer reads "Text" in white, centered.
2. Open the **Source** tab. Type in the **Text** box; Enter starts a new line.
3. Pick a **Font**. The list shows the app's font first, then the project's added fonts, then the installed ones. The font you point at, with the arrows or the pointer, shows in Prepare's preview; the surfaces keep the chosen one until you pick.
4. Set **Style**, **Size**, **Align**, **Line spacing** and **Color**.
5. To use a font file that is not installed, press **Add font…** and pick it. The file is copied into the project's `Fonts` folder, and the layer takes it.
6. Place and treat the layer like any other: opacity, blend, effects, masks.
7. **Change source…** from a Solid color keeps its color, fully opaque; what drove the color or its Alpha goes, after asking.

## Settings

| Setting | What it does |
|---|---|
| **Text** | The words, up to 2000 characters on any number of lines. |
| **Font** | The app's font (**Space Grotesk**), an added file (listed by its file name), or an installed family. |
| **Style** | **Bold** and **Italic**. A font with no such face gets a slanted or thickened one. |
| **Size (%)** | The letters' size as a share of the frame's height, 1 to 100. It holds at any output size. |
| **Align** | **Left** and **Right** start at the frame's edge; **Center** centers each line. The lines as a block sit in the middle of the height. |
| **Line spacing (%)** | The distance from one line to the next, 50 to 300. |
| **Color** | The letters' color. |

## A project on another computer

- An added font travels with the project: take the whole project folder.
- An installed font does not: the project saves its name only.
- A font that is not found is drawn in the app's font. The line at the top of the window names it, and the **Source** tab says it under **Font**. Add the file with **Add font…**, or install the font and open the project again.

## Safety

- **Add font…** takes TrueType, OpenType and WOFF files (`.ttf`, `.otf`, `.woff`, `.woff2`) and refuses a file that is not a font.
- A file already in `Fonts` is kept once. Another file of the same name is copied under a new name; nothing is overwritten.

## Limits

- Lines break only where Enter was pressed. A line wider than the frame is cut at its edge.
- **Fit** does not apply: the text is drawn to the frame's own shape.
- No control changes a text during the show: its settings take no controller, audio reaction or Timeline lane. A Text layer can't be linked to.
- One text per layer: no list of lines that change on the beat.
- No outline, shadow or letter spacing; effects can add some of these looks.
- A text is drawn when its scene comes into use, as media is loaded: the scene's first frames can be without it.
- Fonts installed while the project is open show after it is opened again.
- A font you add is your own file: check that its license lets you copy it with the project.
