import { useMemo, useRef } from 'react';

export const REGIONS = [
  'toolbar',
  'lanes',
  'canvas',
  'add',
  'inspector',
] as const;
export type Region = (typeof REGIONS)[number];

type Elements = ReadonlyMap<Region, HTMLElement>;

export function focusRegion(elements: Elements, region: Region): void {
  const element = elements.get(region);
  const inside = element?.querySelector<HTMLElement>(
    'button, select, input, [tabindex="0"]',
  );
  (inside ?? element)?.focus();
}

export function nextRegion(
  elements: Elements,
  active: Element | null,
  backward: boolean,
): Region | undefined {
  const at = REGIONS.findIndex((region) =>
    elements.get(region)?.contains(active),
  );
  const step = backward ? -1 : 1;
  const count = REGIONS.length;
  return Array.from(
    { length: count },
    (_, tried) => REGIONS[(at + step * (tried + 1) + 2 * count) % count],
  ).find((region) => region !== undefined && elements.has(region));
}

export function useRegions() {
  const elements = useRef(new Map<Region, HTMLElement>());
  return useMemo(
    () => ({
      ref: (region: Region) => (element: HTMLElement | null) => {
        if (element) elements.current.set(region, element);
        else elements.current.delete(region);
      },
      focus: (region: Region) => {
        focusRegion(elements.current, region);
      },
      cycle: (backward: boolean) => {
        const next = nextRegion(
          elements.current,
          document.activeElement,
          backward,
        );
        if (next) focusRegion(elements.current, next);
      },
    }),
    [],
  );
}
