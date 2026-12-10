import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

const folded = createStore<Readonly<Record<string, true>>>(() => ({}));

export function useFold(key: string): [open: boolean, toggle: () => void] {
  const open = useStore(folded, (state) => state[key] !== true);
  const toggle = () => {
    const { [key]: was, ...others } = folded.getState();
    folded.setState(was ? others : { ...others, [key]: true }, true);
  };
  return [open, toggle];
}

export function unfoldAllForTests(): void {
  folded.setState({}, true);
}
