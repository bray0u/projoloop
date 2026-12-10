import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Edit } from '../../domain/edits';
import type { EffectId, LayerId } from '../../domain/project';
import { text } from '../../domain/strings';
import type { SessionStore } from '../app/session-store';
import type { RenderClient } from '../render-client';
import { useWorkerCanvas } from '../worker-canvas';
import { ButtonGroup } from '../ui/ButtonGroup';
import type { PickerCard } from '../ui/card-search';
import type { CardPreview } from '../ui/CardPicker';
import { fit, useBox } from '../ui/fit-box';
import { MaskIcon } from '../ui/icons';

export interface TrialPreviewRoom {
  client: Pick<RenderClient, 'attach' | 'shaderStill'>;
  session: Pick<SessionStore, 'setTrial'>;
  extent: { width: number; height: number };
}

const TrialPreviewContext = createContext<TrialPreviewRoom | undefined>(
  undefined,
);

export const TrialPreviewProvider = TrialPreviewContext.Provider;

export function useTrialRoom(): TrialPreviewRoom | undefined {
  return useContext(TrialPreviewContext);
}

function TrialCanvas({
  client,
  extent,
  name,
}: {
  client: TrialPreviewRoom['client'];
  extent: TrialPreviewRoom['extent'];
  name: string;
}) {
  const canvasRef = useWorkerCanvas(client);
  const well = useBox();
  const shown = fit(well.box, extent.width / extent.height);
  return (
    <div className="trial-well" ref={well.ref}>
      <canvas
        ref={canvasRef}
        className="trial-canvas"
        style={{
          width: `${String(shown.width)}px`,
          height: `${String(shown.height)}px`,
        }}
        role="img"
        aria-label={text('picker.preview', { name })}
      />
    </div>
  );
}

function MaskSwitch({ on, onSwitch }: { on: boolean; onSwitch: () => void }) {
  return (
    <ButtonGroup
      label={text('mask.show')}
      items={[
        {
          label: text('mask.show'),
          icon: <MaskIcon />,
          pressed: on,
          onRun: onSwitch,
        },
      ]}
    />
  );
}

function TrialPane({
  room,
  card,
  maskSwitch,
}: {
  room: TrialPreviewRoom;
  card: PickerCard | undefined;
  maskSwitch: ReactNode;
}) {
  const name = card?.name ?? '';
  return (
    <section className="trial-pane" aria-label={text('picker.preview.title')}>
      <div className="trial-words">
        <div>
          <p className="trial-name">{name}</p>
          <p className="trial-about">{card?.about}</p>
        </div>
        {maskSwitch}
      </div>
      <TrialCanvas client={room.client} extent={room.extent} name={name} />
    </section>
  );
}

function useSessionTrial(
  session: TrialPreviewRoom['session'] | undefined,
  shown: string | undefined,
  mask: EffectId | LayerId | undefined,
  trialOf: RefObject<((id: string) => Edit | undefined) | undefined>,
): void {
  useEffect(() => {
    session?.setTrial({
      edit: shown === undefined ? undefined : trialOf.current?.(shown),
      modal: true,
      mask,
    });
  }, [session, shown, mask, trialOf]);
  useEffect(
    () => () => {
      session?.setTrial(undefined);
    },
    [session],
  );
}

export function useTrialPreview(
  trialOf: ((id: string) => Edit | undefined) | undefined,
  masks?: EffectId | LayerId,
): CardPreview | undefined {
  const context = useContext(TrialPreviewContext);
  const room = trialOf ? context : undefined;
  const [maskShown, setMaskShown] = useState(false);
  const [shown, setShown] = useState<string>();
  const latest = useRef(trialOf);
  latest.current = trialOf;
  useSessionTrial(room?.session, shown, maskShown ? masks : undefined, latest);
  if (!room) return undefined;
  const maskSwitch = masks !== undefined && (
    <MaskSwitch
      on={maskShown}
      onSwitch={() => {
        setMaskShown(!maskShown);
      }}
    />
  );
  return {
    onShow: setShown,
    side: (card) => (
      <TrialPane room={room} card={card} maskSwitch={maskSwitch} />
    ),
  };
}
