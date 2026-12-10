import { useStore } from 'zustand';
import type { z } from 'zod';
import type { NumberRange } from '../../domain/values';
import type { KeptStore } from '../app/kept-store';
import { Hint } from '../ui/Hint';
import { NumberRow } from '../ui/SettingRow';

export function KeptNumberRow({
  kept,
  label,
  unit,
  range,
  schema,
  note,
}: {
  kept: KeptStore<number>;
  label: string;
  unit?: string;
  range: NumberRange;
  schema: z.ZodType<number>;
  note?: string;
}) {
  const value = useStore(kept);
  return (
    <>
      <NumberRow
        label={label}
        unit={unit}
        value={value}
        range={range}
        whole
        onCommit={(asked) => {
          if (!schema.safeParse(asked).success) {
            return { ok: false, reasons: [] };
          }
          kept.save(asked);
          return { ok: true };
        }}
      />
      {note !== undefined && <Hint>{note}</Hint>}
    </>
  );
}
