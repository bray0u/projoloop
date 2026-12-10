import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { renderScene } from '../test-kit';
import { PreviewColumn } from './PreviewColumn';

class SizedObserver {
  constructor(
    private readonly report: (
      entries: { contentRect: DOMRectReadOnly }[],
    ) => void,
  ) {}
  observe() {
    this.report([
      { contentRect: { width: 480, height: 900 } as DOMRectReadOnly },
    ]);
  }
  disconnect() {
    return undefined;
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', SizedObserver);
});

describe('the Layers view’s arrangement', () => {
  it('goes Layers, the Inspector, then the audio block over the preview', () => {
    renderScene({ select: 'layer' });
    const view = screen.getByRole('main');
    const parts = [...view.children]
      .filter((part) => !part.matches('.column-border, .layers-toggle'))
      .map((part) => part.className);
    expect(parts).toEqual(['layers-column', 'panel inspector', 'scene-side']);
    const side = view.querySelector<HTMLElement>('.scene-side')!;
    const well = side.querySelector<HTMLElement>('.preview-well')!;
    expect(
      within(well).getByRole('img', { name: 'Preview of Scene 1' }),
    ).toBeInTheDocument();
    const audio = within(side).getByRole('region', { name: 'Audio' });
    expect(well).not.toContainElement(audio);
    expect(well.compareDocumentPosition(audio)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
    expect(side.lastElementChild).toBe(well);
  });

  it('titles the Inspector with the selection, its actions at the right', () => {
    renderScene({ select: 'layer' });
    const inspector = screen.getByRole('complementary', { name: 'Inspector' });
    const title = within(inspector).getByRole('heading', {
      level: 2,
      name: 'Layer 1',
    });
    const head = title.parentElement!;
    expect(head).toHaveClass('panel-head');
    expect(head).toBe(inspector.firstElementChild);
    expect(
      within(head).getByRole('group', { name: 'Layer actions' }),
    ).toBeVisible();
  });
});

describe('the preview column', () => {
  it('gives the picture the column’s width at the scene’s shape', () => {
    render(
      <PreviewColumn
        extent={{ width: 1920, height: 1080 }}
        preview={<span>picture</span>}
      />,
    );
    expect(screen.getByText('picture').parentElement).toHaveStyle({
      height: '260px',
    });
  });

  it('fits a tall scene in half the column’s height', () => {
    render(
      <PreviewColumn
        extent={{ width: 1080, height: 1920 }}
        preview={<span>picture</span>}
      />,
    );
    expect(screen.getByText('picture').parentElement).toHaveStyle({
      height: '450px',
    });
  });

  it('shows what it is given over the picture, and what the view puts above the well', () => {
    render(
      <PreviewColumn
        extent={{ width: 1920, height: 1080 }}
        preview={<span>picture</span>}
        over={<button type="button">Show on display…</button>}
      >
        <p>above</p>
      </PreviewColumn>,
    );
    const button = screen.getByRole('button', { name: 'Show on display…' });
    expect(button.parentElement).toHaveClass('preview-over');
    expect(button.parentElement?.parentElement).toBe(
      screen.getByText('picture').parentElement,
    );
    const above = screen.getByText('above');
    expect(above.parentElement).toHaveClass('scene-side');
    expect(above.parentElement?.firstElementChild).toBe(above);
  });

  it('has only Fullscreen over the picture when it is given nothing', () => {
    const { container } = render(
      <PreviewColumn
        extent={{ width: 1920, height: 1080 }}
        preview={<span>picture</span>}
        over={false}
      />,
    );
    expect(container.querySelector('.preview-over')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('shows the picture full screen with Fullscreen, its name in its tooltip, and leaves with it again', () => {
    const shown: Element[] = [];
    const enter = vi.fn(function (this: HTMLElement) {
      shown.push(this);
      return Promise.resolve();
    });
    const leave = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => (shown.length > leave.mock.calls.length ? shown.at(-1) : null),
    });
    HTMLElement.prototype.requestFullscreen = enter;
    document.exitFullscreen = leave;
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
      Reflect.deleteProperty(document, 'exitFullscreen');
      Reflect.deleteProperty(document, 'fullscreenElement');
    });
    render(
      <PreviewColumn
        extent={{ width: 1920, height: 1080 }}
        preview={<span>picture</span>}
      />,
    );
    const button = screen.getByRole('button', { name: 'Fullscreen' });
    expect(button).toHaveAttribute('data-tip', 'Fullscreen');
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.parentElement).toHaveClass('preview-full');
    fireEvent.click(button);
    expect(shown).toEqual([screen.getByText('picture').parentElement]);
    fireEvent.click(button);
    expect(leave).toHaveBeenCalledOnce();
    expect(enter).toHaveBeenCalledOnce();
  });

  it('changes nothing when full screen is refused', async () => {
    const refusal = Promise.reject(new TypeError('Permissions check failed'));
    const handled = vi.spyOn(refusal, 'then');
    let asked = 0;
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    HTMLElement.prototype.requestFullscreen = () => {
      asked += 1;
      return refusal;
    };
    onTestFinished(() => {
      process.off('unhandledRejection', unhandled);
      Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
    });
    render(
      <PreviewColumn
        extent={{ width: 1920, height: 1080 }}
        preview={<span>picture</span>}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));
    await new Promise((done) => setTimeout(done, 10));
    expect(asked).toBe(1);
    expect(handled).toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
    expect(document.fullscreenElement ?? null).toBeNull();
  });
});
