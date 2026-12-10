import { useState } from 'react';
import { Button } from '../renderer/ui/Button';

export function PageNote({ lookAt }: { lookAt?: string | undefined }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside className="page-note" aria-label="About this page">
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <circle cx="8" cy="8" r="6.3" />
        <path d="M8 7.2v4" />
        <path d="M8 4.8v.2" />
      </svg>
      <strong>Sample project.</strong>
      <span>Nothing is saved.</span>
      <span>To comment: the bubble at the top right.</span>
      {lookAt ? <span>Look at: {lookAt}</span> : null}
      <span className="page-note-gap" />
      <Button
        tone="quiet"
        className="page-note-close"
        aria-label="Close the note"
        data-tip="Close"
        onClick={() => {
          setOpen(false);
        }}
      >
        ×
      </Button>
    </aside>
  );
}
