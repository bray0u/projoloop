import { useId, type ReactNode } from 'react';
import { NoReset, SettingName } from './setting-reset';
import { DrivingRow, LiveLine, useLiveRow } from './live-reading';
import { Select, type SelectProps } from './Select';

export interface SelectFieldProps<Choice extends string> {
  label: string;
  value: Choice;
  choices: readonly Choice[];
  name: (choice: Choice) => string;
  onChange: (choice: Choice) => void;
  disabled?: boolean;
  actions?: ReactNode;
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function ListField({
  label,
  actions,
  ...list
}: Omit<SelectProps, 'id' | 'label'> & {
  label: string;
  actions?: ReactNode;
}) {
  const id = useId();
  const { shown: held, driving } = useLiveRow(list.value);
  return (
    <div className={actions === undefined ? 'field' : 'field field-actions'}>
      {list.disabled === true ? (
        <NoReset>
          <SettingName htmlFor={id} name={label} full={label} />
        </NoReset>
      ) : (
        <SettingName htmlFor={id} name={label} full={label} />
      )}
      <Select id={id} {...list} />
      <DrivingRow value={driving}>{actions}</DrivingRow>
      {held && (
        <LiveLine reading={held}>
          {list.choices.find((choice) => choice.value === held.value)?.name ??
            String(held.value)}
        </LiveLine>
      )}
    </div>
  );
}

export function SelectField<Choice extends string>({
  label,
  value,
  choices,
  name,
  onChange,
  disabled = false,
  actions,
}: SelectFieldProps<Choice>) {
  return (
    <ListField
      label={label}
      value={value}
      disabled={disabled}
      choices={choices.map((choice) => ({ value: choice, name: name(choice) }))}
      onChange={(picked) => {
        const chosen = choices.find((choice) => choice === picked);
        if (chosen !== undefined) onChange(chosen);
      }}
      actions={actions}
    />
  );
}

export function CheckField({
  label,
  checked,
  onChange,
  disabled = false,
  className,
  tip,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  tip?: string | undefined;
}) {
  return (
    <label
      className={['field', 'field-check', className].filter(Boolean).join(' ')}
      data-tip={tip}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      <span>{label}</span>
    </label>
  );
}
