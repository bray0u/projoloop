import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import type { ControlsRuntime } from '../controls/controls-runtime';
import { Button } from '../ui/Button';
import { Hint } from '../ui/Hint';

export function MidiAccess({ runtime }: { runtime: ControlsRuntime }) {
  const permission = useStore(runtime.state, (state) => state.midi.permission);
  if (permission === 'granted') return null;
  const ask = permission === 'required' || permission === 'denied';
  return (
    <div className="midi-access">
      <Hint>{text(`midi.permission.${permission}`)}</Hint>
      {ask && (
        <>
          <Hint>{text('midi.why')}</Hint>
          <Button
            onClick={() => {
              void runtime.connectMidi();
            }}
          >
            {text(permission === 'denied' ? 'midi.retry' : 'midi.allow')}
          </Button>
        </>
      )}
    </div>
  );
}
