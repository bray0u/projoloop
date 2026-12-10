import type { Project } from '../../domain/project';
import { text } from '../../domain/strings';
import type { ScenePictures } from '../pictures/scene-pictures';
import { useScenePicture } from '../pictures/use-scene-pictures';
import { Grip } from '../ui/Grip';
import { RegionHeading } from '../ui/RegionHeading';
import type { ArrangeSessionStore } from './arrange-session';

export function ScenePicture({
  pictures,
  scene,
  className,
}: {
  pictures: ScenePictures | undefined;
  scene: string;
  className: string;
}) {
  const url = useScenePicture(pictures, scene);
  return (
    <span className={className} aria-hidden="true">
      {url !== undefined && <img src={url} alt="" draggable={false} />}
    </span>
  );
}

export function ScenesPanel({
  project,
  session,
  pictures,
}: {
  project: Project;
  session: ArrangeSessionStore;
  pictures: ScenePictures | undefined;
}) {
  return (
    <aside className="arrange-scenes" aria-label={text('arrange.scenes')}>
      <RegionHeading>{text('arrange.scenes')}</RegionHeading>
      <ul className="scene-rows rows-recess rows-tight">
        {project.scenes.map((scene) => (
          <li
            key={scene.id}
            className="scene-row"
            draggable
            aria-label={scene.name}
            onDragStart={(event) => {
              session.setState({ dragging: scene.id });
              event.dataTransfer.effectAllowed = 'copy';
              event.dataTransfer.setData('text/plain', scene.name);
            }}
            onDragEnd={() => {
              session.setState({ dragging: undefined });
            }}
          >
            <Grip />
            <ScenePicture
              pictures={pictures}
              scene={scene.id}
              className="scene-row-picture"
            />
            <span>{scene.name}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
