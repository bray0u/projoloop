One number on one row: label, slider, typed value, then the row's icon buttons.

- Give `label`, `value`, `range` (`{min,max}`) and `onCommit(value, gesture)`, which returns `{ok:true}` or `{ok:false, reasons}`. A slider drag passes one `gesture`: make it one Undo step.
- `scale={100}` shows percent. A label ending "(ms)" gives the unit.
- `curve={{curve, onChange}}` adds the Linear / Log switch. `actions` takes `RowIcon`s.
