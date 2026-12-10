# Add a mask kind

A mask says where an effect applies: 0 (not at all) to 1 (fully) for each point of the picture. One mask kind is one file. Put it in its family folder, `src/masks/<family>/`, in the right format, and the app picks it up when it is built. Nothing else lists it: no menu, no schema, no label file.

A mask is not an effect: it never changes the picture. It works on every effect, plain or Time, with nothing to add to an effect file.

## Steps

1. Copy [`src/masks/picture/brightness.ts`](../../src/masks/picture/brightness.ts) to `src/masks/<family>/<name>.ts`. The families are `picture` (the mask follows what the picture shows) and `drawn` (the user places it).
2. Change what it declares (see below).
3. Run the checks:

   ```bash
   npm test
   ```

   ```bash
   npm run typecheck
   ```

   ```bash
   npm run lint
   ```

4. Run the app (`npm run dev`), add an effect to a layer, press **Add mask** on its **Mask** tab, choose your kind in the picker, and press **Show mask**.

The contract test (`src/masks/format/contract.test.ts`) runs on every mask file. It tells you in plain words what a file is missing.

## What a file declares

```ts
import { UNIT_RANGE } from '../../domain/values';
import { maskKind } from '../format';

export default maskKind({
  id: 'stripes',             // the file name, without its folder: saved in projects, never changes
  family: 'drawn',           // the folder it is in: its group in the mask picker
  version: 1,                // see "Changing a kind later"
  name: 'Stripes',           // shown in the Mask list
  about: 'In stripes', // a fragment of 8 words at most, no final period, shown under the list
  feather: 'own',            // how Feather softens it: see below
  picture: 'repeating-linear-gradient(90deg, #fff 0 6px, #0b0c0e 6px 12px)',
  settings: [
    {
      kind: 'number',
      key: 'count',          // saved under this key: lowercase words joined by dashes
      label: 'Stripes',
      range: { min: 1, max: 64 },
      default: 8,
      whole: true,
    },
  ],
  mask: /* wgsl */ `
fn mask(point: Point) -> f32 {
  let wave = fract(point.uv.x * settings.count);
  let soft = max(settings.feather * 0.5, 0.001);
  return smoothstep(0.5 - soft, 0.5 + soft, wave);
}`,
});
```

### Settings

The settings list is the one place a setting is described, as in an [effect file](add-an-effect.md#settings): what a project saves and checks, the defaults, the rows under the Mask list, the Undo name, and what audio reactions, controllers, and the Timeline can drive.

| Kind | Fields | In the panel | Driven by |
|---|---|---|---|
| `number` | `range`, `default`; optional `show: 'percent'`, `whole: true` | A number field | Reactions, controllers, the Timeline |
| `switch` | `default` | A checkbox | Controllers, the Timeline |
| `choice` | `choices` (each a `value` and a `label`), `default` | A list | Nothing |
| `color` | `default`: `[r, g, b]`, each 0 to 1, as the screen shows it (encoded sRGB) | A `#RRGGBB` field | Nothing |

- A kind has at least one setting.
- `invert`, `feather`, and `strength` are not keys you can use: every mask has **Invert**, **Feather**, and **Strength** already. The app applies them after your function, in that order: Feather, Invert, Strength.
- Do not use a WGSL reserved word as a key (`type`, `shared`, …): the key becomes a field of the shader's settings.

### The shader

`mask` is WGSL with a `fn mask(point: Point) -> f32`. The app adds the shader entry, so the file declares none.

- `point.uv` is the position in the frame, 0 to 1, y down. `point.pixel` is the same in pixels, and `point.size` the frame's size in pixels.
- `previous` is the picture as it enters the effect (the effect's input, not its result). Read it with `textureLoad(previous, point.pixel, 0)`. Colors are linear light with premultiplied alpha.
- `settings.<key>` is each setting: a number as an `f32`, a switch as 0 or 1, a choice as its index, a color as a `vec4f`. A dash in a key becomes an underscore.
- `settings.feather` is the mask's Feather, 0 to 1.
- Read at least one setting, or the draw fails.
- The result is clamped to 0 to 1.

`pack` gives numbers to use in place of the saved ones, by key, as in an effect file.

### The card in the mask picker

**Add mask** opens a picker with one card per kind: its `name`, its `about`, its group, and its picture.

- `family` is the folder the file is in, as for an [effect](add-an-effect.md): `picture` (Brightness, Color range, Contour, Movement, Saturation) or `drawn` (Bars, Checkerboard, Gradient, Noise, Polygon, Shape, Wedge). Unlike an effect's, a mask's `id` leaves the family out, so no two kinds share a file name.
- `picture` is a CSS `background` value, drawn with gradients: no image file. White is where the mask is, on `#0b0c0e`. The card shows it 56 px high.

### Feather

- `feather: 'own'`: your function softens its own edge from `settings.feather`, at no cost. Right for a kind computed from the position (Shape, Gradient).
- `feather: 'blur'`: the app blurs the mask while Feather is above 0, two more draws at half size. Right for a kind read from the picture (Brightness, Color range, Contour). Your function ignores `settings.feather`.

### A kind that remembers the frame before

Add `remembers: true`, and the shader also gets `past`: a picture the app keeps for each mask of each render.

- `past.rgb` is `previous` as it was one frame ago. `past.a` is what your function gave at that point one frame ago, 0 to 1 (before Feather, Invert, and Strength).
- On the first frame, and after the frame's size changes, `past.rgb` is the picture as it is now and `past.a` is 0: nothing has changed yet.
- Read it with `textureLoad(past, point.pixel, 0)`. A kind that says `remembers: true` must read `past`; a kind that does not say it must not.
- It costs one more picture of the frame's size and one more draw per mask. A render with such a mask draws every display frame, so what the kind holds can fade while the picture stands still.
- What is kept is never saved (R2).

[`src/masks/picture/movement.ts`](../../src/masks/picture/movement.ts) is the example to copy.

## Rules

- **A mask file stands alone.** It imports only the format and plain values (`../format`, `../../domain/values`). No React, no Electron, no other mask. Code that looks like another kind's is fine: do not merge two kinds to share it, and the duplicate check applies inside one mask file only.
- **Tests go beside the file**, as `<name>.test.ts`. The app does not pick test files up.
- **Never change an `id` or a setting `key`** once the kind is released: projects save them.
- The shared code is in `src/masks/format/`; nothing in that folder is a kind.

## Changing a kind later

Raise `version` when a saved setting changes meaning, name, type, or range. A project saved with the old version is then refused: no migration until the first public release.

## Not possible yet

A kind is one function of the effect's input, in one draw. Not yet:

- A second picture: another layer, a picture or video file.
- A shape edited in the preview (Polygon, Brush), or picking a color from the preview.
- Several masks on one effect, combined (the project already saves a list).
