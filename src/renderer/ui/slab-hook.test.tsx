import { render } from '@testing-library/react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { useSlab } from './slab';

const PART_HEIGHT_PX = 40;

function Slab({ shown, columns }: { shown: boolean; columns: number }) {
  const slab = useSlab<HTMLDivElement>(4);
  if (!shown) return <p>No slab yet.</p>;
  return (
    <div ref={slab.ref}>
      {[0, 1, 2, 3].map((index) => (
        <span
          key={index}
          className={slab.edges(index)}
          data-top={Math.floor(index / columns) * PART_HEIGHT_PX}
        />
      ))}
    </div>
  );
}

describe('a slab that appears after the first render', () => {
  it('is measured when it appears: its parts take the edges of the measured columns', () => {
    const top = vi
      .spyOn(HTMLElement.prototype, 'offsetTop', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return Number(this.dataset['top'] ?? 0);
      });
    onTestFinished(() => {
      top.mockRestore();
    });
    const view = render(<Slab shown={false} columns={2} />);
    view.rerender(<Slab shown columns={2} />);
    const parts = [...view.container.querySelectorAll('span')];
    expect(parts.map((part) => part.className)).toEqual([
      'edge-t edge-l',
      'edge-t edge-r',
      'edge-b edge-l',
      'edge-r edge-b',
    ]);
  });
});
