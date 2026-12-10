import { createContext, useContext } from 'react';

export type FirstFocusPlace = 'change-source';

export interface FirstFocus {
  take(place: FirstFocusPlace): boolean;
}

export function createFirstFocus(
  place: FirstFocusPlace | undefined,
): FirstFocus {
  let waiting = place;
  return {
    take(asked) {
      if (waiting !== asked) return false;
      waiting = undefined;
      return true;
    },
  };
}

const FirstFocusContext = createContext<FirstFocus | undefined>(undefined);

export const FirstFocusProvider = FirstFocusContext.Provider;

export function useFirstFocus(
  place: FirstFocusPlace,
): (element: HTMLElement | null) => void {
  const first = useContext(FirstFocusContext);
  return (element) => {
    if (element && first?.take(place)) element.focus();
  };
}
