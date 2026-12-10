import { useState } from 'react';
import {
  defaultTextParameters,
  LINE_SPACING_RANGE,
  TEXT_ALIGNS,
  TEXT_MAX_LENGTH,
  TEXT_SIZE_RANGE,
  type TextParameters,
} from '../../../domain/definitions/text';
import { setTextParameter } from '../../../domain/edits';
import type { Source } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { ColorRow } from '../../color/ColorSetting';
import { fontMissing, type FontLibrary } from '../../media/font-library';
import { AddButton } from '../../ui/AddButton';
import { ChoiceButtons } from '../../ui/ChoiceButtons';
import { Hint } from '../../ui/Hint';
import { CheckField, ListField } from '../../ui/SelectField';
import { NumberRow } from '../../ui/SettingRow';
import { TextBoxField } from '../../ui/TextBoxField';
import { OrderedRows, type OrderRow } from './row-order';
import { fontChoices, fontOf, fontValue } from './text-fonts';
import { useFontPreview, type TextRuntime } from './use-font-preview';
import { useFonts } from './use-fonts';

export type TextSource = Extract<Source, { definitionId: 'generated.text' }>;

function AddFont({
  library,
  onAdded,
}: {
  library: FontLibrary;
  onAdded: (file: string) => void;
}) {
  const [problem, setProblem] = useState<string>();
  const add = async () => {
    const result = await library.add();
    setProblem(result.kind === 'failed' ? result.reason : undefined);
    if (result.kind === 'added') onAdded(result.file);
  };
  return (
    <div className="setting">
      <AddButton
        onClick={() => {
          void add();
        }}
      >
        {text('text.font.add')}
      </AddButton>
      {problem !== undefined && (
        <p className="field-problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

export function TextSettings({
  source,
  store,
  runtime,
}: {
  source: TextSource;
  store: ProjectStore;
  runtime: TextRuntime | undefined;
}) {
  const library = runtime?.fonts;
  const fonts = useFonts(library);
  const preview = useFontPreview(source, runtime);
  const given = source.parameters;
  const fallback = defaultTextParameters();
  const set = <Key extends keyof TextParameters>(
    key: Key,
    value: TextParameters[Key],
    gesture?: object,
  ) => store.commit(setTextParameter(source.id, key, value), gesture);
  const facts = <Key extends keyof TextParameters>(key: Key) => ({
    owner: source.id,
    key,
    value: given[key],
    fallback: fallback[key],
    reset: () => {
      set(key, fallback[key]);
    },
  });
  const percent = (
    key: 'size' | 'lineSpacing',
    range: typeof TEXT_SIZE_RANGE,
  ): OrderRow => ({
    id: key,
    facts: facts(key),
    node: (
      <NumberRow
        label={text(`text.${key}`)}
        value={given[key]}
        range={range}
        scale={100}
        whole
        onCommit={(value, gesture) => set(key, value, gesture)}
      />
    ),
  });
  const style = (key: 'bold' | 'italic') => (
    <CheckField
      label={text(`text.${key}`)}
      checked={given[key]}
      onChange={(checked) => {
        set(key, checked);
      }}
    />
  );
  const rows: OrderRow[] = [
    {
      id: 'text',
      node: (
        <TextBoxField
          label={text('text.text')}
          value={given.text}
          maxLength={TEXT_MAX_LENGTH}
          onCommit={(value, gesture) => {
            set('text', value, gesture);
          }}
        />
      ),
    },
    {
      id: 'font',
      facts: facts('font'),
      node: (
        <>
          <ListField
            label={text('text.font')}
            value={fontValue(given.font)}
            choices={fontChoices(fonts, given.font)}
            onChange={(value) => {
              set('font', fontOf(value));
            }}
            onShow={preview}
          />
          {fontMissing(fonts, given.font) && (
            <Hint warns>{text('text.font.gone')}</Hint>
          )}
        </>
      ),
    },
    {
      id: 'style',
      node: (
        <div className="field">
          <span>{text('text.style')}</span>
          <div className="field-checks">
            {style('bold')}
            {style('italic')}
          </div>
        </div>
      ),
    },
    percent('size', TEXT_SIZE_RANGE),
    {
      id: 'align',
      facts: facts('align'),
      node: (
        <ChoiceButtons
          label={text('text.align')}
          value={given.align}
          choices={TEXT_ALIGNS}
          name={(choice) => text(`text.align.${choice}`)}
          onChange={(choice) => {
            set('align', choice);
          }}
        />
      ),
    },
    percent('lineSpacing', LINE_SPACING_RANGE),
    {
      id: 'color',
      facts: {
        owner: source.id,
        key: 'color',
        value: given.color,
        fallback: fallback.color,
        reset: () => {
          set('color', fallback.color);
        },
      },
      node: (
        <ColorRow
          label={text('text.color')}
          color={given.color}
          setting={{ owner: source.id, key: 'color' }}
          fixed
          onCommit={([r, g, b], gesture) =>
            set('color', [r, g, b, given.color[3]], gesture)
          }
        />
      ),
    },
  ];
  if (library) {
    rows.push({
      id: 'add-font',
      node: (
        <AddFont
          library={library}
          onAdded={(file) => {
            set('font', { from: 'added', file });
          }}
        />
      ),
    });
  }
  return <OrderedRows rows={rows} />;
}
