import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button } from './Button';
import {
  ALL_GROUPS,
  apartGroups,
  cardsOfGroup,
  groupCounts,
  matchingCards,
  type PickerCard,
  type PickerGroup,
} from './card-search';
import { GoIcon, SearchIcon } from './icons';
import { moveFocus } from './roving';

export interface CardPickerText {
  search: string;
  placeholder: string;
  groups: string;
  all: string;
  none: (query: string) => string;
  clear: string;
  foot: string;
  enter: string;
  escape: string;
}

export interface CardPreview {
  onShow: (id: string | undefined) => void;
  side: (card: PickerCard | undefined) => ReactNode;
}

export interface CardPickerProps {
  cards: readonly PickerCard[];
  groups: readonly PickerGroup[];
  text: CardPickerText;
  art?: boolean;
  current?: string | undefined;
  artOf?: ((card: PickerCard) => ReactNode) | undefined;
  preview?: CardPreview | undefined;
  tools?: ReactNode;
  below?: ((card: PickerCard, room: BelowRoom) => ReactNode) | undefined;
  onChoose: (id: string) => void;
}

export interface BelowRoom {
  query: string;
  point: (shown: PickerCard) => void;
  open: (id: string) => void;
}

export function CardLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button tone="quiet" className="card-link" onClick={onClick}>
      {children}
      <GoIcon />
    </Button>
  );
}

function CardArt({ card, drawn }: { card: PickerCard; drawn: ReactNode }) {
  if (drawn !== undefined)
    return (
      <span className="card-art" aria-hidden="true">
        {drawn}
      </span>
    );
  return card.picture === undefined ? (
    <span className={`card-art art-${card.group}`} aria-hidden="true" />
  ) : (
    <span
      className="card-art"
      style={{ background: card.picture }}
      aria-hidden="true"
    />
  );
}

function Card({
  card,
  group,
  art,
  current,
  drawn,
  first,
  onChoose,
  onShow,
}: {
  card: PickerCard;
  group: string | undefined;
  art: boolean;
  drawn: ReactNode;
  current: boolean;
  first: boolean;
  onChoose: () => void;
  onShow: () => void;
}) {
  const id = useId();
  return (
    <button
      type="button"
      className="btn card"
      aria-current={current ? 'true' : undefined}
      aria-disabled={card.off === true ? true : undefined}
      aria-labelledby={`${id}-name`}
      aria-describedby={
        card.badge === undefined ? `${id}-about` : `${id}-about ${id}-badge`
      }
      onClick={onChoose}
      onMouseEnter={onShow}
      onFocus={onShow}
    >
      {art && <CardArt card={card} drawn={drawn} />}
      <span className="card-head">
        <span className="card-name" id={`${id}-name`}>
          {card.name}
        </span>
        <span className="card-group">{group}</span>
      </span>
      <span className="card-about" id={`${id}-about`}>
        {card.about}
      </span>
      {card.badge !== undefined && (
        <span className="card-badge" id={`${id}-badge`}>
          {card.badge}
        </span>
      )}
      {first && card.off !== true && (
        <span className="keycap card-enter" aria-hidden="true">
          ↵
        </span>
      )}
    </button>
  );
}

function NoMatch({
  query,
  text,
  onClear,
}: {
  query: string;
  text: CardPickerText;
  onClear: () => void;
}) {
  return (
    <div className="card-none">
      <p role="status">{text.none(query)}</p>
      {query !== '' && <Button onClick={onClear}>{text.clear}</Button>}
    </div>
  );
}

function searchKey(
  event: KeyboardEvent,
  first: PickerCard | undefined,
  grid: HTMLElement | null,
  onChoose: (id: string) => void,
): void {
  if (event.key === 'Enter' && first && first.off !== true) {
    event.preventDefault();
    onChoose(first.id);
  }
  if (event.key !== 'ArrowDown') return;
  event.preventDefault();
  grid?.querySelector<HTMLElement>('.card')?.focus();
}

function useShownCard(
  shown: readonly PickerCard[],
  preview: CardPreview | undefined,
  filter: string,
) {
  const [pointed, setPointed] = useState<{
    card: PickerCard;
    filter: string;
  }>();
  const card = pointed?.filter === filter ? pointed.card : shown[0];
  const onShow = preview?.onShow;
  const id = card?.id;
  useEffect(() => {
    onShow?.(id);
  }, [onShow, id]);
  const point = (shown: PickerCard) => {
    setPointed({ card: shown, filter });
  };
  return { card, point };
}

function SearchRow({
  label,
  tools,
  children,
}: {
  label: ReactNode;
  tools: ReactNode;
  children: ReactNode;
}) {
  const field = (
    <div className="card-search">
      {label}
      <SearchIcon />
      {children}
    </div>
  );
  if (tools === undefined) return field;
  return (
    <div className="card-tools">
      {field}
      {tools}
    </div>
  );
}

function Cell({ card, under }: { card: ReactNode; under: ReactNode }) {
  if (under === undefined || under === null || under === false) return card;
  return (
    <div className="card-cell">
      {card}
      {under}
    </div>
  );
}

function CardCells({
  shown,
  names,
  look,
  below,
  room,
  onChoose,
}: {
  shown: readonly PickerCard[];
  names: ReadonlyMap<string, string>;
  look: Pick<CardPickerProps, 'art' | 'artOf' | 'current'>;
  below: CardPickerProps['below'];
  room: BelowRoom;
  onChoose: (id: string) => void;
}) {
  return shown.map((card, index) => (
    <Cell
      key={card.id}
      under={below?.(card, room)}
      card={
        <Card
          card={card}
          group={names.get(card.group)}
          art={look.art ?? true}
          drawn={look.artOf?.(card)}
          current={card.id === look.current}
          first={index === 0}
          onChoose={() => {
            if (card.off !== true) onChoose(card.id);
          }}
          onShow={() => {
            room.point(card);
          }}
        />
      }
    />
  ));
}

export function CardPicker({
  cards,
  groups,
  text,
  art = true,
  current,
  artOf,
  preview,
  tools,
  below,
  onChoose,
}: CardPickerProps) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(ALL_GROUPS);
  const search = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const searchId = useId();
  useEffect(() => {
    search.current?.focus();
  }, []);

  const found = matchingCards(cards, groups, query);
  const apart = apartGroups(groups, query);
  const shown = cardsOfGroup(found, group, apart);
  const counts = groupCounts(found, groups, apart);
  const showing = useShownCard(shown, preview, JSON.stringify([group, query]));
  const names = new Map([
    [ALL_GROUPS, text.all],
    ...groups.map(({ id, name }): [string, string] => [id, name]),
  ]);
  const clear = () => {
    setQuery('');
    search.current?.focus();
  };

  return (
    <div
      className="card-picker"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || query === '') return;
        event.preventDefault();
        event.stopPropagation();
        clear();
      }}
    >
      <SearchRow
        tools={tools}
        label={
          <label htmlFor={searchId} className="visually-hidden">
            {text.search}
          </label>
        }
      >
        <input
          id={searchId}
          ref={search}
          type="text"
          placeholder={text.placeholder}
          value={query}
          data-uncommitted=""
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            searchKey(event, shown[0], grid.current, onChoose);
          }}
        />
      </SearchRow>
      <div className="card-body">
        <div className="card-side">
          <nav className="card-groups" aria-label={text.groups}>
            {counts.map(({ id, count }) => (
              <Button
                key={id}
                tone="quiet"
                aria-pressed={group === id}
                onClick={() => {
                  setGroup(id);
                }}
              >
                <span>{names.get(id)}</span>
                <span className="card-count">{count}</span>
              </Button>
            ))}
          </nav>
          {preview?.side(showing.card)}
        </div>
        <div
          className="card-grid"
          ref={grid}
          onKeyDown={(event) => {
            if (moveFocus(event, '.card')) event.preventDefault();
          }}
        >
          {shown.length === 0 && (
            <NoMatch query={query} text={text} onClear={clear} />
          )}
          <CardCells
            shown={shown}
            names={names}
            look={{ art, artOf, current }}
            below={below}
            room={{
              query,
              point: showing.point,
              open: (id) => {
                setGroup(id);
                search.current?.focus();
              },
            }}
            onChoose={onChoose}
          />
        </div>
      </div>
      <div className="card-foot">
        <span>{text.foot}</span>
        <span className="card-keys">
          <span className="keycap" aria-hidden="true">
            ↵
          </span>
          <span>{text.enter}</span>
          <span className="keycap" aria-hidden="true">
            Esc
          </span>
          <span>{text.escape}</span>
        </span>
      </div>
    </div>
  );
}
