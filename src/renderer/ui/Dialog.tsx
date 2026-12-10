import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { text } from '../../domain/strings';
import { Button, RowButtons, WholeButtons } from './Button';
import { RegionHeading } from './RegionHeading';
import { CloseIcon } from './icons';

export function Section({
  title,
  action,
  className,
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={['section', className].filter(Boolean).join(' ')}
    >
      <div className="section-head">
        <RegionHeading level={2}>{title}</RegionHeading>
        <RowButtons>{action}</RowButtons>
      </div>
      {children}
    </section>
  );
}

const FOCUSABLE =
  'button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])';

export function keepTabInside(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab') return;
  const controls = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE),
  ].filter((control) => !control.hasAttribute('disabled'));
  const edge = event.shiftKey ? controls[0] : controls.at(-1);
  const at = document.activeElement;
  if (at !== edge && at !== event.currentTarget) return;
  event.preventDefault();
  (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
}

function pressOutside(
  event: MouseEvent<HTMLElement>,
  closes: boolean,
  onClose: () => void,
): void {
  if (event.target !== event.currentTarget) return;
  event.preventDefault();
  if (closes) onClose();
}

type Opener = RefObject<Element | null>;

const OpenerContext = createContext<Opener | undefined>(undefined);

export function useLetOpenerGo(): () => void {
  const opener = useContext(OpenerContext);
  return () => {
    if (opener) opener.current = null;
  };
}

const nothingFocused = () =>
  document.activeElement === null || document.activeElement === document.body;

function useOpener(): Opener {
  const [atRender] = useState(() => document.activeElement);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = atRender?.isConnected ? atRender : document.activeElement;
    return () => {
      const back = opener.current;
      if (nothingFocused() && back instanceof HTMLElement) back.focus();
    };
  }, [atRender]);
  return opener;
}

export interface DialogProps {
  title: string;
  className: string;
  onClose: () => void;
  keepOnEscape?: () => boolean;
  subtitle?: string | undefined;
  closeOnOutside?: boolean;
  small?: boolean;
  children: ReactNode;
}

export function Dialog({
  title,
  className,
  onClose,
  keepOnEscape = () => false,
  subtitle,
  closeOnOutside = true,
  small = false,
  children,
}: DialogProps) {
  const section = useRef<HTMLElement>(null);
  const opener = useOpener();
  useEffect(() => {
    if (nothingFocused()) section.current?.focus();
  });
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    keepTabInside(event);
    if (event.key !== 'Escape' || keepOnEscape()) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        pressOutside(event, closeOnOutside, onClose);
      }}
    >
      <section
        ref={section}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={`dialog modal ${small ? 'small ' : ''}${className}`}
        aria-label={title}
        onKeyDown={onKeyDown}
      >
        <div className="modal-head">
          <div>
            <h3 className="dialog-title">{title}</h3>
            {subtitle !== undefined && (
              <p className="modal-subtitle">{subtitle}</p>
            )}
          </div>
          <Button
            tone="quiet"
            className="icon-close"
            aria-label={text('dialog.close')}
            data-tip={text('dialog.close')}
            onClick={onClose}
          >
            <CloseIcon />
          </Button>
        </div>
        <OpenerContext.Provider value={opener}>
          <WholeButtons>
            {small ? <div className="modal-body">{children}</div> : children}
          </WholeButtons>
        </OpenerContext.Provider>
      </section>
    </div>,
    document.body,
  );
}
