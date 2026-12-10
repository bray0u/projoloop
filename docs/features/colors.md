# Colors

What it does: every color setting (the **Solid color**, each **Gradient** stop, the **Color range** mask, the **Chroma key**'s **Key color**) sits on one row with a sample and its `#RRGGBB` value. The sample opens a color panel with a wheel, an eyedropper, and the color's six parts, each of which a controller can drive. A Gradient's stops are a bar with one handle per stop.

## How to use it

1. Select a layer with a Solid color or a Gradient (the **Source** tab), or an effect with a Color range mask (the **Mask** tab).
2. Type a color as `#RRGGBB` and press Enter, or click the **sample** to open the color panel under the row. Click it again to close it. One panel is open at a time.
3. In the panel:
   - Drag on the **wheel**: hue goes around it, saturation from the center out. Brightness stays; the wheel darkens with it.
   - Move a part's slider: **Hue (°)**, **Saturation (%)**, **Brightness (%)**, **Red (%)**, **Green (%)**, **Blue (%)**. Each track shows what that part does to this color. A drag on the wheel or a slider is one Undo step.
   - Click the **eyedropper**, then click the preview: the color takes the average of the 5 × 5 pixels the preview shows there, so one noisy pixel doesn't decide it. While picking, a loupe follows the pointer, with a frame around those 25 pixels and their average color. For an effect's or a mask's color, the preview shows the picture before that effect or mask while picking, so the pick reads the color as it comes in. Escape, a second press of the eyedropper, or closing the panel cancels.
4. To drive a part with a controller, click its **Bind** icon in the panel ([Controllers](controllers.md)). While a controller holds a part, the wheel shows the live color as a dashed amber ring, and the color’s row shows the live color in mint at its end. With the panel closed, the row shows the Bind sign while a part is bound; a click on it opens the panel.
5. A Gradient's **Color stops**: the gradient is drawn as a bar, with one handle per stop under it. Between two stops the colors mix as the screen shows them, as in most design tools: black to white is mid gray halfway. The picture matches the bar, a see-through stop included.
   - Drag a handle along the bar to move its stop; it may pass its neighbor and keeps its color and bindings. Click a handle to choose its stop (it is outlined).
   - The chosen stop's rows: **Color**, **Position**, **Alpha**. **Add stop** puts a new one halfway to the next stop, in the color between theirs. **Delete stop** takes two clicks, and asks first when the stop's color is bound.
6. The Gradient's **Repeat**: **None** keeps the first and last stops' colors past them; **Repeat** starts the gradient over from its first stop; **Mirror** runs it back and forth. One cycle goes from the first stop to the last: stops at 0 and 0.5 repeat twice across a Linear gradient.

## Settings

| Setting | What it does |
|---|---|
| **Color** (sample and `#RRGGBB`) | The color. Its alpha, where it has one, is its own row. |
| **Hue (°)** | 0 to 360, around the wheel. |
| **Saturation**, **Brightness**, **Red**, **Green**, **Blue** (%) | 0 to 100. |
| **Position** | Where a stop sits along the gradient, 0 to 1. |
| **Alpha** | A stop's opacity, 0 to 100. |
| **Repeat** | **None**, **Repeat**, or **Mirror**, from the first stop to the last. |

## Safety

- A controller changes a live value only: the saved color, Undo, and the file never change from a controller.
- Removing a stop, or changing a source's or mask's kind, takes the bindings on its colors along, after asking. Undo brings them back.

## Limits

- A gray has no hue, so the **Hue** row alone changes nothing on it. On black the wheel is dark and a drag changes nothing until **Brightness** goes up.
- One control drives one part: a stick's two axes can't drive the wheel together.
- Color parts can't react to audio or go on the Timeline.
- A Gradient has 2 to 16 stops. A stop's Position and Alpha can't be bound yet.
- A Gradient mixes its colors one way only (as the screen shows them): no mix in light, no OKLab. Between two far colors (blue to yellow) the middle goes grayish, as in design tools.
- The eyedropper picks from Prepare's preview only.
