import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { it } from 'vitest';

function Counter() {
  const [presses, setPresses] = useState(0);
  return (
    <button
      type="button"
      onClick={() => {
        setPresses(presses + 1);
      }}
    >
      Pressed {presses}
    </button>
  );
}

function Heard() {
  const [heard, setHeard] = useState(0);
  useEffect(() => {
    const hear = () => {
      setHeard((count) => count + 1);
    };
    document.addEventListener('keydown', hear);
    window.addEventListener('resize', hear);
    return () => {
      document.removeEventListener('keydown', hear);
      window.removeEventListener('resize', hear);
    };
  }, []);
  return (
    <div
      onClick={() => {
        setHeard(heard + 1);
      }}
    >
      Heard {heard}
    </div>
  );
}

it('presses a button', () => {
  render(<Counter />);
  fireEvent.click(screen.getByRole('button'));
});

it('hears a plain element, the document and the window', () => {
  render(<Heard />);
  fireEvent.click(screen.getByText('Heard 0'));
  fireEvent.keyDown(document, { key: 'a' });
  fireEvent(window, new Event('resize'));
});

it('sends an event before anything renders', () => {
  fireEvent.click(document.body);
});
