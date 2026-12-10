import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ThemeApi } from '../../domain/bridge';
import {
  shownTheme,
  type Theme,
  type ThemeChoice,
  type ThemeState,
} from '../../domain/theme';

export interface ThemeView {
  state: ThemeState | undefined;
  picked: Theme | undefined;
}

export interface ThemeStore extends Pick<
  StoreApi<ThemeView>,
  'getState' | 'getInitialState' | 'subscribe'
> {
  pick(theme: Theme): void;
  confirm(): void;
  choose(choice: ThemeChoice): void;
}

export function themeOf({ state, picked }: ThemeView): Theme | undefined {
  return state && (picked ?? shownTheme(state));
}

export function createThemeStore(api: ThemeApi, root: HTMLElement): ThemeStore {
  const store = createStore<ThemeView>(() => ({
    state: undefined,
    picked: undefined,
  }));
  store.subscribe((view) => {
    const theme = themeOf(view);
    if (theme) root.dataset['theme'] = theme;
  });
  const arrived = (state: ThemeState) => {
    store.setState(
      state.choice === null ? { state } : { state, picked: undefined },
    );
  };
  api.onThemeChanged(arrived);
  void api.theme().then(arrived);
  const choose = (choice: ThemeChoice) => {
    const { state } = store.getState();
    if (!state) return;
    arrived({ ...state, choice });
    void api.chooseTheme(choice);
  };
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    pick(theme) {
      store.setState({ picked: theme });
    },
    confirm() {
      const choice = themeOf(store.getState());
      if (choice) choose(choice);
    },
    choose,
  };
}
