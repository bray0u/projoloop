import { useEffect, useRef, type ReactNode } from 'react';
import { OpenList, openListKey, placeOf, type SelectChoice } from './Select';

const WIDTH = 240;

export function PopList({
  anchor,
  label,
  value,
  choices,
  kept,
  onChoose,
  onClose,
  children,
}: {
  anchor: { top: number; bottom: number; left: number };
  label: string;
  value: string;
  choices: readonly SelectChoice[];
  kept: string;
  onChoose: (value: string) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Element)) return;
      if (box.current?.contains(target) || target.closest(kept)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [kept, onClose]);
  return (
    <div
      ref={box}
      className="pop-list"
      style={placeOf({ ...anchor, width: WIDTH }, window.innerHeight)}
      onKeyDown={(event) => {
        openListKey(event, onClose);
      }}
    >
      <OpenList
        labelledBy={undefined}
        label={label}
        lines={choices}
        value={value}
        onShow={undefined}
        onChoose={onChoose}
      />
      {children ? <div className="pop-list-more">{children}</div> : null}
    </div>
  );
}
