import { useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type {
  FoundMedia,
  LocateInResult,
  MediaApi,
} from '../../../domain/bridge';
import type { Media, MediaId } from '../../../domain/definitions/media';
import { relinkMedia } from '../../../domain/edits';
import { shaderLayers, type Project } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { oneByFile, sameFile } from '../../../domain/same-file';
import { text } from '../../../domain/strings';
import { missingFonts, type FontLibrary } from '../../media/font-library';
import type { MediaRuntime } from '../../media/media-runtime';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { formatSize } from './MediaReview';
import { Hint } from '../../ui/Hint';
import { useFonts } from './use-fonts';
import { useHeldShaders, useShaderGuard } from '../shader-guard-room';

type Api = Pick<MediaApi, 'locateMedia' | 'locateIn' | 'relinkMedia'>;

export function differences(missing: Media, found: FoundMedia): string[] {
  return [
    ...(found.name === missing.name ? [] : [text('locate.differs.name')]),
    ...(found.byteSize === missing.byteSize
      ? []
      : [
          text('locate.differs.size', {
            found: formatSize(found.byteSize),
            name: missing.name,
            was: formatSize(missing.byteSize),
          }),
        ]),
  ];
}

async function relink(
  api: Api,
  store: ProjectStore,
  pairs: { media: Media; found: string }[],
): Promise<string | undefined> {
  const done = await api.relinkMedia(pairs);
  if (!done.ok) return done.reason;
  store.commit(relinkMedia(done.media));
  return undefined;
}

type Step =
  | { kind: 'idle' }
  | { kind: 'differs'; found: FoundMedia; what: string[] }
  | { kind: 'note'; words: string };

export function useLocate(
  item: Media | undefined,
  api: Api,
  store: ProjectStore,
) {
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const use = async (found: FoundMedia) => {
    if (!item) return;
    const reason = await relink(api, store, [{ media: item, found: found.id }]);
    setStep(
      reason === undefined
        ? { kind: 'idle' }
        : { kind: 'note', words: text('locate.failed', { reason }) },
    );
  };
  const start = async () => {
    if (!item) return;
    const answer = await api.locateMedia(item.kind);
    if (answer.kind === 'canceled') return;
    if (answer.kind === 'wrong-kind') {
      setStep({
        kind: 'note',
        words: text(`locate.wrong.${item.kind}`, { name: answer.name }),
      });
      return;
    }
    const what = differences(item, answer.found);
    if (what.length === 0) await use(answer.found);
    else setStep({ kind: 'differs', found: answer.found, what });
  };
  const block = (
    <LocateBlock
      step={step}
      onCancel={() => {
        setStep({ kind: 'idle' });
      }}
      onUse={(found) => {
        void use(found);
      }}
    />
  );
  return {
    start: () => {
      void start();
    },
    block,
  };
}

function LocateBlock({
  step,
  onCancel,
  onUse,
}: {
  step: Step;
  onCancel: () => void;
  onUse: (found: FoundMedia) => void;
}): ReactNode {
  if (step.kind === 'idle') return null;
  if (step.kind === 'note') {
    return (
      <p className="locate-block" role="alert">
        {step.words}
      </p>
    );
  }
  const [first = '', second] = step.what;
  const what =
    second === undefined ? first : text('locate.and', { first, second });
  return (
    <div className="locate-block" role="group" aria-label={step.found.name}>
      <p>
        <b>{step.found.name}</b> {text('locate.differs', { what })}
      </p>
      <div className="locate-actions">
        <Button onClick={onCancel}>{text('locate.cancel')}</Button>
        <Button
          tone="primary"
          onClick={() => {
            onUse(step.found);
          }}
        >
          {text('locate.use')}
        </Button>
      </div>
    </div>
  );
}

export function LocateButton({
  item,
  onLocate,
}: {
  item: Media;
  onLocate: () => void;
}) {
  return (
    <Button
      data-tip={text('locate.tip', { name: item.name })}
      onClick={onLocate}
    >
      {text('locate.button')}
    </Button>
  );
}

function listed(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return text('missing.and', {
    first: names.slice(0, -1).join(', '),
    last: names.at(-1) ?? '',
  });
}

export function usersOf(project: Project, id: MediaId): string[] {
  return project.scenes.flatMap((scene) =>
    scene.layers.flatMap((layer) => {
      const { source } = layer;
      if (
        (source.definitionId === 'media.image' ||
          source.definitionId === 'media.video' ||
          source.definitionId === 'media.sequence') &&
        source.parameters.media === id
      ) {
        return [layer.name];
      }
      if (source.definitionId !== 'media.playlist') return [];
      return source.parameters.entries.flatMap((entry, index) =>
        entry.media === id
          ? [
              text('missing.entry', {
                layer: layer.name,
                number: String(index + 1),
              }),
            ]
          : [],
      );
    }),
  );
}

function usersOfFile(project: Project, item: Media): string[] {
  return project.media
    .filter((entry) => entry.id === item.id || sameFile(entry, item))
    .flatMap((entry) => usersOf(project, entry.id));
}

export function useMissing(
  project: Project,
  runtime: Pick<MediaRuntime, 'missing'> | undefined,
): Media[] {
  const ids = useStore(
    runtime?.missing ?? NO_MISSING,
    (state: ReadonlySet<MediaId>) => state,
  );
  return project.media.filter((item) => ids.has(item.id));
}

const NONE_MISSING: ReadonlySet<MediaId> = new Set();
const NO_MISSING = {
  getState: () => NONE_MISSING,
  getInitialState: () => NONE_MISSING,
  subscribe: () => () => undefined,
};

function useMissingFonts(
  project: Project,
  library: FontLibrary | undefined,
): string[] {
  const asked = project.scenes.flatMap((scene) =>
    scene.layers.flatMap(({ source }) =>
      source.definitionId === 'generated.text' ? [source.parameters.font] : [],
    ),
  );
  const fonts = useFonts(
    library,
    asked.some((font) => font.from !== 'app'),
  );
  return missingFonts(asked, fonts);
}

function useHeldShaderLayers(
  project: Project,
): { id: string; where: string }[] {
  const layers = shaderLayers(project).map(({ scene, layer }) => ({
    id: layer.source.id,
    where: text('shader.held.where', { scene: scene.name, layer: layer.name }),
  }));
  const held = new Set(useHeldShaders(layers.map((layer) => layer.id)));
  return layers.filter((layer) => held.has(layer.id));
}

function missingTitle(files: number, fonts: number, shaders: number): string {
  const [key, count] =
    (
      [
        ['missing.title', files],
        ['missing.fonts.title', fonts],
      ] as const
    ).find(([, found]) => found > 0) ??
    (['shader.held.title', shaders] as const);
  return count === 1 ? text(`${key}.one`) : text(key, { count: String(count) });
}

function missingBody(
  key: 'missing.body' | 'missing.fonts.body' | 'shader.held.body',
  names: readonly string[],
) {
  if (names.length === 0) return null;
  const one = names.length === 1 ? (`${key}.one` as const) : key;
  return <p>{text(one, { names: listed(names) })}</p>;
}

function RunHeldAgain({
  shaders,
  primary,
}: {
  shaders: readonly { id: string }[];
  primary: boolean;
}) {
  const guard = useShaderGuard();
  if (shaders.length === 0) return null;
  return (
    <Button
      tone={primary ? 'primary' : 'normal'}
      onClick={() => {
        guard?.runAgain(shaders.map((shader) => shader.id));
      }}
    >
      {text('shader.runAgain')}
    </Button>
  );
}

export function MissingMediaLine({
  store,
  api,
  runtime,
}: {
  store: ProjectStore;
  api: Api;
  runtime:
    | (Pick<MediaRuntime, 'missing'> & Partial<Pick<MediaRuntime, 'fonts'>>)
    | undefined;
}) {
  const project = useStore(store, (state) => state.project);
  const missing = oneByFile(useMissing(project, runtime));
  const [dismissed, setDismissed] = useState(false);
  const [looked, setLooked] = useState<LocateInResult>();
  const lookIn = async () => {
    const files = missing.filter((item) => item.kind !== 'sequence');
    const answer = await api.locateIn(files);
    if (answer.kind === 'looked') setLooked(answer);
  };
  const fonts = useMissingFonts(project, runtime?.fonts);
  const shaders = useHeldShaderLayers(project);
  if (missing.length + fonts.length + shaders.length === 0) return null;
  const files = missing.map((item) => item.name);
  return (
    <>
      {!dismissed && (
        <aside
          className="missing-line"
          aria-labelledby="missing-title"
          role="alert"
        >
          <div className="missing-text">
            <h2 id="missing-title">
              {missingTitle(files.length, fonts.length, shaders.length)}
            </h2>
            {missingBody('missing.body', files)}
            {missingBody('missing.fonts.body', fonts)}
            {missingBody(
              'shader.held.body',
              shaders.map((shader) => shader.where),
            )}
          </div>
          <div className="missing-actions">
            <Button
              onClick={() => {
                setDismissed(true);
              }}
            >
              {text('missing.dismiss')}
            </Button>
            <RunHeldAgain shaders={shaders} primary={files.length === 0} />
            {files.length > 0 && (
              <Button
                tone="primary"
                onClick={() => {
                  void lookIn();
                }}
              >
                {text('missing.locate')}
              </Button>
            )}
          </div>
        </aside>
      )}
      {looked?.kind === 'looked' && (
        <LocateInDialog
          project={project}
          missing={missing}
          looked={looked}
          onAgain={() => {
            void lookIn();
          }}
          onClose={() => {
            setLooked(undefined);
          }}
          onRelink={async (pairs) => {
            const reason = await relink(api, store, pairs);
            if (reason === undefined) setLooked(undefined);
            return reason;
          }}
        />
      )}
    </>
  );
}

function ReviewLine({
  item,
  users,
  found,
  ticked,
  onTick,
}: {
  item: Media;
  users: string;
  found: FoundMedia | null;
  ticked: boolean;
  onTick: (on: boolean) => void;
}) {
  const same = found !== null && differences(item, found).length === 0;
  const result =
    found === null
      ? text('locateIn.none')
      : same
        ? text('locateIn.same')
        : text('locateIn.other', {
            name: found.name,
            size: formatSize(found.byteSize),
            was: formatSize(item.byteSize),
          });
  const look = found === null ? 'none' : same ? 'same' : 'other';
  return (
    <li className={`locate-line ${look}`}>
      <label>
        <input
          type="checkbox"
          checked={ticked}
          disabled={found === null}
          onChange={(event) => {
            onTick(event.target.checked);
          }}
        />
        <span className="locate-name">{item.name}</span>
      </label>
      <span className="locate-users">{users}</span>
      <span className="locate-result">{result}</span>
    </li>
  );
}

function foundIn(
  looked: Extract<LocateInResult, { kind: 'looked' }>,
  id: MediaId,
): FoundMedia | null {
  return looked.found.find((entry) => entry.media === id)?.found ?? null;
}

function sameAsMissing(
  missing: readonly Media[],
  looked: Extract<LocateInResult, { kind: 'looked' }>,
): ReadonlySet<MediaId> {
  return new Set(
    missing.flatMap((item) => {
      const found = foundIn(looked, item.id);
      return found && differences(item, found).length === 0 ? [item.id] : [];
    }),
  );
}

function LocateInDialog({
  project,
  missing,
  looked,
  onAgain,
  onClose,
  onRelink,
}: {
  project: Project;
  missing: readonly Media[];
  looked: Extract<LocateInResult, { kind: 'looked' }>;
  onAgain: () => void;
  onClose: () => void;
  onRelink: (
    pairs: { media: Media; found: string }[],
  ) => Promise<string | undefined>;
}) {
  const foundOf = (id: MediaId) => foundIn(looked, id);
  const [ticks, setTicks] = useState(() => sameAsMissing(missing, looked));
  const [problem, setProblem] = useState<string>();
  const pairs = missing.flatMap((item) => {
    const found = foundOf(item.id);
    return found && ticks.has(item.id)
      ? [{ media: item, found: found.id }]
      : [];
  });
  return (
    <Dialog
      title={text('locateIn.title')}
      subtitle={text('locateIn.subtitle', { folder: looked.folderName })}
      className="locate-dialog"
      onClose={onClose}
    >
      <div className="modal-body">
        <ul className="locate-lines rows-tight">
          {missing.map((item) => (
            <ReviewLine
              key={item.id}
              item={item}
              users={usersOfFile(project, item).join(', ')}
              found={foundOf(item.id)}
              ticked={ticks.has(item.id)}
              onTick={(on) => {
                const next = new Set(ticks);
                if (on) next.add(item.id);
                else next.delete(item.id);
                setTicks(next);
              }}
            />
          ))}
        </ul>
        <Hint>{text('locateIn.note')}</Hint>
        {problem !== undefined && (
          <p className="field-problem" role="alert">
            {problem}
          </p>
        )}
        <div className="dialog-actions">
          <Button className="locate-again" onClick={onAgain}>
            {text('locateIn.again')}
          </Button>
          <Button onClick={onClose}>{text('locateIn.cancel')}</Button>
          <Button
            tone="primary"
            aria-disabled={pairs.length === 0}
            onClick={() => {
              if (pairs.length === 0) return;
              void onRelink(pairs).then(setProblem);
            }}
          >
            {pairs.length === 1
              ? text('locateIn.relink.one')
              : text('locateIn.relink', { count: String(pairs.length) })}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
