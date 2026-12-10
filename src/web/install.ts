import { version } from '../../package.json';
import { SAMPLE_NAME, sampleProject } from './sample-project';
import { createStandIn } from './stand-in';

window.projoloop = createStandIn(
  { name: SAMPLE_NAME, project: sampleProject() },
  version,
);

Object.assign(window, {
  queryLocalFonts: () =>
    Promise.resolve(
      ['Arial', 'Georgia', 'Verdana'].map((family) => ({ family })),
    ),
});
