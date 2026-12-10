import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { useStore } from 'zustand';
import type {
  RemoteAction,
  RemoteMouse,
  RemoteMove,
  RemotePad,
  RemoteShow,
} from '../domain/remote';
import { text } from '../domain/strings';
import { Button } from '../renderer/ui/Button';
import { Hint } from '../renderer/ui/Hint';
import { LoopIcon } from '../renderer/ui/icons';
import { RegionHeading } from '../renderer/ui/RegionHeading';
import { useSlab } from '../renderer/ui/slab';
import { useTwoClick } from '../renderer/ui/two-click';
import { useWhenGone } from '../renderer/ui/use-when-gone';
import type { RemoteLink } from './remote-link';

type Press = (press: RemoteAction) => void;

const PAD_CLASS: Record<RemotePad['state'], string> = {
  idle: '',
  on: '',
  waiting: ' waiting',
  off: ' invalid',
};

function Pads({
  pads,
  auto = false,
  lost,
  onPress,
}: {
  pads: readonly RemotePad[];
  auto?: boolean;
  lost: boolean;
  onPress: (pad: RemotePad) => void;
}) {
  const slab = useSlab<HTMLUListElement>(pads.length, true);
  return (
    <ul ref={slab.ref} className="preset-pads slab" style={slab.style}>
      {pads.map((pad, index) => {
        const off = lost || pad.state === 'off';
        return (
          <li key={pad.id} className={`preset-pad-cell ${slab.edges(index)}`}>
            <Button
              recess="none"
              className={`preset-pad remote-pad slab-part${auto ? ' auto-pad' : ''}${PAD_CLASS[pad.state]}`}
              aria-pressed={pad.state === 'on'}
              aria-disabled={off}
              onClick={() => {
                if (!off) onPress(pad);
              }}
            >
              <span className="pad-name">
                {auto && <LoopIcon />}
                {pad.name}
              </span>
              <span className="tile-note">{pad.note}</span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function PadGroup({
  title,
  pads,
  ...rest
}: {
  title: string;
  pads: readonly RemotePad[];
  lost: boolean;
  onPress: (pad: RemotePad) => void;
}) {
  if (pads.length === 0) return null;
  return (
    <section className="remote-group">
      <RegionHeading level={2}>{title}</RegionHeading>
      <Pads pads={pads} {...rest} />
    </section>
  );
}

function AirSign({ onAir, lost }: { onAir: boolean; lost: boolean }) {
  if (lost) {
    return (
      <span className="remote-air lost" role="status">
        {text('remote.lost')}
      </span>
    );
  }
  return (
    <span className={onAir ? 'remote-air live' : 'remote-air'} role="status">
      {text(onAir ? 'remote.onair' : 'run.offair')}
    </span>
  );
}

function usePressElsewhere(
  inside: RefObject<HTMLElement | null>,
  active: boolean,
  run: () => void,
): void {
  useEffect(() => {
    if (!active) return undefined;
    const onPress = (event: PointerEvent) => {
      const within =
        event.target instanceof Node && inside.current?.contains(event.target);
      if (!within) run();
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [inside, active, run]);
}

function blackoutWords(blackout: boolean, stuck: boolean, armed: boolean) {
  if (stuck) return text('remote.release.held');
  if (!armed) return text('run.blackout');
  return text(blackout ? 'remote.release.arm' : 'remote.blackout.arm');
}

function BlackoutButton({
  blackout,
  held,
  lost,
  press,
}: {
  blackout: boolean;
  held: boolean;
  lost: boolean;
  press: Press;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const stuck = blackout && held;
  const off = lost || stuck;
  const confirm = useTwoClick(!off, () => {
    if (!off) press({ kind: blackout ? 'release' : 'blackout' });
  });
  const armed = confirm.armed && !stuck;
  usePressElsewhere(button, armed, confirm.handlers.onBlur);
  const look = armed ? ' armed' : blackout ? ' on' : '';
  return (
    <Button
      ref={button}
      tone="danger"
      recess="none"
      className={`blackout-control remote-blackout${look}`}
      aria-pressed={blackout}
      aria-disabled={off}
      {...confirm.handlers}
    >
      {blackoutWords(blackout, stuck, armed)}
    </Button>
  );
}

type Move = (move: RemoteMove) => void;

interface Finger {
  x: number;
  y: number;
  down: boolean;
}

const share = (value: number) => Math.min(1, Math.max(0, value));

function fingerOn(
  pad: HTMLElement,
  event: { clientX: number; clientY: number },
  off = false,
): Pick<Finger, 'x' | 'y'> | undefined {
  const box = pad.getBoundingClientRect();
  if (off || box.width === 0 || box.height === 0) return undefined;
  return {
    x: share((event.clientX - box.left) / box.width),
    y: 1 - share((event.clientY - box.top) / box.height),
  };
}

function useFinger(mouse: RemoteMouse, lost: boolean, move: Move) {
  const [finger, setFinger] = useState<Finger>();
  const say = (at: Pick<Finger, 'x' | 'y'>, down: boolean) => {
    setFinger({ ...at, down });
    move({ kind: 'mouse', source: mouse.id, x: at.x, y: at.y, down });
  };
  const down = finger?.down === true;
  if (lost && down) setFinger({ ...finger, down: false });
  const lift = () => {
    if (down) say(finger, false);
  };
  useWhenGone(down ? lift : undefined);
  const handlers = {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      const at = fingerOn(event.currentTarget, event, lost);
      if (!at) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      say(at, true);
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const at = down && fingerOn(event.currentTarget, event);
      if (at) say(at, true);
    },
    onPointerUp: lift,
    onPointerCancel: lift,
  };
  return { finger, handlers };
}

function MousePad({
  mouse,
  lost,
  move,
}: {
  mouse: RemoteMouse;
  lost: boolean;
  move: Move;
}) {
  const { finger, handlers } = useFinger(mouse, lost, move);
  return (
    <div
      className="remote-mouse-pad"
      role="group"
      aria-label={text('remote.mouse.pad', { name: mouse.name })}
      aria-disabled={lost}
      style={{ aspectRatio: String(mouse.aspect) }}
      {...handlers}
    >
      {finger && (
        <span
          className={finger.down ? 'remote-mouse-dot held' : 'remote-mouse-dot'}
          style={{
            left: `${String(finger.x * 100)}%`,
            top: `${String((1 - finger.y) * 100)}%`,
          }}
        />
      )}
    </div>
  );
}

function MouseGroup({
  mice,
  lost,
  move,
}: {
  mice: readonly RemoteMouse[];
  lost: boolean;
  move: Move;
}) {
  const [chosen, setChosen] = useState<string>();
  const mouse = mice.find(({ id }) => id === chosen) ?? mice[0];
  if (!mouse) return null;
  return (
    <section className="remote-group">
      <RegionHeading level={2}>{text('shader.mouse')}</RegionHeading>
      {mice.length > 1 ? (
        <Pads
          pads={mice.map(({ id, name }) => ({
            id,
            name,
            state: id === mouse.id ? 'on' : 'idle',
            note: '',
          }))}
          lost={lost}
          onPress={(pad) => {
            setChosen(pad.id);
          }}
        />
      ) : (
        <Hint>{mouse.name}</Hint>
      )}
      <MousePad key={mouse.id} mouse={mouse} lost={lost} move={move} />
      {mouse.note !== '' && <Hint>{mouse.note}</Hint>}
    </section>
  );
}

function ShowPads({
  show,
  lost,
  press,
  move,
}: {
  show: RemoteShow;
  lost: boolean;
  press: Press;
  move: Move;
}) {
  return (
    <>
      <Pads
        pads={[show.auto]}
        auto
        lost={lost}
        onPress={() => {
          press({ kind: 'auto' });
        }}
      />
      <PadGroup
        title={text('run.presets')}
        pads={show.presets}
        lost={lost}
        onPress={(pad) => {
          press({ kind: 'recall', preset: pad.id });
        }}
      />
      <PadGroup
        title={text('run.arrangements')}
        pads={show.arrangements}
        lost={lost}
        onPress={(pad) => {
          press({ kind: 'arrangement', arrangement: pad.id });
        }}
      />
      <MouseGroup mice={show.mice} lost={lost} move={move} />
    </>
  );
}

export function RemotePage({ link }: { link: RemoteLink }) {
  const { show, connected } = useStore(link);
  const lost = !connected;
  const press: Press = (asked) => {
    link.press(asked);
  };
  return (
    <div className={lost ? 'remote lost' : 'remote'}>
      <header className="remote-head">
        <div className="remote-top">
          <h1 className="remote-name">{show?.name ?? text('app.name')}</h1>
          <AirSign onAir={show?.onAir ?? false} lost={lost} />
        </div>
        {show && (
          <BlackoutButton
            blackout={show.blackout}
            held={show.held}
            lost={lost}
            press={press}
          />
        )}
      </header>
      <main className="remote-body">
        {show && (
          <ShowPads
            show={show}
            lost={lost}
            press={press}
            move={(at) => {
              link.mouse(at);
            }}
          />
        )}
        {show === null && <Hint>{text('remote.noProject')}</Hint>}
      </main>
    </div>
  );
}
