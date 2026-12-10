import { useStore } from 'zustand';
import { text } from '../../domain/strings';
import { ButtonGroup } from '../ui/ButtonGroup';
import { PresetsIcon } from '../ui/icons';
import { usePresets } from './presets-store';

export function ShowPresets() {
  const { shown } = usePresets();
  const on = useStore(shown);
  return (
    <ButtonGroup
      label={text('preset.show')}
      items={[
        {
          label: text('preset.show'),
          icon: <PresetsIcon />,
          pressed: on,
          onRun: () => {
            shown.save(!on);
          },
        },
      ]}
    />
  );
}
