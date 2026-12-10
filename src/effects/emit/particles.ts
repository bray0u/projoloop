import { emitterSettings } from '../emitter';
import { emitterEffect } from '../format';

export default emitterEffect({
  id: 'emit.particles',
  version: 1,
  family: 'emit',
  name: 'Particles',
  about: 'Bright parts give off glowing particles',
  picture:
    'radial-gradient(circle at 22% 34%, #ffe9b0 0 2px, rgb(255 200 120 / 40%) 3px, transparent 7px), radial-gradient(circle at 46% 66%, #fff 0 3px, rgb(255 190 110 / 45%) 4px, transparent 10px), radial-gradient(circle at 71% 28%, #ffd27a 0 1px, rgb(255 160 80 / 40%) 2px, transparent 6px), radial-gradient(circle at 84% 58%, #fff 0 2px, rgb(255 210 140 / 45%) 3px, transparent 8px), radial-gradient(ellipse at 50% 110%, #c2612b 0, transparent 60%), #15171b',
  settings: emitterSettings({
    amount: 300,
    born: 'bright',
    motion: 'drift',
    'speed-heights-per-second': 0.15,
    spread: 20,
    drag: 1,
    turbulence: 0.3,
    shape: 'dot',
    'core-radius-heights': 0.003,
    'glow-core-sizes': 3,
    brightness: 1.5,
    opacity: 1,
    blend: 'add',
    life: 2,
    variation: 0.3,
    'end-size': 1,
  }),
  resetLabel: 'Start over',
});
