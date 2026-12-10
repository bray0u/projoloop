import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AddButton } from './AddButton';
import { Button } from './Button';
import { Grip } from './Grip';
import { Hint } from './Hint';
import * as icons from './icons';
import { PanelHead } from './PanelHead';
import { RegionHeading } from './RegionHeading';

describe('the kit’s small parts', () => {
  it('an add control is a raised button with the add look', () => {
    render(<AddButton className="add-output">+ Output</AddButton>);
    expect(screen.getByRole('button', { name: '+ Output' })).toHaveClass(
      'btn',
      'btn-normal',
      'recessed',
      'add',
      'add-output',
    );
  });

  it('an add control under a list is the low one, with no recess', () => {
    render(
      <AddButton under aria-label="Add effect to Layer 1">
        + Effect
      </AddButton>,
    );
    const button = screen.getByRole('button', {
      name: 'Add effect to Layer 1',
    });
    expect(button).toHaveClass('btn-quiet', 'add', 'add-under');
    expect(button).not.toHaveClass('recessed');
    expect(button).toHaveTextContent('+ Effect');
  });

  it('a hint is a paragraph of the hint look and keeps what it is given', () => {
    render(
      <Hint id="why" className="map-hint">
        No output yet.
      </Hint>,
    );
    const hint = screen.getByText('No output yet.');
    expect(hint.tagName).toBe('P');
    expect(hint).toHaveClass('hint', 'map-hint');
    expect(hint).not.toHaveClass('warns');
    expect(hint).toHaveAttribute('id', 'why');
  });

  it('a grip with no label is hidden from assistive technology', () => {
    render(<Grip tip="Alt+Up, Alt+Down" draggable />);
    const grip = document.querySelector('.grip');
    expect(grip?.tagName).toBe('SPAN');
    expect(grip).toHaveAttribute('aria-hidden', 'true');
    expect(grip).toHaveAttribute('data-tip', 'Alt+Up, Alt+Down');
    expect(grip).toHaveAttribute('draggable', 'true');
    expect(grip).toHaveTextContent('⋮⋮');
  });

  it('a grip with a label is a button that never submits', () => {
    render(<Grip label="Move Mask 1" tip="Alt+Up" className="narrow" />);
    const grip = screen.getByRole('button', { name: 'Move Mask 1' });
    expect(grip).toHaveClass('grip', 'narrow');
    expect(grip).toHaveAttribute('type', 'button');
    expect(grip).toHaveAttribute('data-tip', 'Alt+Up');
  });

  it('a region heading is small capitals at the level asked', () => {
    render(
      <>
        <RegionHeading>Inputs</RegionHeading>
        <RegionHeading level={4} className="wide" id="outs">
          Outputs
        </RegionHeading>
      </>,
    );
    expect(
      screen.getByRole('heading', { level: 3, name: 'Inputs' }),
    ).toHaveClass('region-heading');
    const outputs = screen.getByRole('heading', { level: 4, name: 'Outputs' });
    expect(outputs).toHaveClass('region-heading', 'wide');
    expect(outputs).toHaveAttribute('id', 'outs');
  });

  it('a panel head names its container and holds Row-size buttons', () => {
    render(
      <PanelHead title="Layers" id="layers-title">
        <Button>+ Layer</Button>
      </PanelHead>,
    );
    const title = screen.getByRole('heading', { level: 2, name: 'Layers' });
    expect(title).toHaveClass('region-heading');
    expect(title).toHaveAttribute('id', 'layers-title');
    expect(title.parentElement).toHaveClass('panel-head');
    expect(screen.getByRole('button', { name: '+ Layer' })).toHaveClass(
      'recess-row',
    );
  });

  it('a large button says so, a normal one does not', () => {
    render(
      <>
        <Button size="large">Create</Button>
        <Button>Open</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Create' })).toHaveClass(
      'btn-large',
      'recess-lone',
    );
    expect(screen.getByRole('button', { name: 'Open' })).not.toHaveClass(
      'btn-large',
    );
  });

  it('an icon is decoration: hidden, so the button around it carries the name', () => {
    for (const [name, Icon] of Object.entries(icons)) {
      const { unmount } = render(
        <Button aria-label={name}>
          <Icon />
        </Button>,
      );
      const button = screen.getByRole('button');
      expect(button.querySelector('svg'), name).toHaveAttribute(
        'aria-hidden',
        'true',
      );
      expect(button, name).toHaveAccessibleName(name);
      unmount();
    }
  });
});
