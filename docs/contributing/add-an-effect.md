# Add an effect

One effect is one file. Put it in the right folder, in the right format, and the app picks it up when it is built. Nothing else lists it: no menu, no schema, no label file.

## Steps

1. Pick the family: `transform`, `color`, `distort`, `glitch`, `emit`, `mask`, `mix`, or `time`.
2. Copy [`src/effects/color/adjustment.ts`](../../src/effects/color/adjustment.ts) to `src/effects/<family>/<name>.ts`.
3. Change what it declares (see below).
4. Run the checks:

   ```bash
   npm test
   ```

   ```bash
   npm run typecheck
   ```

   ```bash
   npm run lint
   ```

5. Add its name to the list in `e2e/effects-catalog.spec.ts`, then run `npm run build` and `npx playwright test e2e/effects-catalog.spec.ts`. The unit tests do not compile WGSL, and every shader is compiled when the app starts: one mistake stops all rendering.
6. Run the app (`npm run dev`), add your effect to a layer, and look at it.

The contract test (`src/effects/contract.test.ts`) runs on every effect file. It tells you in plain words what a file is missing.

## What a file declares

```ts
import { plainEffect } from '../format';

export default plainEffect({
  id: 'color.invert',        // <family>.<file name>: saved in projects, never changes
  version: 1,                // see "Changing an effect later"
  family: 'color',           // the folder it is in
  name: 'Invert',            // shown in the picker and the chain
  about: 'Turns every color into its opposite', // one line: the picker's card shows and searches it
  picture: 'linear-gradient(90deg, #f3f0e8 50%, #15171b 50%)', // its card's picture: a CSS background no other effect has
  settings: [
    {
      kind: 'number',
      key: 'amount',         // saved under this key: lowercase words joined by dashes
      label: 'Amount (%)',   // the field's label
      range: { min: 0, max: 1 },
      default: 1,
      show: 'percent',       // a saved fraction shown as a percentage
    },
  ],
  fragment: /* wgsl */ `
@fragment fn fragment(frame: Frame) -> @location(0) vec4f {
  let input = textureLoad(previous, vec2i(frame.position.xy), 0);
  if (input.a <= 0) { return input; }
  let inverted = (1 - input.rgb / input.a) * input.a;
  return vec4f(mix(input.rgb, inverted, settings.amount), input.a);
}`,
});
```

### Settings

The settings list is the one place a setting is described. The app derives the rest from it: what a project saves and checks when it loads, the defaults, the settings panel, the Undo name, and what audio reactions, controllers, and the Timeline can drive.

| Kind | Fields | In the panel | Driven by |
|---|---|---|---|
| `number` | `range`, `default`; optional `show: 'percent'`, `whole: true`, `unit: 'frames'`, `curve: 'log'` (a range that spans many sizes: the row gets a Linear / Log switch), `paint: 'hue' \| 'hue-shift' \| 'saturation'` (a painted track; `saturation` reads the effect's `hue`), `loop: 'bar' \| 'still'` (a driven value wraps past either end, as a Phase; `bar` also gives a new effect a Bar ramp on it, one turn each bar) | A number field | Reactions, controllers, the Timeline |
| `switch` | `default` | A checkbox | Controllers, the Timeline |
| `choice` | `choices` (each a `value` and a `label`), `default` | A list | Nothing |

- Settings are saved and shown in the order you list them.
- An effect has at least one setting.
- `bypassed` is not a key you can use: every effect has Bypass already.
- The Undo name is "Change" plus the label without its unit: "Brightness (%)" gives "Change brightness". Give `undo: '...'` to say it another way.
- Write labels in US English.
- `section: 'Birth'` shows a heading above the setting where the section's name changes.
- `when: [{ key: 'motion', values: ['angle'] }]` shows the setting only while that choice holds one of those values; several conditions must all hold. Hidden, it keeps its saved value, and reactions, controllers, and the Timeline still drive it. The contract test refuses a condition on a key that is not a choice, or on a value it does not have.

### Starting masks

An effect that means nothing without a mask lists the mask kinds a new one starts with: `startMasks: ['shape']`. Each starts at its kind's defaults, in that order. A kind this version does not have fails the contract test. [`src/effects/mask/cut.ts`](../../src/effects/mask/cut.ts) is the example.

### The shader

`fragment` is WGSL with a `@fragment fn fragment(frame: Frame)` entry.

- `previous` is the picture so far. Read the pixel with `textureLoad(previous, vec2i(frame.position.xy), 0)`.
- `frame.uv` is the position in the frame, 0 to 1, y down.
- `settings.<key>` is each setting, as an `f32`, in the order of your list. A dash in a key becomes an underscore: `drift-x` is `settings.drift_x`. A switch is 0 or 1. A choice is its index.
- Colors are linear light with premultiplied alpha. Divide by alpha before working on a color, multiply back after, and return the input as it is where alpha is 0.
- Read `previous` and at least one setting, or the draw fails.
- There is no sampler. To read the picture at another place, use `textureLoad` and check the bounds yourself: `pictureAt` in [`src/effects/transform/transform.ts`](../../src/effects/transform/transform.ts) is the example to copy.
- Do not name a variable with a word WGSL keeps for itself (`move`, `from`, `type`, …): the shader does not compile.
- A shader gets no time. A motion is a setting the Timeline or a reaction drives (Ripple's Phase).

When the shader needs another unit than the saved one, add `pack`. It gives numbers to use in place of the saved ones, by key:

```ts
pack: (values) => ({ rotation: (values.rotation * Math.PI) / 180 }),
```

A value that is the same at every pixel (a turn's cos and sin) is worked out once a frame, not by the shader at each pixel. Name it in `derived`, give it from `pack`, and read it as `settings.<name>` (dashes as underscores), after the settings:

```ts
derived: ['rotation-cos', 'rotation-sin'],
pack: (values) => ({
  'rotation-cos': Math.cos((values.rotation * Math.PI) / 180),
  'rotation-sin': Math.sin((values.rotation * Math.PI) / 180),
}),
```

The contract test refuses a derived name that is not like a key, that a setting already has, or that `pack` does not give.

### Values that change nothing

Add `idle` when some values leave the picture as it was: Amount 0, or every setting neutral. The app then does not draw the effect, as if it were bypassed, and draws it again as soon as a value moves, a driven one included:

```ts
idle: (values) => values.amount === 0,
```

- Say true only where the shader gives back its input. Add a case to `src/effects/test-idle-cases.ts` for each rule, in saved keys and values: the unit test checks `idle` says true there, and `e2e/effects-catalog.spec.ts` runs the effect at those values on the GPU and compares the picture with the effect bypassed. A unit test fails while an effect with `idle` has no case.
- An effect with a mask is still drawn: its masks may remember past frames, and Show mask reads them as it draws.
- Effects that remember past frames or give off particles have no `idle`: they always draw.

### A soft effect (a blur, a glow)

A soft effect spreads each pixel's light around it in a bell shape. It has no `fragment`: add `soft` instead, and the app draws the bell for it, cheaply at any radius:

- `radius`: the key of the setting that holds the radius, a fraction of the frame's height. The bell is half the radius wide and goes on past it, fading.
- `spread` (optional): WGSL with `fn spread(color: vec4f) -> vec4f`: what of each pixel spreads (Glow: the light over its Threshold). Without it, the picture itself spreads.
- `combine`: WGSL with `fn combine(input: vec4f, reduced: vec4f) -> vec4f`, run at full size. `input` is the sharp input at this point, `reduced` the spread picture. Mix them here (Blur's Amount, Glow's Original), so the sharp picture stays sharp.

Both read `settings` as a fragment does. How it is drawn: the picture is halved (half the size, rounded up) while the bell stays 2 pixels wide or more on the halved picture (1.5 at the **Balanced** and **Fast** Render quality), the bell runs across then down there, and the result is grown back smoothly. Each halving after the first weighs 1, 3, 3, 1 each way, so a thin line moving across the picture does not snap from pixel to pixel. The halvings' own blur is taken off the bell, so the whole width stays the same at every radius. [`src/effects/distort/glow.ts`](../../src/effects/distort/glow.ts) is the example to copy. The contract test refuses a file with both `fragment` and `soft`, or neither.

Each soft effect, and any other approximation behind the Render quality, gets a fidelity score. Add a case to `CASES` in [`e2e/effect-look.spec.ts`](../../e2e/effect-look.spec.ts): it draws the effect at High, Balanced and Fast in the built app and scores each step with SSIM ([`e2e/fidelity.ts`](../../e2e/fidelity.ts); 1 is the same picture) against the exact effect, worked out on a crop from the picture with the effect bypassed ([`e2e/reference.ts`](../../e2e/reference.ts): the full bell at every pixel). A new soft effect adds its exact version there, and a change to an effect's math changes it too. A check keeps that file honest: High and the exact effect, both 8 times smaller (any grain averaged away), must agree. Its floors are the measured scores minus 0.005, kept once the pictures are looked at. A case marked `gate` runs in every e2e run and fails below its floor; `PROJOLOOP_LOOK=full` runs every case and saves each step's picture and `scores.json` in `stress-results/look-<time>/`. An effect whose look changes on purpose sets its floors again.

### Curves drawn by hand

A plain effect may declare `points`: curves the user draws in an editor at the top of its Effect tab. They are saved beside the settings, by key, as `Effect.points`; a curve never drawn is the straight line. They are never driven. `table` gives the shader numbers worked out from the values and the curves, as `settings.table`, an `array<vec4f, rows>` after the settings. [`src/effects/color/curves.ts`](../../src/effects/color/curves.ts) is the example.

### Effects that remember past frames

The Time effects use `historyEffect` and the shared history library ([`src/effects/history.ts`](../../src/effects/history.ts)). They share one shader, so such a file has no `fragment`. It says how many frames it keeps (`frames`) and what one frame of it does (`step`): what to copy, which remembered frame to read, and what to remember. [`src/effects/time/echo.ts`](../../src/effects/time/echo.ts) is the example to copy. Such an effect may sit in any family: Datamosh ([`src/effects/glitch/datamosh.ts`](../../src/effects/glitch/datamosh.ts)) is in Glitch.

An effect that replays seconds of the past adds `store: 'window'` and keeps `WINDOW_SLOTS` frames ([`src/effects/window.ts`](../../src/effects/window.ts)). The app then keeps the last 4 seconds of its input, at 30 frames a second whatever the display's, at half size in 8-bit sRGB (about 250 MB a render at 1080p), and starts with one frame (no stall on a reset). Its `step` returns `windowWork(...)`: say what it shows, the live input or one or two places in time, counted in kept frames, and whether it keeps the input this frame. `frame.perBeat` is how long a beat lasts at the clock's tempo; such an effect also gets the beat clock in the render worker. [`src/effects/time/remap.ts`](../../src/effects/time/remap.ts) is the shortest to copy.

### Effects that give off particles

The Emit effects use `emitterEffect` and the shared emitter engine ([`src/effects/emitter.ts`](../../src/effects/emitter.ts)). One set of shaders draws them all ([`src/runtime/emitter-shaders.ts`](../../src/runtime/emitter-shaders.ts)), so such a file has no `fragment` and no settings of its own: it gives `emitterSettings({...})` its defaults (Amount, Motion, Shape, Size, Blend...). The contract test refuses a file whose settings are not the engine's. [`src/effects/emit/particles.ts`](../../src/effects/emit/particles.ts) is the example to copy. A new motion or shape goes in the engine, for every emitter at once.

## Rules

- **An effect file stands alone.** It imports only the format, the history library, the emitter engine, the frame window, plain values, and the curve math (`../format`, `../history`, `../emitter`, `../window`, `../../domain/values`, `../../domain/curve-points`). No React, no Electron, no other effect. Code that looks like another effect's is fine: do not merge two effects to share it.
- **Tests go beside the file**, as `<name>.test.ts`. The app does not pick test files up.
- **Never change an `id` or a setting `key`** once the effect is released: projects save them.

## Changing an effect later

A new setting with a natural default gets `added: true`: a project saved before it opens with that default, and `version` stays. Raise `version` when a saved setting changes meaning, name, type, or range. A project saved with the old version is then refused: no migration until the first public release.

## Masks

A mask limits where an effect applies. It works on every effect, with nothing to add to an effect file: the app draws the effect, then mixes its input and its result by the mask. On an emitter, the mask says only where particles are born: they fly anywhere after. A mask kind is a file of its own: see [Add a mask kind](add-a-mask.md).

## A second picture, a file, a color

- **A second picture:** add `second: true`, and the effect takes another layer as a second picture. The shader reads it as `second`, the same way as `previous`. [`src/effects/mix/blend.ts`](../../src/effects/mix/blend.ts) and [`src/effects/distort/displace.ts`](../../src/effects/distort/displace.ts) are the examples.
- **A file:** add `file: { label, extensions }`, and the effect reads a file copied into the project. The app reads `.cube` files only, as the `lut` texture: see [`src/effects/color/lut.ts`](../../src/effects/color/lut.ts).
- **A color:** a setting of `kind: 'color'` gets a color picker, and the shader reads it as `settings.<name>`. [`src/effects/mask/chroma-key.ts`](../../src/effects/mask/chroma-key.ts) is the example.

## Not possible yet

- A setting with four corners to drag on the picture.
