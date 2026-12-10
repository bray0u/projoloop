import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import {
  openedWhen,
  type RecentCard,
  type StoppedProject,
} from '../../domain/start';
import { text } from '../../domain/strings';
import type { AppController } from './app-controller';
import {
  PAGE_URLS,
  PICTURE_TYPE,
  type PictureUrls,
} from '../pictures/scene-pictures';
import { openThenRefresh, type StartStore } from './start-store';
import { Button } from '../ui/Button';
import { RegionHeading } from '../ui/RegionHeading';

export function commandKey(userAgent = navigator.userAgent): string {
  return userAgent.includes('Mac') ? '⌘' : 'Ctrl';
}

function Keycaps({ letter }: { letter: string }) {
  return (
    <span className="keycaps" aria-hidden="true">
      <span className="keycap">{commandKey()}</span>
      <span className="keycap">{letter}</span>
    </span>
  );
}

function openRecent(
  controller: AppController,
  start: StartStore,
  folder: string,
): Promise<void> {
  return openThenRefresh(
    start,
    (chosen) => controller.openRecent(chosen),
    folder,
  );
}

export function whenText(openedAt: string, now: Date): string {
  const when = openedWhen(openedAt, now);
  return when.kind === 'date' ? when.date : text(`start.when.${when.kind}`);
}

function usePictureUrl(
  picture: Uint8Array | null,
  urls: PictureUrls,
): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!picture) return undefined;
    const made = urls.make(
      new Blob([picture as BlobPart], { type: PICTURE_TYPE }),
    );
    setUrl(made);
    return () => {
      urls.free(made);
      setUrl(undefined);
    };
  }, [picture, urls]);
  return url;
}

function CardPicture({ name, url }: { name: string; url: string | undefined }) {
  return (
    <span className="recent-picture" aria-hidden="true">
      {url === undefined ? (
        <span className="recent-initial">{name.slice(0, 1).toUpperCase()}</span>
      ) : (
        <img src={url} alt="" />
      )}
    </span>
  );
}

function RecentProject({
  card,
  urls,
  onOpen,
  onLocate,
  onRemove,
}: {
  card: RecentCard;
  urls: PictureUrls;
  onOpen: () => void;
  onLocate: () => void;
  onRemove: () => void;
}) {
  const url = usePictureUrl(card.picture, urls);
  const { name } = card;
  const line = (
    <>
      <span className="recent-line">
        <span className="recent-name" data-tip={name}>
          {name}
        </span>
        <span className="recent-when">
          {whenText(card.openedAt, new Date())}
        </span>
      </span>
      <span className="recent-folder">{card.folder}</span>
    </>
  );
  if (!card.missing) {
    return (
      <li>
        <button
          type="button"
          className="recent-card"
          aria-label={text('start.recent.open.label', { name })}
          onClick={onOpen}
        >
          <CardPicture name={name} url={url} />
          <span className="recent-body">{line}</span>
        </button>
      </li>
    );
  }
  return (
    <li className="recent-card missing">
      <CardPicture name={name} url={url} />
      <div className="recent-body">
        {line}
        <div className="recent-actions">
          <span className="recent-missing">{text('start.recent.missing')}</span>
          <Button
            aria-label={text('start.recent.locate.label', { name })}
            onClick={onLocate}
          >
            {text('start.recent.locate')}
          </Button>
          <Button
            aria-label={text('start.recent.remove.label', { name })}
            onClick={onRemove}
          >
            {text('start.recent.remove')}
          </Button>
        </div>
      </div>
    </li>
  );
}

function StoppedBanner({
  stopped,
  onReopen,
  onDismiss,
}: {
  stopped: StoppedProject;
  onReopen: () => void;
  onDismiss: () => void;
}) {
  const { name } = stopped;
  return (
    <section className="start-stopped" aria-label={text('start.stopped')}>
      <div className="start-stopped-text">
        <h2>{text('start.stopped.title', { name })}</h2>
        <p>{text('start.stopped.about')}</p>
      </div>
      <div className="start-stopped-actions">
        <Button onClick={onDismiss}>{text('start.stopped.dismiss')}</Button>
        <Button tone="primary" onClick={onReopen}>
          {text('start.stopped.reopen', { name })}
        </Button>
      </div>
    </section>
  );
}

function RecentProjects({
  recents,
  controller,
  start,
  urls,
}: {
  recents: readonly RecentCard[];
  controller: AppController;
  start: StartStore;
  urls: PictureUrls;
}) {
  const [said, setSaid] = useState<string>();
  const note =
    said ??
    text(recents.length === 0 ? 'start.recents.none' : 'start.recents.note');
  return (
    <section className="start-recents" aria-label={text('start.recents')}>
      <RegionHeading level={2}>{text('start.recents')}</RegionHeading>
      <ul className="recent-cards">
        {recents.map((card) => (
          <RecentProject
            key={card.folder}
            card={card}
            urls={urls}
            onOpen={() => {
              void openRecent(controller, start, card.folder);
            }}
            onLocate={() => {
              void start.locate(card.folder).then((result) => {
                setSaid(
                  result === 'different'
                    ? text('start.recent.different', { name: card.name })
                    : undefined,
                );
              });
            }}
            onRemove={() => {
              setSaid(text('start.recent.removed', { name: card.name }));
              void start.remove(card.folder);
            }}
          />
        ))}
      </ul>
      <p className="start-recents-note" role="status">
        {note}
      </p>
    </section>
  );
}

export function StartScreen({
  controller,
  start,
  onSettings,
  urls = PAGE_URLS,
}: {
  controller: AppController;
  start: StartStore;
  onSettings: () => void;
  urls?: PictureUrls;
}) {
  const state = useStore(start, (view) => view.state);
  useEffect(() => {
    void start.refresh();
  }, [start]);
  return (
    <main className="start">
      <div className="start-top">
        <Button onClick={onSettings}>{text('start.settings')}</Button>
      </div>
      <div className="start-column">
        <div className="start-identity">
          <div>
            <h1>{text('app.name')}</h1>
            <p className="start-tagline">{text('start.tagline')}</p>
          </div>
          <div className="start-actions">
            <Button
              tone="primary"
              size="large"
              onClick={() => {
                void controller.run('new');
              }}
            >
              {text('start.new')}
              <Keycaps letter="N" />
            </Button>
            <Button
              size="large"
              onClick={() => {
                void controller.run('open');
              }}
            >
              {text('start.open')}
              <Keycaps letter="O" />
            </Button>
          </div>
        </div>
        {state?.stopped && (
          <StoppedBanner
            stopped={state.stopped}
            onReopen={() => {
              void openRecent(controller, start, state.stopped?.folder ?? '');
            }}
            onDismiss={() => {
              start.dismissStopped();
            }}
          />
        )}
        <RecentProjects
          recents={state?.recents ?? []}
          controller={controller}
          start={start}
          urls={urls}
        />
      </div>
      <aside className="notice" aria-labelledby="notice-title">
        <h2 id="notice-title">{text('start.notice.title')}</h2>
        <p>{text('start.notice')}</p>
      </aside>
    </main>
  );
}
