import { useEffect, useRef } from 'react';

export function useWhenGone(last: (() => void) | undefined): void {
  const held = useRef(last);
  useEffect(() => {
    held.current = last;
  });
  useEffect(
    () => () => {
      held.current?.();
    },
    [],
  );
}
