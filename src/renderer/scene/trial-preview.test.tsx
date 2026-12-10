import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../../domain/edits';
import { addMask } from '../../domain/mask-edits';
import { createNewProject } from '../../domain/new-project';
import type { MaskId } from '../../domain/project';
import { sequentialIds } from '../../domain/test-ids';
import { trialProject } from '../../domain/trial';
import { createSessionStore } from '../app/session-store';
import { EffectPicker } from './inspector/EffectPicker';
import { MaskPicker } from './inspector/MaskPicker';
import { TrialPreviewProvider } from './trial-preview';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
    },
  );
});

const project = createNewProject(sequentialIds());
const layer = project.scenes[0]!.layers[0]!;
const MASK = '00000000-0000-4000-8000-0000000000bb' as MaskId;

function setup() {
  const session = createSessionStore();
  const release = vi.fn();
  const attach = vi.fn(() => ({ resize: vi.fn(), release }));
  const view = render(
    <TrialPreviewProvider
      value={{
        client: { attach },
        session,
        extent: { width: 1920, height: 1080 },
      }}
    >
      <MaskPicker
        target="Layer 1"
        trial={{ of: (kind) => addMask(layer.id, kind, MASK), owner: layer.id }}
        onChoose={vi.fn()}
        onCancel={vi.fn()}
      />
    </TrialPreviewProvider>,
  );
  const trial = () => session.getState().trial;
  const tried = () => {
    const edit: Edit | undefined = trial()?.edit;
    const made = edit && trialProject(project, edit);
    return made?.scenes[0]?.layers[0]?.masks.at(-1)?.definitionId;
  };
  const pane = () => screen.getByRole('region', { name: 'Preview' });
  return { view, trial, tried, pane, attach, release };
}

const cards = () =>
  within(document.querySelector<HTMLElement>('.card-grid')!).getAllByRole(
    'button',
  );

describe('a picker’s own preview', () => {
  it('fits the scene’s shape in its 16:9 well: a tall scene stays narrow', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(
          private readonly tell: (
            entries: { contentRect: DOMRectReadOnly }[],
          ) => void,
        ) {}
        observe() {
          this.tell([
            { contentRect: { width: 320, height: 180 } as DOMRectReadOnly },
          ]);
        }
        disconnect() {
          return undefined;
        }
      },
    );
    const session = createSessionStore();
    render(
      <TrialPreviewProvider
        value={{
          client: { attach: () => ({ resize: vi.fn(), release: vi.fn() }) },
          session,
          extent: { width: 1080, height: 1920 },
        }}
      >
        <MaskPicker
          target="Layer 1"
          trial={{
            of: (kind) => addMask(layer.id, kind, MASK),
            owner: layer.id,
          }}
          onChoose={vi.fn()}
          onCancel={vi.fn()}
        />
      </TrialPreviewProvider>,
    );
    const canvas = screen.getByRole('img', { name: /^Preview with / });
    expect(canvas.style.height).toBe('180px');
    expect(canvas.style.width).toBe('101.25px');
  });

  it('tries the first card at once, in the modal: Prepare keeps its picture', () => {
    const { trial, tried, pane, attach } = setup();
    expect(trial()?.modal).toBe(true);
    expect(trial()?.mask).toBeUndefined();
    const first = cards()[0]!;
    expect(tried()).toBeDefined();
    expect(
      within(pane()).getByText(first.querySelector('.card-name')!.textContent),
    ).toBeInTheDocument();
    expect(attach).toHaveBeenCalledTimes(1);
  });

  it('tries the hovered card, and names it on the picture', () => {
    const { tried, pane } = setup();
    const before = tried();
    const other = cards()[1]!;
    fireEvent.mouseEnter(other);
    expect(tried()).not.toBe(before);
    const name = other.querySelector('.card-name')!.textContent;
    expect(
      within(pane()).getByRole('img', { name: `Preview with ${name}` }),
    ).toBeInTheDocument();
  });

  it('Show mask shows the masks of the layer, and starts off', () => {
    const { trial, pane } = setup();
    const show = within(pane()).getByRole('button', { name: 'Show mask' });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(show);
    expect(trial()?.mask).toBe(layer.id);
    expect(show).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(show);
    expect(trial()?.mask).toBeUndefined();
  });

  it('ends the trial and frees the canvas once the picker closes', () => {
    const { view, trial, release } = setup();
    view.unmount();
    expect(trial()).toBeUndefined();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('is not there outside the Scene view, nor without a trial', () => {
    render(
      <EffectPicker
        layer={layer}
        extent={{ width: 1920, height: 1080 }}
        onChoose={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    const session = createSessionStore();
    render(
      <TrialPreviewProvider
        value={{
          client: { attach: vi.fn() },
          session,
          extent: { width: 1920, height: 1080 },
        }}
      >
        <MaskPicker target="Layer 1" onChoose={vi.fn()} onCancel={vi.fn()} />
      </TrialPreviewProvider>,
    );
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(session.getState().trial).toBeUndefined();
  });
});
