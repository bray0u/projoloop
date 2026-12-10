import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageNote } from './PageNote';

describe('the page’s note line', () => {
  it('says what the page is and how to comment', () => {
    render(<PageNote />);
    const note = screen.getByRole('complementary', {
      name: 'About this page',
    });
    expect(note).toHaveTextContent(
      'Sample project.Nothing is saved.To comment: the bubble at the top right.×',
    );
    expect(note).not.toHaveTextContent('Look at');
  });

  it('names what to look at when the publish gave it', () => {
    render(<PageNote lookAt="the Layers panel." />);
    expect(screen.getByText('Look at: the Layers panel.')).toBeVisible();
  });

  it('is gone after Close', () => {
    render(<PageNote lookAt="" />);
    expect(screen.queryByText(/Look at/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close the note' }));
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});
