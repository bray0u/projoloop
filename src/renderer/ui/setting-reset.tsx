import { createContext, useContext, type ReactNode } from 'react';
import { text } from '../../domain/strings';

export interface SettingReset {
  edited: boolean;
  reset: () => void;
}

export interface RowSetting {
  owner: string;
  key: string;
  reset?: SettingReset | undefined;
}

const RowContext = createContext<RowSetting | undefined>(undefined);

export function RowScope({
  value,
  children,
}: {
  value: RowSetting | undefined;
  children: ReactNode;
}) {
  return <RowContext value={value}>{children}</RowContext>;
}

export function NoReset({ children }: { children: ReactNode }) {
  return <RowContext value={undefined}>{children}</RowContext>;
}

export function useRowSetting(): RowSetting | undefined {
  return useContext(RowContext);
}

export function useSettingReset(): SettingReset | undefined {
  return useContext(RowContext)?.reset;
}

function resetIfEdited(reset: SettingReset): void {
  if (reset.edited) reset.reset();
}

export function SettingName({
  name,
  full,
  className,
  htmlFor,
  double = true,
}: {
  name: string;
  full: string;
  className?: string | undefined;
  htmlFor?: string | undefined;
  double?: boolean;
}) {
  const reset = useSettingReset();
  const twice = reset && double;
  const tip = twice ? `${full} · ${text('setting.reset.double')}` : full;
  const props = {
    className,
    'data-tip': tip,
    onDoubleClick: twice
      ? () => {
          resetIfEdited(reset);
        }
      : undefined,
  };
  const label =
    htmlFor === undefined ? (
      <span {...props}>{name}</span>
    ) : (
      <label htmlFor={htmlFor} {...props}>
        {name}
      </label>
    );
  if (!reset) return label;
  return (
    <span className="setting-named">
      {label}
      {reset.edited && (
        <button
          type="button"
          className="edited-dot"
          aria-label={text('setting.reset', { setting: full })}
          data-tip={text('setting.reset.click')}
          onClick={reset.reset}
        />
      )}
    </span>
  );
}
