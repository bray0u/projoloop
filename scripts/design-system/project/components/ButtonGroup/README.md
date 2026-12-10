Actions that belong together, as one slab of buttons in a recess.

- Give `label` (what the actions are for) and `items`.
- An item with `icon` shows the icon and puts `label` in the tooltip.
- `danger` takes two clicks in place unless `asksFirst`.
- `unavailable` keeps the item focusable and says why. `lit`, `pressed`, `done` and `add` set its state.
- It is one Tab stop. Arrows, Home and End move inside it.
- Set `wraps` when the buttons are many or their words long, in a narrow place. The group never passes the place's width, and each line's buttons share it.
- Preset groups (under an effect card): built-in presets in one group, the user's in another, each with the `lead` person icon and the tip "Mine". Wrap both in `card-presets` for the small words.
