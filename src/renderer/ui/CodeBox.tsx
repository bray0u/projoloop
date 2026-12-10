import type { ClipboardEventHandler } from 'react';

const SCROLL_BAR_ROWS = 1;

export function CodeBox({
  label,
  value,
  bad,
  maxLength,
  uncommitted = false,
  readOnly = false,
  onChange,
  onPaste,
}: {
  label: string;
  value: string;
  bad: ReadonlySet<number>;
  maxLength: number;
  uncommitted?: boolean;
  readOnly?: boolean;
  onChange?: (value: string) => void;
  onPaste?: ClipboardEventHandler<HTMLTextAreaElement>;
}) {
  const lines = value.split('\n').map((_, index) => index + 1);
  const look = (line: number) => (bad.has(line) ? 'bad' : undefined);
  return (
    <div className="code-box">
      <pre className="code-nums" aria-hidden="true">
        {lines.map((line) => (
          <span key={line} className={look(line)}>
            {line}
          </span>
        ))}
      </pre>
      <div className="code-area">
        {bad.size > 0 && (
          <pre className="code-marks" aria-hidden="true">
            {lines.map((line) => (
              <span key={line} className={look(line)} />
            ))}
          </pre>
        )}
        <textarea
          className="code-text"
          aria-label={label}
          wrap="off"
          spellCheck={false}
          rows={lines.length + SCROLL_BAR_ROWS}
          maxLength={maxLength}
          value={value}
          data-uncommitted={uncommitted ? '' : undefined}
          readOnly={readOnly}
          onChange={(event) => {
            onChange?.(event.target.value);
          }}
          onPaste={onPaste}
        />
      </div>
    </div>
  );
}
