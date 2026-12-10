import type { ReactNode } from 'react';
import { text } from '../../domain/strings';
import { markClasses, markProps, tipText, type Marks } from './control-marks';
import { midiGroups, type ViewControl } from './controller-view';
import { controlName, noteName } from '../controls/readings';
import { Hint } from '../ui/Hint';

interface Props {
  controls: readonly ViewControl[];
  marks: Marks;
}

const mark = (base: string, entry: ViewControl, marks: Marks) => ({
  className: markClasses(entry, base),
  'data-tip': tipText(entry, marks.boundText),
  ...markProps(entry, marks),
});

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="midi-group">
      <span className="midi-group-name">{name}</span>
      {children}
    </div>
  );
}

function Pads({ pads, marks }: Props & { pads: readonly ViewControl[] }) {
  return (
    <Group name={text('controllers.midi.pads')}>
      <div className="midi-pads">
        {pads.map((entry) => (
          <span key={entry.key} {...mark('midi-pad', entry, marks)}>
            {entry.control.type === 'note' && noteName(entry.control.number)}
          </span>
        ))}
      </div>
    </Group>
  );
}

function Dials({ dials, marks }: Props & { dials: readonly ViewControl[] }) {
  return (
    <Group name={text('controllers.midi.dials')}>
      <div className="midi-dials">
        {dials.map((entry) => (
          <span key={entry.key} {...mark('midi-dial', entry, marks)}>
            <span
              className="level"
              style={{ height: `${String(((entry.raw ?? 0) / 127) * 100)}%` }}
            />
            <span className="midi-dial-name">
              {entry.control.type === 'cc' && entry.control.number}
            </span>
          </span>
        ))}
      </div>
    </Group>
  );
}

function Bend({ entry, marks }: Pick<Props, 'marks'> & { entry: ViewControl }) {
  const at = ((entry.raw ?? 8192) / 16383) * 100;
  return (
    <Group name={controlName(entry.control)}>
      <span {...mark('midi-bend', entry, marks)}>
        <span
          className="level"
          style={{
            left: `${String(Math.min(50, at))}%`,
            width: `${String(Math.abs(at - 50))}%`,
          }}
        />
      </span>
    </Group>
  );
}

export function MidiView({ controls, marks }: Props) {
  if (controls.length === 0) {
    return <Hint className="midi-empty">{text('controllers.midi.empty')}</Hint>;
  }
  const { pads, dials, bends } = midiGroups(controls);
  return (
    <div
      className="midi-view"
      role="group"
      aria-label={text('controllers.picture.midi')}
    >
      {pads.length > 0 && (
        <Pads controls={controls} pads={pads} marks={marks} />
      )}
      {dials.length > 0 && (
        <Dials controls={controls} dials={dials} marks={marks} />
      )}
      {bends.map((entry) => (
        <Bend key={entry.key} entry={entry} marks={marks} />
      ))}
    </div>
  );
}
