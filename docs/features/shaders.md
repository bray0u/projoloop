# Shaders

What it does: a **Custom shader** layer runs pasted GLSL code and draws its picture like any other source. It reads three forms: Shadertoy style, ISF style and plain GLSL. Its code can read another layer of the scene. Named values of the code can become settings, and a drag on the preview or a phone's pad moves the shader's mouse. A shader can be saved as a preset and used again in any project.

## How to use it

1. **+ Layer** in the Layers panel, then the **Custom shader** card under **Generated**. The new layer holds a working starter shader.
2. Open the **Source** tab. Paste code in the **Code** box, or press **Open file…** to copy in a `.fs`, `.frag`, `.glsl` or `.txt` file.
3. The line under the box names the form found ("Shadertoy style", "ISF style", "Plain GLSL"), or the number of errors. Each error names its line, and its box when there are several.
4. A valid draft shows in Prepare's preview only. Press **Apply** to keep it, **Cancel** to go back to the saved code. **Apply** is dimmed while the draft has an error.
5. **Variables** lists the named values found in the code. Tick one to make it a setting with its value, **Min** and **Max**. Its **Mouse** column makes it follow **Mouse X** or **Mouse Y**.
6. A Shadertoy shader with several parts: the box buttons above the code hold **Common** and **Buffer A** to **D** (**+ Buffer** adds one). Under each box, pick what feeds each channel the code reads: a buffer, a noise or another layer of the scene, with its filter and wrap. A buffer that nothing shown reads is not drawn: its box button's tooltip says so, and its variables are grayed. Read again, it starts empty.
7. A channel can read another layer of the scene: its list shows the layers after a line, top first. The code gets the layer as it looks after its effects and masks, before its opacity and blend, in the same frame. A layer hidden by its eye still feeds it. A layer that reads this shader back (a loop) is grayed; its tooltip names the loop. ISF code gets one row per `image` input, by its name, with the noises and the layers.
8. Code that reads a mouse gets a **Mouse** group: **Mouse X**, **Mouse Y**, **Mouse down**. Drag on the preview to move it. A double-click on the preview gives the saved place back.
9. On a phone linked by [Remote](remote.md), the pad under **Arrangements** moves the mouse of a shader on a surface. With several, pick one by its button.

### Presets

1. In the **Source** tab, **Save as preset** under **Change source…** keeps the applied shader: its code boxes, channel picks, ticked variables, **Speed**, **Detail** and **Restart when shown**. A still of its picture is taken for its card. Its first name is "Shader 1".
2. The **Preset** list in the same row shows your saved shaders. A chosen one shows in Prepare's preview; **Apply** keeps it, **Cancel preview** goes back. Your preset also has **Rename** and **Delete**.
3. In **+ Layer**, the link "N saved" under the **Custom shader** card opens the **Saved shaders** category. Each card shows its still and its form, with the count of ticked variables. Pointing at a card shows it in the picker's preview; a click adds a layer with it. The search finds a saved shader by its name from **All**.
4. **Change source…** has the same category. On a Custom shader layer, the chosen shader is applied to the layer; on another layer, the layer becomes a Custom shader with it.

## Settings

| Setting | What it does |
|---|---|
| **Speed** | 0 to 400 %. 0 holds the picture. |
| **Detail** | **Full** or **Half** of the scene's size. |
| **Restart when shown** | The shader's time starts over each time its layer is shown. |
| **Variables** | A ticked number, color or point of the code, with **Min** and **Max**. A number takes controller binds, audio reactions and Timeline lanes; a color takes binds and show presets only. At most 32 per layer. |
| **Mouse X**, **Mouse Y** | 0 to 100 %, upward. A drag or the pad moves them live, not saved. |
| **Mouse down** | On while the preview or the pad is pressed. |
| Channel picks | Per box: **None**, a buffer, **Noise 2D**, **Noise 3D** or a layer of the scene; filter **Nearest**, **Linear** or **Mipmap** (noise only); wrap **Clamp** or **Repeat**. A layer reads as an 8-bit picture with transparency, at the scene's size; values brighter than white are cut. |

What the code is given:

- Shadertoy style: `iTime`, `iTimeDelta`, `iFrame`, `iFrameRate`, `iResolution`, `iDate`, `iMouse`, `iChannel0` to `3`, `iChannelTime`, `iChannelResolution`. `iSampleRate` reads 44100.
- ISF style: its built-ins, and each input at its default. Its sliders and colors can be ticked as variables. Up to 4 `image` inputs, read with `IMG_PIXEL`, `IMG_NORM_PIXEL`, `IMG_THIS_PIXEL`, `IMG_THIS_NORM_PIXEL` and `IMG_SIZE`.
- Plain GLSL: `u_time` or `time`, `u_resolution` or `resolution`, `u_mouse` or `mouse`.

## Safety

- **Settings > Render > Custom shaders per scene** sets the most a scene may hold: 1 to 8, 2 by default, kept on this computer. Each Custom shader costs its own GPU time; more than 2 at once is not measured.
- One more than the limit is refused (Add layer, paste, duplicate, a duplicated scene), and a line under the **Layers** title says why.
- A project made on a computer with a higher limit still opens, and draws every shader. Its **Layers** title then reads, for example, **Layers · 3 custom shaders, limit 2**. Only a new shader is refused there.
- The code changes only Off Air. Variables, mouse and speed follow the usual On Air rules.
- If a pasted shader takes the graphics down, the next start holds every Custom shader. Each layer then has a **Run again** button, and the startup warning can release them all.
- The code is limited to 100,000 characters, all boxes together.
- **Apply** that loses a ticked variable with its binds, reactions or lanes says what goes, and takes a second click. One Undo brings all back. A preset's **Apply** in the **Preset** row does the same. **Change source…** to a saved shader on a Custom shader layer asks first in a dialog that names the variables that go.
- A preset's code waits at the same guard as pasted code. A full scene turns the saved shaders' cards off too.
- A shader that reads a layer is drawn once in each view that shows it (the preview, each output), each with its own buffers: it costs that many times. Reading a layer costs about 1.4 to 2.3 ms a frame on an Iris Xe (measured with the Fidget Black Fluid preset).
- Deleting a layer a shader reads asks first and names the shader; the channel then reads **None**. A saved shader used in another scene reads **None** where its layer is not.

## Limits

- GLSL only: no WGSL, no desktop `#version`.
- No textures from files, no cube maps, no sound or audio input, no `iGamepad`. `iSampleRate` reads 44100, where Shadertoy says 48000.
- The noise textures are the app's own: their grain differs from Shadertoy's.
- A shader cannot be used as a layer effect. A layer it reads comes in 8 bits: values past white are lost.
- A number written inside a formula is not listed: name it in the code first. A value the code needs fixed (one that sizes a list) says so.
- ISF's `audio`, passes and imported files do not run; a fifth `image` input is refused. Its `bool` and `event` inputs are not listed as variables.
- A shader that ignores alpha may show empty in ISF style or plain GLSL. Shadertoy style is always opaque.
- Shadertoy code is shared under its own license (CC BY-NC-SA by default): check it before using it in a show.
- Presets are kept on this computer, not in the project. No preset comes with the app.
- While a layer is held after a graphics failure, its **Preset** row is hidden.
- Not tried on macOS. A real lost graphics context is not tried. A shader reading a layer on a real second output is not tried.
