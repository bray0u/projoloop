The kit's button: the main action, a normal one, a quiet one, a link or a danger one.

- A view never sets a button's height, padding, font, color or corner. A new look is a new option.
- `tone`: `primary` (light face, dark words; one per dialog or screen), `normal`, `quiet` (no relief), `link`, `danger`.
- `size`: left out is normal (44px with its recess), `large` (52px), `tabline` (28px). Inside `RowButtons`, a raised button takes the row size (32px).
- `recess`: left out, a raised button draws its own. Use `none` for a button already in a tray or slab.
- It never submits a form. `aria-pressed` makes it chosen. Use `aria-disabled` to keep it focusable.
- `Action` is a direct action that says why it is unavailable. With `twoClick`, the first click arms it.
