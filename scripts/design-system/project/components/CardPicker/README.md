Search on top, groups on the left with counts, a grid of cards on the right.

- Give `cards` (`{id, name, group, about, picture?, badge?, also?}`), `groups` (`{id, name}`), `text` (all its words) and `onChoose(id)`.
- `picture` is a CSS background. `art={false}` drops pictures. `current` marks the card set now.
- The search field takes the focus. Enter adds the first card. Escape clears a search before anything closes.
