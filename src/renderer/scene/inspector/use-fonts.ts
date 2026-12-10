import { useEffect } from 'react';
import { useStore } from 'zustand';
import type { FontLibrary, Fonts } from '../../media/font-library';

const NO_FONTS: Fonts = {
  installed: undefined,
  added: undefined,
  revision: 0,
};
const NO_LIBRARY: FontLibrary['state'] = {
  getState: () => NO_FONTS,
  getInitialState: () => NO_FONTS,
  subscribe: () => () => undefined,
};

export function useFonts(
  library: FontLibrary | undefined,
  wanted = true,
): Fonts {
  useEffect(() => {
    if (wanted) void library?.listed();
  }, [library, wanted]);
  return useStore(library?.state ?? NO_LIBRARY);
}
