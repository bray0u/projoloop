A typed value with its label.

- Give `label`, `value`, `format` (`numberFormat`, `hexColorFormat`, `nameFormat`), `problem` and `onCommit`, which returns `{ok:true}` or `{ok:false, reasons}`.
- It commits on Enter or blur. Escape restores. A refused value shows `problem` under the box.
- `unit` shows inside the box, after the value. Say a unit once.
- `NumberField` adds `range` and `scale` (100 shows a fraction in percent).
