import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeysSheet, placeOfFocus, ShellKeys } from './KeysSheet';
import type { KeyGroup } from '../../domain/app-keys';
import type { Workspace } from '../../domain/workspaces';

function open(props: Partial<Parameters<typeof KeysSheet>[0]> = {}) {
  const onClose = vi.fn();
  const onBindings = vi.fn();
  render(
    <KeysSheet
      first="timeline"
      onAir={false}
      mac={false}
      onClose={onClose}
      onBindings={onBindings}
      {...props}
    />,
  );
  return { onClose, onBindings };
}

const groupLines = () =>
  screen
    .getAllByRole('button', { expanded: true })
    .concat(screen.getAllByRole('button', { expanded: false }))
    .map((line) => line.textContent);

const openGroups = () =>
  screen
    .getAllByRole('button', { expanded: true })
    .map((line) => line.textContent.replace(/[▾▸]/g, ''));

const group = (name: string) => screen.getByRole('region', { name });

describe('KeysSheet', () => {
  it('opens the place first, then Everywhere, the other groups folded', () => {
    open();
    expect(openGroups()).toEqual(['Timeline', 'Everywhere']);
    expect(
      screen
        .getAllByRole('button', { expanded: false })
        .map((line) => line.textContent.replace(/[▾▸]/g, '')),
    ).toEqual([
      'Layers and effects',
      'Inspector',
      'Map',
      'Arrange tracks',
      'Stage',
      'Output window',
      'Settings',
    ]);
    expect(groupLines()).toHaveLength(9);
  });

  it('opens Everywhere alone when no place held the focus', () => {
    open({ first: undefined });
    expect(openGroups()).toEqual(['Everywhere']);
  });

  it('shows each key as keycaps beside what it does', () => {
    open();
    const save = within(group('Everywhere')).getByText('Save').closest('li');
    expect(
      [...(save?.querySelectorAll('.keycap') ?? [])].map(
        (cap) => cap.textContent,
      ),
    ).toEqual(['Ctrl', 'S']);
  });

  it('parts the chords of one key with a slash', () => {
    open();
    const redo = within(group('Everywhere')).getByText('Redo').closest('li');
    expect(redo?.querySelector('.keys-caps')?.textContent).toBe(
      'CtrlY/CtrlShiftZ',
    );
  });

  it('lists the Timeline under its headings, the mouse last', () => {
    open();
    const headings = within(group('Timeline'))
      .getAllByRole('heading')
      .map((heading) => heading.textContent);
    expect(headings).toEqual([
      'Anywhere in the Timeline',
      'On the lanes',
      'On the lane names',
      'Mouse',
    ]);
    const pan = within(group('Timeline')).getByText('Pan').closest('li');
    expect(pan?.textContent).toContain('drag');
  });

  it('writes Cmd on macOS', () => {
    open({ mac: true });
    const save = within(group('Everywhere')).getByText('Save').closest('li');
    expect(save?.querySelector('.keycap')?.textContent).toBe('⌘');
  });

  it('says Prepare does not open On Air', () => {
    open({ onAir: true });
    expect(within(group('Everywhere')).getByText('(not On Air)')).toBeTruthy();
  });

  it('opens and folds a group on its line', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Map/ }));
    expect(openGroups()).toContain('Map');
    fireEvent.click(screen.getByRole('button', { name: /^Timeline/ }));
    expect(openGroups()).not.toContain('Timeline');
  });

  it('leaves the standard keys off', () => {
    open();
    expect(screen.queryByText('Confirm')).toBeNull();
  });

  it('opens the bindings from Your bindings…', () => {
    const { onBindings } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Your bindings…' }));
    expect(onBindings).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', () => {
    const { onClose } = open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('takes the focus from the place behind it, on its first group, so Escape reaches it', () => {
    const behind = document.body.appendChild(document.createElement('button'));
    behind.focus();
    const { onClose } = open();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Timeline/ }),
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    behind.remove();
  });
});

describe('ShellKeys', () => {
  const saveCap = (userAgent: string) => {
    const agent = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue(userAgent);
    const { unmount } = render(
      <ShellKeys
        shell={{
          modal: 'keys',
          keysFirst: undefined,
          setModal: vi.fn(),
          openSettings: vi.fn(),
        }}
        onAir={false}
        view={undefined}
      />,
    );
    const save = within(group('Everywhere')).getByText('Save').closest('li');
    const cap = save?.querySelector('.keycap')?.textContent;
    unmount();
    agent.mockRestore();
    return cap;
  };

  it('writes Cmd on a Mac and Ctrl elsewhere', () => {
    expect(saveCap('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')).toBe('⌘');
    expect(saveCap('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Ctrl');
  });

  const shellOn = (
    keysFirst: KeyGroup | undefined,
    view: Workspace | undefined,
  ) =>
    render(
      <ShellKeys
        shell={{
          modal: 'keys',
          keysFirst,
          setModal: vi.fn(),
          openSettings: vi.fn(),
        }}
        onAir={false}
        view={view}
      />,
    );

  it.each([
    ['map', 'Map'],
    ['run', 'Arrange tracks'],
    ['prepare', 'Layers and effects'],
  ] as const)(
    'opens on the group of the %s view when the focus held no place',
    (view, name) => {
      shellOn(undefined, view);
      expect(openGroups()).toEqual([name, 'Everywhere']);
    },
  );

  it('keeps the place of the focus over the view', () => {
    shellOn('timeline', 'map');
    expect(openGroups()).toEqual(['Timeline', 'Everywhere']);
  });

  it('opens Everywhere alone on the start screen, with no Your bindings…', () => {
    shellOn(undefined, undefined);
    expect(openGroups()).toEqual(['Everywhere']);
    expect(screen.queryByRole('button', { name: 'Your bindings…' })).toBeNull();
  });
});

describe('placeOfFocus', () => {
  function inside(html: string): Element | null {
    document.body.innerHTML = html;
    return document.querySelector('[data-focus]');
  }

  it.each([
    [
      '<section class="timeline-view"><button data-focus></button></section>',
      'timeline',
    ],
    ['<div class="layers-column"><button data-focus></button></div>', 'layers'],
    [
      '<div class="map-view"><div class="inspector"><button data-focus></button></div></div>',
      'map',
    ],
    [
      '<div class="prepare"><div class="panel inspector"><button data-focus></button></div></div>',
      'inspector',
    ],
    [
      '<div class="arrange-tracks"><button data-focus></button></div>',
      'tracks',
    ],
    ['<svg class="arrange-stage"><g data-focus></g></svg>', 'stage'],
    [
      '<section class="settings"><button data-focus></button></section>',
      'settings',
    ],
  ])('reads the place around the focus: %s', (html, place) => {
    expect(placeOfFocus(inside(html))).toBe(place);
  });

  it('finds no place outside them', () => {
    expect(
      placeOfFocus(inside('<button data-focus></button>')),
    ).toBeUndefined();
    expect(placeOfFocus(null)).toBeUndefined();
  });

  it('finds no place in a hidden view, where the focus stays after a view switch', () => {
    expect(
      placeOfFocus(
        inside(
          '<div class="workspace" hidden><div class="inspector"><button data-focus></button></div></div>',
        ),
      ),
    ).toBeUndefined();
  });
});
