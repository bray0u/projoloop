import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import { THEMES } from '../../domain/theme';
import { themeOf, type ThemeStore } from './theme-store';
import { Button } from '../ui/Button';
import { pressed } from '../ui/binds';
import { ChoiceCards } from '../ui/ChoiceCards';

export function ThemeSample() {
  return (
    <span className="btn recessed recess-lone">
      <span className="btn-face">{text('theme.popup.sample')}</span>
    </span>
  );
}

export function useThemeAsked(theme: ThemeStore): boolean {
  return useStore(theme, (view) => view.state?.choice === null);
}

export function ThemePopup({ theme }: { theme: ThemeStore }) {
  const state = useStore(theme, (view) => view.state);
  const highlighted = useStore(theme, themeOf);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (pressed(event, 'standard.cancel')) theme.confirm();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [theme]);
  if (!state) return null;
  return (
    <div className="scrim">
      <div
        className="dialog theme-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-popup-title"
        aria-describedby="theme-popup-note"
      >
        <h2 id="theme-popup-title" className="dialog-title">
          {text('theme.popup.title')}
        </h2>
        <p id="theme-popup-note" className="theme-popup-note">
          {text(`theme.popup.note.${state.system}`)}
        </p>
        <ChoiceCards
          name="theme"
          labelledBy="theme-popup-title"
          choices={THEMES}
          chosen={highlighted}
          chosenRef={first}
          onChoose={(option) => {
            theme.pick(option);
          }}
          card={(option) => ({
            sampleClass: `theme-sample-${option}`,
            sample: <ThemeSample />,
            name: text(`theme.${option}`),
            about: text(`theme.${option}.about`),
          })}
        />
        <div className="theme-popup-actions">
          <span>{text('theme.popup.later')}</span>
          <Button
            tone="primary"
            onClick={() => {
              theme.confirm();
            }}
          >
            {text('theme.popup.continue')}
          </Button>
        </div>
      </div>
    </div>
  );
}
