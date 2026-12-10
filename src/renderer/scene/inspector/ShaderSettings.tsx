import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import {
  BUFFER_IDS,
  CHANNEL_FILTERS,
  CHANNEL_WRAPS,
  channelFor,
  defaultShaderParameters,
  NO_CHANNEL,
  NOISE_IDS,
  SHADER_DETAILS,
  SHADER_SPEED_RANGE,
  type ChannelPick,
  type BufferId,
  type ChannelFrom,
  type ShaderBoxes,
  type ShaderBoxId,
  type ShaderParameters,
} from '../../../domain/definitions/shader';
import { setShaderParameter } from '../../../domain/edits';
import { applyShaderCode, showShaderDraft } from '../../../domain/shader-edits';
import type { Project, Source } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import {
  BUFFER_STARTER,
  boxChannels,
  channelNames,
  boxCode,
  boxIds,
  canAddBuffer,
  lastBuffer,
  roomFor,
  sameBoxes,
  severalBoxes,
  shownChannels,
  withBoxCode,
  withBuffer,
  withChannel,
  withoutLastBuffer,
} from '../../../domain/shader-box-edits';
import {
  channelSourceName,
  passProblems,
  readShader,
  skippedBuffers,
  type ShaderProblem,
  type ShaderReading,
} from '../../../domain/shader-code';
import { reconciled, shaderInputs } from '../../../domain/shader-variables';
import {
  MOUSE_DOWN,
  MOUSE_X,
  MOUSE_Y,
  usesMouse,
} from '../../../domain/shader-mouse';
import { text } from '../../../domain/strings';
import { BoundSwitch } from '../../bindings/Bindings';
import { TimelineButton } from '../../timeline/TimelineLink';
import type { ShaderGuard } from '../../shader-guard';
import { AddButton } from '../../ui/AddButton';
import { Action, Button, RowButtons } from '../../ui/Button';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import { CodeBox } from '../../ui/CodeBox';
import { Select, type SelectChoice } from '../../ui/Select';
import { Hint } from '../../ui/Hint';
import { RegionHeading } from '../../ui/RegionHeading';
import { CheckField } from '../../ui/SelectField';
import { useHeldShaders, useShaderGuard } from '../shader-guard-room';
import { useTrialRoom } from '../trial-preview';
import { ReactiveField } from './Reactions';
import { OrderedRows, type OrderRow } from './row-order';
import { applyLoss, VariableList, variableRows } from './ShaderVariables';
import { secondChoices } from './SecondRow';
import { ShaderPresetRow } from './ShaderPresetRow';

export type ShaderSource = Extract<
  Source,
  { definitionId: 'generated.shader' }
>;

type Check = ShaderGuard['check'] | undefined;

const TYPING_PAUSE = 400;

const FILE_KINDS = '.fs,.frag,.glsl,.txt';

export const shaderDrafts = createStore<Readonly<Record<string, ShaderBoxes>>>(
  () => ({}),
);

function setDraft(id: string, code: ShaderBoxes | undefined): void {
  const others = Object.entries(shaderDrafts.getState()).filter(
    ([key]) => key !== id,
  );
  shaderDrafts.setState(
    Object.fromEntries(code === undefined ? others : [...others, [id, code]]),
    true,
  );
}

interface Checked {
  code: ShaderBoxes;
  problems: ShaderProblem[];
}

interface Verdict {
  reading: ShaderReading;
  problems: ShaderProblem[];
  pending: boolean;
}

function useVerdict(
  code: ShaderBoxes,
  inputs: string,
  check: Check,
  hurry: RefObject<boolean>,
): Verdict {
  const reading = useMemo(
    () => readShader(code, inputs.split(' ').filter(Boolean)),
    [code, inputs],
  );
  const [checked, setChecked] = useState<Checked>();
  useEffect(() => {
    const { program } = reading;
    if (!program) return undefined;
    let stale = false;
    const { passes } = program;
    const fragments = passes.map((pass) => pass.fragment);
    const timer = setTimeout(
      () => {
        void (check?.(fragments) ?? Promise.resolve([])).then((logs) => {
          if (stale) return;
          setChecked({ code, problems: passProblems(passes, logs) });
        });
      },
      hurry.current ? 0 : TYPING_PAUSE,
    );
    hurry.current = false;
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [code, reading, check, hurry]);
  if (!reading.program) {
    return { reading, problems: reading.problems, pending: false };
  }
  return checked?.code === code
    ? { reading, problems: checked.problems, pending: false }
    : { reading, problems: [], pending: true };
}

function stateWords(
  { reading, problems }: Verdict,
  shown: boolean,
): { ok: string | undefined; rest: string } {
  const { form } = reading;
  if (form === undefined) {
    return { ok: undefined, rest: text('shader.form.unknown') };
  }
  const words = [text(`shader.form.${form}`)];
  if (!reading.program) words.push(text('shader.blocked'));
  else if (problems.length === 1) words.push(text('shader.errors.one'));
  else if (problems.length > 1) {
    words.push(text('shader.errors', { count: String(problems.length) }));
  }
  return {
    ok: shown ? text('shader.draft.shown') : undefined,
    rest: words.join(' · '),
  };
}

function StateLine({
  id,
  verdict,
  shown,
}: {
  id: string;
  verdict: Verdict;
  shown: boolean;
}) {
  const { ok, rest } = stateWords(verdict, shown);
  return (
    <Hint id={id} className="shader-state">
      {ok !== undefined && <span className="shader-shown">{ok}</span>}
      <span>{ok === undefined ? rest : `· ${rest}`}</span>
    </Hint>
  );
}

function problemLine(
  { box, line, message }: ShaderProblem,
  named: boolean,
): string {
  const at = { line: String(line), message };
  if (!named || box === undefined) {
    return line > 0 ? text('shader.line', at) : message;
  }
  const where = { ...at, box: text(`shader.box.${box}`) };
  return text(line > 0 ? 'shader.line.box' : 'shader.in.box', where);
}

function Problems({
  problems,
  named,
}: {
  problems: readonly ShaderProblem[];
  named: boolean;
}) {
  if (problems.length === 0) return null;
  return (
    <ul className="problem-list" role="alert">
      {problems.map((problem) => {
        const said = problemLine(problem, named);
        return <li key={`${problem.box ?? ''}/${said}`}>{said}</li>;
      })}
    </ul>
  );
}

function OpenFile({
  room,
  onOpened,
  onRefused,
}: {
  room: number;
  onOpened: (code: string) => void;
  onRefused: (problem: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const read = async (file: File) => {
    try {
      const code = (await file.text()).replace(/\r\n?/g, '\n');
      if (code.length > room) {
        onRefused(text('shader.open.long', { max: String(room) }));
      } else onOpened(code);
    } catch {
      onRefused(text('shader.open.failed'));
    }
  };
  return (
    <RowButtons>
      <input
        ref={input}
        type="file"
        accept={FILE_KINDS}
        hidden
        aria-label={text('shader.open')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }}
      />
      <AddButton onClick={() => input.current?.click()}>
        {text('shader.open')}
      </AddButton>
    </RowButtons>
  );
}

function useDraftShown(
  source: ShaderSource,
  typed: ShaderBoxes | undefined,
  valid: boolean,
): void {
  const session = useTrialRoom()?.session;
  const [good, setGood] = useState<ShaderBoxes>();
  useEffect(() => {
    if (typed === undefined) setGood(undefined);
    else if (valid) setGood(typed);
  }, [typed, valid]);
  const draft = typed === undefined ? undefined : good;
  useEffect(() => {
    if (draft === undefined || !session) return undefined;
    session.setTrial({
      edit: showShaderDraft(source.id, draft),
      modal: false,
    });
    return () => {
      session.setTrial(undefined);
    };
  }, [session, source.id, draft]);
}

function useCode(source: ShaderSource) {
  const { code, common, buffers, channels } = source.parameters;
  const saved = useMemo<ShaderBoxes>(
    () => ({ code, common, buffers, channels }),
    [code, common, buffers, channels],
  );
  const kept = useStore(shaderDrafts, (drafts) => drafts[source.id]);
  const draft = kept && !sameBoxes(kept, saved) ? kept : undefined;
  const hurry = useRef(true);
  const [refused, setRefused] = useState<string>();
  const edit = (next: ShaderBoxes | undefined, now: boolean) => {
    hurry.current = now;
    setRefused(undefined);
    setDraft(source.id, next);
  };
  return { draft, boxes: draft ?? saved, hurry, refused, setRefused, edit };
}

const isValid = (verdict: Verdict): boolean =>
  verdict.reading.program !== undefined &&
  !verdict.pending &&
  verdict.problems.length === 0;

function Faults({
  saved,
  problems,
  named,
  refused,
}: {
  saved: boolean;
  problems: readonly ShaderProblem[];
  named: boolean;
  refused: string | undefined;
}) {
  return (
    <>
      {saved && problems.length > 0 && (
        <Hint warns>{text('shader.failed')}</Hint>
      )}
      <Problems problems={problems} named={named} />
      {refused !== undefined && (
        <p className="problem-text" role="alert">
          {refused}
        </p>
      )}
    </>
  );
}

function useInputs(source: ShaderSource, code: ShaderBoxes): string {
  const { variables } = source.parameters;
  return useMemo(
    () => shaderInputs(code, reconciled(variables, code).kept).names.join(' '),
    [code, variables],
  );
}

function DraftActions({
  ready,
  why,
  loss,
  onCancel,
  onApply,
}: {
  ready: boolean;
  why: string;
  loss: string | undefined;
  onCancel: () => void;
  onApply: () => void;
}) {
  return (
    <>
      {loss !== undefined && <Hint warns>{loss}</Hint>}
      <div className="shader-actions">
        <RowButtons>
          <Button onClick={onCancel}>{text('shader.cancel')}</Button>
          <Action
            label={text('shader.apply')}
            unavailableBecause={ready ? undefined : why}
            twoClick={loss !== undefined}
            onRun={onApply}
          />
        </RowButtons>
      </div>
    </>
  );
}

function BoxRow({
  boxes,
  box,
  skipped = [],
  onSelect,
  onChange,
}: {
  boxes: ShaderBoxes;
  box: ShaderBoxId;
  skipped?: readonly BufferId[];
  onSelect: (box: ShaderBoxId) => void;
  onChange?: (boxes: ShaderBoxes) => void;
}) {
  const last = lastBuffer(boxes);
  const written = boxCode(boxes, box);
  return (
    <div className="shader-boxes">
      <ChoiceButtons
        bare
        label={text('shader.boxes')}
        value={box}
        choices={boxIds(boxes)}
        name={(id) => text(`shader.box.${id}`)}
        tip={(id) =>
          skipped.some((buffer) => buffer === id)
            ? text('shader.box.skipped')
            : undefined
        }
        onChange={onSelect}
      />
      {onChange && (
        <div className="shader-box-actions">
          <RowButtons>
            {last === box && (
              <Action
                label={text('shader.buffer.remove', {
                  box: text(`shader.box.${box}`),
                })}
                unavailableBecause={undefined}
                twoClick={written !== '' && written !== BUFFER_STARTER}
                onRun={() => {
                  onChange(withoutLastBuffer(boxes));
                }}
              />
            )}
            {canAddBuffer(boxes) && (
              <AddButton
                onClick={() => {
                  const added = withBuffer(boxes);
                  onChange(added);
                  onSelect(lastBuffer(added) ?? 'image');
                }}
              >
                {text('shader.buffer.add')}
              </AddButton>
            )}
          </RowButtons>
        </div>
      )}
    </div>
  );
}

const isNoise = (from: ChannelFrom): boolean =>
  (NOISE_IDS as readonly string[]).includes(from);

function ChannelRow({
  name,
  pick,
  buffers,
  layers,
  onPick,
}: {
  name: string;
  pick: ChannelPick;
  buffers: number;
  layers: readonly SelectChoice[];
  onPick: (pick: ChannelPick) => void;
}) {
  const sources = [...BUFFER_IDS.slice(0, buffers), ...NOISE_IDS];
  const filters = CHANNEL_FILTERS.filter(
    (filter) => filter !== 'mipmap' || isNoise(pick.from),
  );
  return (
    <>
      <span>{name}</span>
      <Select
        label={text('shader.channel.from', { name })}
        value={pick.from === 'none' ? '' : pick.from}
        first={{ name: text('shader.from.none') }}
        choices={[
          ...sources.map((from) => ({
            value: from,
            name: channelSourceName(from),
          })),
          ...layers.map((layer, at) => ({ ...layer, apart: at === 0 })),
        ]}
        onChange={(from) => {
          onPick(channelFor(from === '' ? 'none' : (from as ChannelFrom)));
        }}
      />
      {pick.from === 'none' ? (
        <>
          <span />
          <span />
        </>
      ) : (
        <>
          <Select
            label={text('shader.channel.filter', { name })}
            value={pick.filter}
            choices={filters.map((filter) => ({
              value: filter,
              name: text(`shader.filter.${filter}`),
            }))}
            onChange={(filter) => {
              onPick({ ...pick, filter: filter as ChannelPick['filter'] });
            }}
          />
          <Select
            label={text('shader.channel.wrap', { name })}
            value={pick.wrap}
            choices={CHANNEL_WRAPS.map((wrap) => ({
              value: wrap,
              name: text(`shader.wrap.${wrap}`),
            }))}
            onChange={(wrap) => {
              onPick({ ...pick, wrap: wrap as ChannelPick['wrap'] });
            }}
          />
        </>
      )}
    </>
  );
}

function ChannelRows({
  boxes,
  box,
  layers,
  onChange,
}: {
  boxes: ShaderBoxes;
  box: ShaderBoxId;
  layers: readonly SelectChoice[];
  onChange: (boxes: ShaderBoxes) => void;
}) {
  const picks = boxChannels(boxes, box);
  const shown = shownChannels(boxes, box);
  const names = channelNames(boxes, box);
  if (!picks || shown.length === 0) return null;
  return (
    <div
      className="shader-channels"
      role="group"
      aria-label={text('shader.channels')}
    >
      {shown.map((channel) => (
        <Fragment key={channel}>
          <ChannelRow
            name={names[channel] ?? ''}
            pick={picks[channel] ?? NO_CHANNEL}
            buffers={boxes.buffers.length}
            layers={layers}
            onPick={(pick) => {
              onChange(withChannel(boxes, box, channel, pick));
            }}
          />
        </Fragment>
      ))}
    </div>
  );
}

function readableLayers(
  project: Project,
  source: ShaderSource,
): SelectChoice[] {
  for (const scene of project.scenes) {
    const holder = scene.layers.find((layer) => layer.source.id === source.id);
    if (holder) return secondChoices(scene.layers, holder.id);
  }
  return [];
}

const hasBoxes = (boxes: ShaderBoxes, reading?: ShaderReading): boolean =>
  reading?.form === 'shadertoy' ||
  boxes.common !== '' ||
  boxes.buffers.length > 0;

const skippedIn = ({ program }: ShaderReading): BufferId[] =>
  program ? skippedBuffers(program) : [];

function useBox(boxes: ShaderBoxes) {
  const [picked, setPicked] = useState<ShaderBoxId>('image');
  const box = boxIds(boxes).includes(picked) ? picked : 'image';
  return [box, setPicked] as const;
}

const linesIn = (
  problems: readonly ShaderProblem[],
  box: ShaderBoxId,
): ReadonlySet<number> =>
  new Set(
    problems
      .filter((problem) => (problem.box ?? 'image') === box)
      .map((problem) => problem.line),
  );

function applied(
  store: ProjectStore,
  source: ShaderSource,
  draft: ShaderBoxes,
): string | undefined {
  const result = store.commit(applyShaderCode(source.id, draft));
  return result.ok ? undefined : (result.reasons[0] ?? '');
}

function CodeEditor({
  source,
  store,
}: {
  source: ShaderSource;
  store: ProjectStore;
}) {
  const { draft, boxes, hurry, refused, setRefused, edit } = useCode(source);
  const [box, setBox] = useBox(boxes);
  const check = useShaderGuard()?.check;
  const verdict = useVerdict(boxes, useInputs(source, boxes), check, hurry);
  const valid = isValid(verdict);
  const shown = draft !== undefined && valid;
  useDraftShown(source, draft, valid);
  const project = useStore(store, (state) => state.project);
  const loss = shown ? applyLoss(project, source, draft) : undefined;
  const stateId = useId();
  const many = hasBoxes(boxes, verdict.reading);
  const skipped = skippedIn(verdict.reading);
  const apply = () => {
    const refusal = shown ? applied(store, source, draft) : undefined;
    if (refusal === undefined) edit(undefined, false);
    else setRefused(refusal);
  };
  const change = (next: ShaderBoxes) => {
    edit(next, true);
  };
  return (
    <>
      <div className="shader-head">
        <RegionHeading>{text('shader.code')}</RegionHeading>
        <OpenFile
          room={roomFor(boxes, box)}
          onOpened={(opened) => {
            change(withBoxCode(boxes, box, opened));
          }}
          onRefused={setRefused}
        />
      </div>
      {many && (
        <BoxRow
          boxes={boxes}
          box={box}
          skipped={skipped}
          onSelect={setBox}
          onChange={change}
        />
      )}
      <CodeBox
        key={box}
        label={text('shader.code')}
        value={boxCode(boxes, box)}
        bad={linesIn(verdict.problems, box)}
        maxLength={roomFor(boxes, box)}
        uncommitted={draft !== undefined}
        onChange={(next) => {
          edit(withBoxCode(boxes, box, next), hurry.current);
        }}
        onPaste={() => {
          hurry.current = true;
        }}
      />
      <ChannelRows
        boxes={boxes}
        box={box}
        layers={readableLayers(project, source)}
        onChange={change}
      />
      <StateLine id={stateId} verdict={verdict} shown={shown} />
      <Faults
        saved={draft === undefined}
        problems={verdict.problems}
        named={severalBoxes(boxes)}
        refused={refused}
      />
      {draft !== undefined && (
        <DraftActions
          ready={shown}
          why={stateId}
          loss={loss}
          onCancel={() => {
            edit(undefined, true);
          }}
          onApply={apply}
        />
      )}
      <VariableList
        source={source}
        store={store}
        code={boxes}
        skipped={skipped}
        locked={draft !== undefined}
        check={valid ? check : undefined}
      />
    </>
  );
}

function HeldCode({ source }: { source: ShaderSource }) {
  const guard = useShaderGuard();
  const boxes = source.parameters;
  const [box, setBox] = useBox(boxes);
  return (
    <>
      <div className="shader-head">
        <Hint warns>{text('shader.held')}</Hint>
        <RowButtons>
          <Button
            onClick={() => {
              guard?.runAgain([source.id]);
            }}
          >
            {text('shader.runAgain')}
          </Button>
        </RowButtons>
      </div>
      {hasBoxes(boxes) && <BoxRow boxes={boxes} box={box} onSelect={setBox} />}
      <CodeBox
        key={box}
        label={text('shader.code')}
        value={boxCode(boxes, box)}
        bad={NO_LINES}
        maxLength={roomFor(boxes, box)}
        readOnly
      />
    </>
  );
}

const NO_LINES: ReadonlySet<number> = new Set();

const MOUSE_RANGE = { min: 0, max: 1 };

function mouseRows(source: ShaderSource, store: ProjectStore): OrderRow[] {
  const given = source.parameters;
  const set = <Key extends typeof MOUSE_X | typeof MOUSE_Y | typeof MOUSE_DOWN>(
    key: Key,
    value: ShaderParameters[Key],
    gesture?: object,
  ) => store.commit(setShaderParameter(source.id, key, value), gesture);
  const place = (key: typeof MOUSE_X | typeof MOUSE_Y): OrderRow => ({
    id: key,
    facts: {
      owner: source.id,
      key,
      value: given[key],
      fallback: 0,
      reset: () => {
        set(key, 0);
      },
    },
    node: (
      <ReactiveField
        setting={key}
        label={text(key === MOUSE_X ? 'shader.mouse.x' : 'shader.mouse.y')}
        value={given[key]}
        range={MOUSE_RANGE}
        scale={100}
        onCommit={(value, gesture) => set(key, value, gesture)}
      />
    ),
  });
  return [
    place(MOUSE_X),
    place(MOUSE_Y),
    {
      id: MOUSE_DOWN,
      facts: {
        owner: source.id,
        key: MOUSE_DOWN,
        value: given.mouseDown,
        fallback: false,
      },
      node: (
        <BoundSwitch
          label={text('shader.mouse.down')}
          checked={given.mouseDown}
          onChange={(checked) => {
            set(MOUSE_DOWN, checked);
          }}
          target={{ kind: 'switch', owner: source.id, key: MOUSE_DOWN }}
          actions={
            <TimelineButton
              owner={source.id}
              setting={MOUSE_DOWN}
              label={text('shader.mouse.down')}
            />
          }
        />
      ),
    },
  ];
}

export function ShaderSettings({
  source,
  store,
}: {
  source: ShaderSource;
  store: ProjectStore;
}) {
  const held = useHeldShaders([source.id]).length > 0;
  const given = source.parameters;
  const kept = useStore(shaderDrafts, (drafts) => drafts[source.id]);
  const drafting = kept !== undefined && !sameBoxes(kept, given);
  const fallback = defaultShaderParameters();
  const set = <Key extends 'speed' | 'detail' | 'restartWhenShown'>(
    key: Key,
    value: ShaderParameters[Key],
    gesture?: object,
  ) => store.commit(setShaderParameter(source.id, key, value), gesture);
  const facts = <Key extends 'speed' | 'detail'>(key: Key) => ({
    owner: source.id,
    key,
    value: given[key],
    fallback: fallback[key],
    reset: () => {
      set(key, fallback[key]);
    },
  });
  const rows: OrderRow[] = [
    {
      id: 'speed',
      facts: facts('speed'),
      node: (
        <ReactiveField
          setting="speed"
          label={text('media.speed')}
          value={given.speed}
          range={SHADER_SPEED_RANGE}
          scale={100}
          onCommit={(speed, gesture) => set('speed', speed, gesture)}
        />
      ),
    },
    {
      id: 'detail',
      facts: facts('detail'),
      node: (
        <ChoiceButtons
          label={text('shader.detail')}
          value={given.detail}
          choices={SHADER_DETAILS}
          name={(choice) => text(`shader.detail.${choice}`)}
          onChange={(choice) => {
            set('detail', choice);
          }}
        />
      ),
    },
    {
      id: 'playback',
      node: (
        <div className="field">
          <span>{text('media.playback')}</span>
          <div className="field-checks">
            <CheckField
              label={text('media.restartWhenShown')}
              checked={given.restartWhenShown}
              onChange={(checked) => {
                set('restartWhenShown', checked);
              }}
            />
          </div>
        </div>
      ),
    },
  ];
  const ticked = variableRows(source, store);
  return (
    <>
      {!held && (
        <ShaderPresetRow source={source} store={store} drafting={drafting} />
      )}
      <OrderedRows rows={rows} />
      {usesMouse(given) && (
        <>
          <div className="shader-head">
            <RegionHeading>{text('shader.mouse')}</RegionHeading>
          </div>
          <div className="rows-tight">
            <Hint>{text('shader.mouse.drag')}</Hint>
            <Hint>{text('shader.mouse.rest')}</Hint>
          </div>
          <OrderedRows rows={mouseRows(source, store)} />
        </>
      )}
      {ticked.length > 0 && (
        <>
          <div className="shader-head">
            <RegionHeading>{text('shader.variables')}</RegionHeading>
          </div>
          <OrderedRows rows={ticked} />
        </>
      )}
      {held ? (
        <HeldCode source={source} />
      ) : (
        <CodeEditor key={source.id} source={source} store={store} />
      )}
    </>
  );
}
