The picture of a controller's control, in place of its name.

- Mount `GlyphDefs` once at the top of the page: the drawn glyphs share its fills.
- Give `control` (`{type:'key', code}`, `{type:'note'|'cc', channel, number}`, `{type:'pitch', channel}`, `{type:'button'|'axis', index}`, `{type:'osc', address}`).
- `size`: `row` (18px), `tile` (24px), `bind` (32px). `connected={false}` draws it flat and dashed.
- Game controller colors are the Xbox layout's and ignore the theme.
