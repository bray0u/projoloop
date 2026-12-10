import { useEffect } from 'react';

export function usePressOutside(
  open: boolean,
  area: React.RefObject<HTMLElement | null>,
  kept: string,
  close: () => void,
): void {
  useEffect(() => {
    if (!open) return undefined;
    const onPress = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Element)) return;
      if (!area.current?.contains(target)) return;
      if (target.closest(kept)) return;
      close();
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [open, area, kept, close]);
}
