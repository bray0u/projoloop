import { Fragment, useId, useState, type KeyboardEvent } from 'react';
import { effectName } from '../../domain/effects';
import type { Scene } from '../../domain/project';
import { labelText, text } from '../../domain/strings';
import type { Selection } from '../app/session-store';
import { Button } from '../ui/Button';
import { RegionHeading } from '../ui/RegionHeading';
import { SearchIcon, TimelineIcon } from '../ui/icons';
import { settingPath, type PartSetting } from './timeline-rows';
import { Hint } from '../ui/Hint';
import { pressed } from '../ui/binds';

export function partName(scene: Scene, part: Selection | undefined): string {
  if (part === undefined) return scene.name;
  for (const layer of scene.layers) {
    if (part.kind === 'layer' && layer.id === part.id) return layer.name;
    const effect = layer.effects.find((entry) => entry.id === part.id);
    if (effect) return effectName(effect.definitionId);
  }
  return scene.name;
}

export function matchingSettings<Setting extends PartSetting>(
  settings: readonly Setting[],
  part: Selection | undefined,
  query: string,
): Setting[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return settings.filter((setting) => {
    const hay =
      `${labelText(setting.target.label)} ${settingPath(setting, part)}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

export function onTimelineLast<Setting extends PartSetting>(
  settings: readonly Setting[],
): Setting[] {
  return [
    ...settings.filter((setting) => !setting.lane),
    ...settings.filter((setting) => setting.lane),
  ];
}

function SettingLine({
  setting,
  part,
  onChoose,
}: {
  setting: PartSetting;
  part: Selection | undefined;
  onChoose: (setting: PartSetting) => void;
}) {
  return (
    <li>
      <Button
        tone="quiet"
        className={setting.lane ? 'setting-line on' : 'setting-line'}
        onClick={() => {
          onChoose(setting);
        }}
      >
        <span className="setting-name">{labelText(setting.target.label)}</span>
        <span className="setting-path">{settingPath(setting, part)}</span>
        {setting.lane ? (
          <span
            className="setting-on"
            role="img"
            aria-label={text('timeline.add.on')}
            data-tip={text('timeline.add.on')}
          >
            <TimelineIcon />
          </span>
        ) : (
          <span className="setting-on" />
        )}
      </Button>
    </li>
  );
}

export function AddSetting({
  scene,
  part,
  settings,
  onChoose,
  regionRef,
}: {
  scene: Scene;
  part: Selection | undefined;
  settings: readonly PartSetting[];
  onChoose: (setting: PartSetting) => void;
  regionRef: (element: HTMLElement | null) => void;
}) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const shown = onTimelineLast(matchingSettings(settings, part, query));
  const split = shown.findIndex((setting) => setting.lane);
  const onSearchKey = (event: KeyboardEvent) => {
    const [first] = shown;
    if (pressed(event, 'standard.confirm') && first) {
      event.preventDefault();
      onChoose(first);
    }
    if (pressed(event, 'standard.cancel') && query !== '') {
      event.preventDefault();
      event.stopPropagation();
      setQuery('');
    }
  };
  return (
    <section
      className="add-setting module"
      aria-label={text('timeline.add')}
      ref={regionRef}
      tabIndex={-1}
    >
      <div className="add-setting-head">
        <RegionHeading level={2}>{text('timeline.add')}</RegionHeading>
        <div className="card-search">
          <label htmlFor={searchId} className="visually-hidden">
            {text('timeline.add.search')}
          </label>
          <SearchIcon />
          <input
            id={searchId}
            type="text"
            placeholder={text('timeline.add.placeholder', {
              part: partName(scene, part),
            })}
            value={query}
            data-uncommitted={query === '' ? undefined : ''}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            onKeyDown={onSearchKey}
          />
        </div>
      </div>
      <div className="setting-list">
        {shown.length === 0 ? (
          <Hint className="setting-none">
            {text('timeline.add.none', { query })}
          </Hint>
        ) : (
          <ul className="rows-tight">
            {shown.map((setting, index) => (
              <Fragment key={setting.key}>
                {index === split && index > 0 && (
                  <li role="separator" className="setting-split" />
                )}
                <SettingLine
                  setting={setting}
                  part={part}
                  onChoose={onChoose}
                />
              </Fragment>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
