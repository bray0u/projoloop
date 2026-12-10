import { Fragment, useEffect, useRef, useState } from 'react';
import {
  type AppKeyId,
  chordLabels,
  type KeyGroup,
  sheetGroups,
  type SheetGroup,
} from '../../domain/app-keys';
import { text } from '../../domain/strings';
import { Button } from '../ui/Button';
import { Collapsible } from '../ui/Collapsible';
import { Dialog } from '../ui/Dialog';
import { RegionHeading } from '../ui/RegionHeading';
import type { Shell } from '../app/shell';
import { commandKey } from '../app/StartScreen';
import type { Workspace } from '../../domain/workspaces';

const VIEW_GROUPS: Record<Workspace, KeyGroup> = {
  prepare: 'layers',
  map: 'map',
  run: 'tracks',
};

const AREAS: readonly (readonly [KeyGroup, string])[] = [
  ['timeline', '.timeline-view'],
  ['layers', '.layers-column'],
  ['map', '.map-view'],
  ['tracks', '.arrange-tracks'],
  ['stage', '.arrange-stage'],
  ['inspector', '.inspector'],
  ['settings', '.settings'],
];

export function placeOfFocus(focus: Element | null): KeyGroup | undefined {
  if (!focus || focus.closest('[hidden]')) return undefined;
  return AREAS.find(([, area]) => focus.closest(area) !== null)?.[0];
}

function opening(first: KeyGroup | undefined): KeyGroup[] {
  return [...new Set([first, 'everywhere' as const])].filter(
    (group): group is KeyGroup => group !== undefined,
  );
}

function ordered(first: KeyGroup | undefined): SheetGroup[] {
  const groups = sheetGroups();
  const lead = opening(first);
  return [
    ...lead.flatMap((name) => groups.filter((group) => group.group === name)),
    ...groups.filter((group) => !lead.includes(group.group)),
  ];
}

function Chords({ id, mac }: { id: AppKeyId; mac: boolean }) {
  return (
    <span className="keys-caps">
      {chordLabels(id, mac).map((chord, index) => (
        <Fragment key={chord.join('+')}>
          {index > 0 && <span className="keys-word">/</span>}
          {chord.map((label) => (
            <span
              key={label}
              className={/^[a-z]/.test(label) ? 'keys-word' : 'keycap'}
            >
              {label}
            </span>
          ))}
        </Fragment>
      ))}
    </span>
  );
}

function Line({
  id,
  mac,
  onAir,
}: {
  id: AppKeyId;
  mac: boolean;
  onAir: boolean;
}) {
  return (
    <li className="keys-line">
      <Chords id={id} mac={mac} />
      <span>
        {text(`keys.${id}`)}
        {onAir && id === 'app.prepare' && (
          <span className="keys-word"> {text('keys.not-on-air')}</span>
        )}
      </span>
    </li>
  );
}

function Group({
  group,
  open,
  onToggle,
  mac,
  onAir,
}: {
  group: SheetGroup;
  open: boolean;
  onToggle: () => void;
  mac: boolean;
  onAir: boolean;
}) {
  return (
    <Collapsible
      title={text(`keys.group.${group.group}`)}
      open={open}
      onToggle={onToggle}
      className="keys-group"
    >
      {group.parts.map(({ part, ids }) => (
        <Fragment key={part}>
          {part !== 'main' && (
            <RegionHeading level={4}>{text(`keys.part.${part}`)}</RegionHeading>
          )}
          <ul className="keys-lines rows-tight">
            {ids.map((id) => (
              <Line key={id} id={id} mac={mac} onAir={onAir} />
            ))}
          </ul>
        </Fragment>
      ))}
    </Collapsible>
  );
}

export interface KeysSheetProps {
  first: KeyGroup | undefined;
  onAir: boolean;
  mac: boolean;
  onClose: () => void;
  onBindings: (() => void) | undefined;
}

export function KeysSheet({
  first,
  onAir,
  mac,
  onClose,
  onBindings,
}: KeysSheetProps) {
  const [open, setOpen] = useState<ReadonlySet<KeyGroup>>(
    () => new Set(opening(first)),
  );
  const toggle = (group: KeyGroup) => {
    setOpen((now) => {
      const next = new Set(now);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  };
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);
  return (
    <Dialog title={text('keys.title')} className="keys-sheet" onClose={onClose}>
      <div ref={body} className="modal-body keys-body">
        {ordered(first).map((group) => (
          <Group
            key={group.group}
            group={group}
            open={open.has(group.group)}
            onToggle={() => {
              toggle(group.group);
            }}
            mac={mac}
            onAir={onAir}
          />
        ))}
        {onBindings && (
          <div className="dialog-actions">
            <Button data-tip={text('keys.yours.tip')} onClick={onBindings}>
              {text('keys.yours')}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function ShellKeys({
  shell,
  onAir,
  view,
}: {
  shell: Pick<Shell, 'modal' | 'keysFirst' | 'setModal' | 'openSettings'>;
  onAir: boolean;
  view: Workspace | undefined;
}) {
  if (shell.modal !== 'keys') return null;
  return (
    <KeysSheet
      first={shell.keysFirst ?? (view && VIEW_GROUPS[view])}
      onAir={onAir}
      mac={commandKey() === '⌘'}
      onClose={() => {
        shell.setModal(undefined);
      }}
      onBindings={
        view
          ? () => {
              shell.openSettings('controllers');
            }
          : undefined
      }
    />
  );
}
