import { useState } from 'react';
import type { MediaApi } from '../../../domain/bridge';
import { SCREEN_FPS_RANGE } from '../../../domain/definitions/screen';
import { setScreenSetting } from '../../../domain/edits';
import type { Source } from '../../../domain/project';
import type { ProjectStore } from '../../../domain/project-store';
import { text } from '../../../domain/strings';
import { ButtonGroup } from '../../ui/ButtonGroup';
import { CheckField } from '../../ui/SelectField';
import { Hint } from '../../ui/Hint';
import { NumberRow } from '../../ui/SettingRow';
import type { MediaRuntime } from '../../media/media-runtime';
import {
  captureAction,
  captureWords,
  StatusLine,
  useOfSource,
  useStatus,
} from './MediaStatus';
import { SurfacePicker } from './SurfacePicker';

export function ScreenSettings({
  source,
  store,
  runtime,
  media,
}: {
  source: Extract<Source, { definitionId: 'capture.screen' }>;
  store: ProjectStore;
  runtime: MediaRuntime | undefined;
  media: Pick<MediaApi, 'screenSurfaces'>;
}) {
  const status = useStatus(runtime, source.id);
  const pick = useOfSource(runtime?.screens, source.id);
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      {pick && (
        <p className="sentence">
          {text('screen.surface.line', { name: pick.name })}
        </p>
      )}
      <div className="status-row">
        {pick ? (
          <StatusLine status={status} />
        ) : (
          <p
            className="media-status"
            role="status"
            aria-label={text('media.state')}
          >
            {text('screen.none')}
          </p>
        )}
        <ButtonGroup
          label={text('screen.surface')}
          items={[
            captureAction(
              status,
              pick !== undefined,
              captureWords('screen'),
              (command) => {
                runtime?.command(source.id, command);
              },
            ),
            {
              label: text('screen.choose'),
              onRun: () => {
                setChoosing(true);
              },
            },
          ]}
        />
      </div>
      <CheckField
        label={text('screen.cursor')}
        checked={source.parameters.cursor}
        onChange={(checked) => {
          store.commit(setScreenSetting(source.id, 'cursor', checked));
        }}
      />
      {!source.parameters.cursor && (
        <Hint className="note">{text('screen.cursor.note')}</Hint>
      )}
      <NumberRow
        label={text('screen.fps')}
        unit={text('sequence.fps.unit')}
        value={source.parameters.fps}
        range={SCREEN_FPS_RANGE}
        whole
        onCommit={(fps, gesture) =>
          store.commit(setScreenSetting(source.id, 'fps', fps), gesture)
        }
      />
      {choosing && (
        <SurfacePicker
          media={media}
          current={pick?.id}
          onChoose={(surface) => {
            setChoosing(false);
            runtime?.pickScreen(source.id, surface);
          }}
          onCancel={() => {
            setChoosing(false);
          }}
        />
      )}
    </>
  );
}
