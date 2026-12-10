A dialog centered over a dimmed window, with a Close button in its head.

- Give `title`, `className` (your own, may be `''`), `onClose`, children. `small` for a question or short form.
- Escape closes it unless `keepOnEscape` returns true. `closeOnOutside={false}` when it holds typed input.
- Cancel at the left, confirm at the right: put them in an element with class `dialog-actions`.
- It renders through a portal on `document.body`.
