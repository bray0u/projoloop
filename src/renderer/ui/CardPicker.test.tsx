import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { realClick } from '../test-kit';
import { CardPicker } from './CardPicker';
import { Dialog } from './Dialog';

const groups = [
  { id: 'color', name: 'Color' },
  { id: 'time', name: 'Time' },
];
const cards = [
  {
    id: 'adjust',
    name: 'Color adjustment',
    group: 'color',
    about: 'Brightness, contrast, saturation, gamma',
  },
  {
    id: 'trails',
    name: 'Trails',
    group: 'time',
    about: 'Moving things leave a fading tail',
    badge: 'Keeps frames',
  },
  {
    id: 'echo',
    name: 'Echo',
    group: 'time',
    about: 'Repeats the picture a few frames late',
  },
];
const words = {
  search: 'Search effects',
  placeholder: 'Search…',
  groups: 'Effect families',
  all: 'All',
  none: (query: string) => `No effect matches “${query}”.`,
  clear: 'Clear search',
  foot: 'Effects run in order.',
  enter: 'adds the first effect',
  escape: 'closes',
};

function setup(current?: string) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  render(
    <Dialog title="Add effect" className="x" onClose={onClose}>
      <CardPicker
        cards={cards}
        groups={groups}
        text={words}
        current={current}
        onChoose={onChoose}
      />
    </Dialog>,
  );
  return { onChoose, onClose };
}
const search = () => screen.getByRole('textbox', { name: 'Search effects' });
const type = (value: string) => {
  fireEvent.change(search(), { target: { value } });
};
const shown = () =>
  [...document.querySelectorAll('.card-name')].map((name) => name.textContent);
const card = (name: string) => screen.getByRole('button', { name });
const families = () =>
  within(screen.getByRole('navigation', { name: 'Effect families' }))
    .getAllByRole('button')
    .map((button) => button.textContent);

describe('CardPicker', () => {
  it('leaves the pictures out when asked', () => {
    render(
      <CardPicker
        art={false}
        cards={cards}
        groups={groups}
        text={words}
        onChoose={vi.fn()}
      />,
    );
    expect(document.querySelector('.card-art')).toBeNull();
    expect(card('Trails')).toHaveAccessibleDescription(
      'Moving things leave a fading tail Keeps frames',
    );
  });

  it('starts in the search field, with every card and the counts', () => {
    setup();
    expect(search()).toHaveFocus();
    expect(search()).toHaveAttribute('placeholder', 'Search…');
    expect(search()).toHaveAttribute('data-uncommitted', '');
    expect(shown()).toEqual(['Color adjustment', 'Trails', 'Echo']);
    expect(families()).toEqual(['All3', 'Color1', 'Time2']);
    expect(screen.getByRole('button', { name: 'All 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Effects run in order.')).toBeVisible();
    expect(screen.getByText('adds the first effect')).toBeVisible();
    expect(screen.getByText('closes')).toBeVisible();
  });

  it('names a card by its name alone, and describes it by its line and note', () => {
    setup();
    expect(card('Trails')).toHaveAccessibleDescription(
      'Moving things leave a fading tail Keeps frames',
    );
    expect(card('Echo')).toHaveAccessibleDescription(
      'Repeats the picture a few frames late',
    );
    expect(card('Trails').querySelector('.card-badge')).toHaveTextContent(
      'Keeps frames',
    );
    expect(card('Echo').querySelector('.card-badge')).toBeNull();
    expect(card('Trails').querySelector('.card-group')).toHaveTextContent(
      'Time',
    );
    expect(card('Trails').querySelector('.card-art')).toHaveClass('art-time');
  });

  it('shows the Enter key on the first card only, outside its name', () => {
    setup();
    const key = card('Color adjustment').querySelector('.card-enter');
    expect(key).toHaveTextContent('↵');
    expect(key).toHaveAttribute('aria-hidden', 'true');
    expect(document.querySelectorAll('.card-grid .card-enter')).toHaveLength(1);
    expect(card('Color adjustment')).toHaveAccessibleName('Color adjustment');
  });

  it('filters as it is typed in; the counts follow', () => {
    setup();
    type('tail');
    expect(shown()).toEqual(['Trails']);
    expect(families()).toEqual(['All1', 'Color0', 'Time1']);
    expect(card('Trails').querySelector('.card-enter')).not.toBeNull();
  });

  it('shows one family; another family with no match says so', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Time 2' }));
    expect(shown()).toEqual(['Trails', 'Echo']);
    expect(screen.getByRole('button', { name: 'Time 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'All 3' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    type('gamma');
    expect(shown()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent(
      'No effect matches “gamma”.',
    );
  });

  it('says when nothing matches, and Clear search brings every card back', () => {
    setup();
    expect(screen.queryByRole('status')).toBeNull();
    type('blur');
    expect(screen.getByRole('status')).toHaveTextContent(
      'No effect matches “blur”.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search()).toHaveValue('');
    expect(search()).toHaveFocus();
    expect(shown()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('adds the pressed card', () => {
    const { onChoose } = setup();
    fireEvent.click(card('Echo'));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('echo');
  });

  it('shows no Enter key on a first card that is off, and Enter adds nothing', () => {
    const onChoose = vi.fn();
    const [first, ...rest] = cards;
    render(
      <CardPicker
        cards={[{ ...first!, off: true }, ...rest]}
        groups={groups}
        text={words}
        onChoose={onChoose}
      />,
    );
    expect(document.querySelectorAll('.card-enter')).toHaveLength(0);
    expect(fireEvent.keyDown(search(), { key: 'Enter' })).toBe(true);
    fireEvent.click(card('Color adjustment'));
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(card('Trails'));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('trails');
  });

  it('Enter in the search field adds the first card shown, or nothing', () => {
    const { onChoose } = setup();
    type('time');
    expect(fireEvent.keyDown(search(), { key: 'Enter' })).toBe(false);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('trails');
    type('blur');
    expect(fireEvent.keyDown(search(), { key: 'Enter' })).toBe(true);
    fireEvent.keyDown(search(), { key: 'a' });
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it('Down goes into the cards; the arrows, Home, and End move between them', () => {
    setup();
    expect(fireEvent.keyDown(search(), { key: 'ArrowDown' })).toBe(false);
    expect(card('Color adjustment')).toHaveFocus();
    expect(
      fireEvent.keyDown(card('Color adjustment'), { key: 'ArrowRight' }),
    ).toBe(false);
    expect(card('Trails')).toHaveFocus();
    fireEvent.keyDown(card('Trails'), { key: 'End' });
    expect(card('Echo')).toHaveFocus();
    fireEvent.keyDown(card('Echo'), { key: 'Home' });
    expect(card('Color adjustment')).toHaveFocus();
    expect(fireEvent.keyDown(card('Color adjustment'), { key: 'a' })).toBe(
      true,
    );
    expect(fireEvent.keyDown(search(), { key: 'a' })).toBe(true);
  });

  it('Escape clears a search first, then closes', () => {
    const { onClose } = setup();
    type('tail');
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(search()).toHaveValue('');
    expect(search()).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    type('tail');
    fireEvent.keyDown(search(), { key: 'a' });
    expect(search()).toHaveValue('tail');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('marks the current card, and only it', () => {
    setup('trails');
    expect(card('Trails')).toHaveAttribute('aria-current', 'true');
    expect(card('Echo')).not.toHaveAttribute('aria-current');
  });
});

describe('CardPicker preview', () => {
  function withPreview() {
    const onShow = vi.fn();
    render(
      <Dialog title="Add effect" className="x" onClose={vi.fn()}>
        <CardPicker
          cards={cards}
          groups={groups}
          text={words}
          preview={{
            onShow,
            side: (shown) => <output aria-label="Shown">{shown?.name}</output>,
          }}
          onChoose={vi.fn()}
        />
      </Dialog>,
    );
    return {
      onShow,
      shown: () => screen.getByRole('status', { name: 'Shown' }),
    };
  }

  it('shows the first card, then the last one pointed at, kept when the pointer leaves', () => {
    const { onShow, shown } = withPreview();
    expect(shown()).toHaveTextContent('Color adjustment');
    expect(onShow).toHaveBeenLastCalledWith('adjust');
    fireEvent.mouseEnter(card('Trails'));
    expect(shown()).toHaveTextContent('Trails');
    expect(onShow).toHaveBeenLastCalledWith('trails');
    fireEvent.mouseLeave(card('Trails'));
    expect(shown()).toHaveTextContent('Trails');
  });

  it('shows the card the keyboard reaches, like the pointer', () => {
    const { shown } = withPreview();
    fireEvent.focus(card('Echo'));
    expect(shown()).toHaveTextContent('Echo');
    fireEvent.mouseEnter(card('Trails'));
    expect(shown()).toHaveTextContent('Trails');
    fireEvent.focus(card('Echo'));
    expect(shown()).toHaveTextContent('Echo');
  });

  it('shows what Enter would add while a search is typed, and tells each change once', () => {
    const { onShow, shown } = withPreview();
    type('tail');
    expect(shown()).toHaveTextContent('Trails');
    type('nothing like it');
    expect(shown()).toBeEmptyDOMElement();
    expect(onShow).toHaveBeenLastCalledWith(undefined);
    expect(onShow.mock.calls).toEqual([['adjust'], ['trails'], [undefined]]);
  });

  it('has no preview unless asked', () => {
    setup();
    expect(screen.queryByRole('status', { name: 'Shown' })).toBeNull();
  });
});

describe('CardPicker preview while typing', () => {
  it('leaves a card hovered before the search to the card Enter adds', () => {
    render(
      <Dialog title="Add effect" className="x" onClose={vi.fn()}>
        <CardPicker
          cards={cards}
          groups={groups}
          text={words}
          preview={{
            onShow: vi.fn(),
            side: (shown) => <output aria-label="Shown">{shown?.name}</output>,
          }}
          onChoose={vi.fn()}
        />
      </Dialog>,
    );
    const shown = () => screen.getByRole('status', { name: 'Shown' });
    fireEvent.mouseEnter(card('Echo'));
    expect(shown()).toHaveTextContent('Echo');
    type('e');
    expect(shown()).toHaveTextContent('Color adjustment');
    fireEvent.mouseEnter(card('Echo'));
    expect(shown()).toHaveTextContent('Echo');
    fireEvent.click(screen.getByRole('button', { name: /^Time/ }));
    expect(shown()).toHaveTextContent('Trails');
  });
});

describe('CardPicker tools and what goes under a card', () => {
  it('puts tools beside the search, and a card’s extras under it; one pointed at shows in the preview', () => {
    render(
      <Dialog title="Add effect" className="x" onClose={vi.fn()}>
        <CardPicker
          cards={cards}
          groups={groups}
          text={words}
          tools={<button type="button">Show presets</button>}
          below={(card, room) =>
            card.id === 'trails' && (
              <button
                type="button"
                onMouseEnter={() => {
                  room.point({ ...card, id: 'long', name: 'Long Trails' });
                }}
              >
                Long Trails {room.query}
              </button>
            )
          }
          preview={{
            onShow: vi.fn(),
            side: (shown) => <output aria-label="Shown">{shown?.name}</output>,
          }}
          onChoose={vi.fn()}
        />
      </Dialog>,
    );
    const tools = screen.getByRole('button', { name: 'Show presets' });
    expect(tools.parentElement).toHaveClass('card-tools');
    const extra = screen.getByRole('button', { name: /^Long Trails/ });
    expect(extra.parentElement).toHaveClass('card-cell');
    expect(extra.parentElement).toContainElement(card('Trails'));
    expect(card('Echo').parentElement).not.toHaveClass('card-cell');
    fireEvent.mouseEnter(extra);
    expect(screen.getByRole('status', { name: 'Shown' })).toHaveTextContent(
      'Long Trails',
    );
    type('trail');
    expect(
      screen.getByRole('button', { name: /^Long Trails/ }),
    ).toHaveTextContent('Long Trails trail');
  });
});

describe('CardPicker group kept apart', () => {
  it('leaves its cards out of All until a search, and a link under a card opens it', () => {
    render(
      <Dialog title="Add layer" className="x" onClose={vi.fn()}>
        <CardPicker
          cards={[
            ...cards,
            {
              id: 'mine',
              name: 'Neon grid',
              group: 'saved',
              about: 'Shadertoy style',
            },
          ]}
          groups={[...groups, { id: 'saved', name: 'Saved', apart: true }]}
          text={words}
          below={(card, room) =>
            card.id === 'echo' && (
              <button
                type="button"
                onClick={() => {
                  room.open('saved');
                }}
              >
                1 saved
              </button>
            )
          }
          onChoose={vi.fn()}
        />
      </Dialog>,
    );
    expect(shown()).toEqual(['Color adjustment', 'Trails', 'Echo']);
    expect(families()).toEqual(['All3', 'Color1', 'Time2', 'Saved1']);
    type('neon');
    expect(shown()).toEqual(['Neon grid']);
    expect(families()).toEqual(['All1', 'Color0', 'Time0', 'Saved1']);
    type('');
    const link = screen.getByRole('button', { name: '1 saved' });
    realClick(link);
    expect(shown()).toEqual(['Neon grid']);
    expect(search()).toHaveFocus();
    expect(screen.getByRole('button', { name: /^Saved/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
