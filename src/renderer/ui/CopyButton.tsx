import { useEffect, useState } from 'react';
import { text } from '../../domain/strings';
import { ButtonGroup, type GroupAction } from './ButtonGroup';
import { ConfirmIcon, CopyIcon } from './icons';

export const COPIED_MS = 1500;

export function useCopyAction(
  copied: () => string | undefined,
  waiting?: string,
): GroupAction {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => {
      setDone(false);
    }, COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [done]);
  return {
    id: 'copy',
    label: text(done ? 'cost.copied' : 'cost.copy'),
    icon: done ? <ConfirmIcon /> : <CopyIcon />,
    done,
    unavailable: waiting,
    onRun: () => {
      const value = copied();
      if (value === undefined) return;
      void navigator.clipboard.writeText(value).then(
        () => {
          setDone(true);
        },
        () => {
          setDone(false);
        },
      );
    },
  };
}

export function CopyButton({
  label,
  copied,
  waiting,
}: {
  label: string;
  copied: () => string | undefined;
  waiting?: string | undefined;
}) {
  const copy = useCopyAction(copied, waiting);
  return <ButtonGroup label={label} items={[copy]} />;
}
