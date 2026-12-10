import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { allTargets, newBinding } from '../../domain/bindings';
import {
  KEYBOARD,
  type BindingId,
  type Control,
} from '../../domain/definitions/controls';
import { controlKey, STANDARD_PAD, type ViewControl } from './controller-view';
import { DEFAULT_DEAD_ZONE, type ZonedControl } from '../../domain/dead-zones';
import { GamepadView } from './GamepadView';
import { newProject } from '../test-kit';

const spec = allTargets(newProject())[0]!;
const binding = (control: Control) =>
  newBinding({
    id: '00000000-0000-4000-8000-000000000090' as BindingId,
    controller: KEYBOARD,
    control,
    spec,
  });

function controls(change: Record<string, Partial<ViewControl>>): ViewControl[] {
  return STANDARD_PAD.map((control) => {
    const key = controlKey(control);
    return {
      control,
      key,
      raw: undefined,
      pressed: false,
      bindings: [],
      ...change[key],
    };
  });
}

const axis = (index: number) => controlKey({ type: 'axis', index });
const button = (index: number) => controlKey({ type: 'button', index });

function shown(
  change: Record<string, Partial<ViewControl>>,
  zone: (control: ZonedControl) => number = (control) =>
    DEFAULT_DEAD_ZONE[control.type],
) {
  const pointed: (string | undefined)[] = [];
  const picked: string[] = [];
  const { container } = render(
    <GamepadView
      controls={controls(change)}
      marks={{
        boundText: () => 'Opacity',
        onPoint: (key) => pointed.push(key),
        onPick: (key) => picked.push(key),
      }}
      zone={zone}
    />,
  );
  const titled = (name: string) =>
    [...container.querySelectorAll('g')].find(
      (group) => group.getAttribute('data-tip') === name,
    );
  return { container, titled, pointed, picked };
}

describe('the game controller picture', () => {
  it('is one labeled picture with every standard control', () => {
    shown({});
    expect(
      screen.getByRole('group', { name: 'Game controller picture' }),
    ).toBeInTheDocument();
    for (const label of ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT']) {
      expect(screen.getAllByText(label, { selector: 'text' })).toHaveLength(1);
    }
  });

  it('lights a pressed button and marks a bound one, with its tooltip', () => {
    const { titled } = shown({
      [button(0)]: { pressed: true, raw: 1 },
      [button(1)]: { bindings: [binding({ type: 'button', index: 1 })] },
    });
    expect(titled('A: not bound')).toHaveClass('on');
    expect(titled('A: not bound')).not.toHaveClass('bound');
    expect(titled('B → Opacity')).toHaveClass('bound');
  });

  it('points at a bound control’s bindings on hover and focus, and goes to them when chosen', () => {
    const { titled, pointed, picked } = shown({
      [button(1)]: { bindings: [binding({ type: 'button', index: 1 })] },
    });
    const bound = screen.getByRole('button', { name: 'B → Opacity' });
    expect(bound).toBe(titled('B → Opacity'));
    expect(bound).toHaveAttribute('tabindex', '0');
    fireEvent.mouseEnter(bound);
    fireEvent.mouseLeave(bound);
    fireEvent.focus(bound);
    fireEvent.blur(bound);
    expect(pointed).toEqual([button(1), undefined, button(1), undefined]);
    fireEvent.click(bound);
    fireEvent.keyDown(bound, { key: 'Enter' });
    fireEvent.keyDown(bound, { key: ' ' });
    fireEvent.keyDown(bound, { key: 'a' });
    expect(picked).toEqual([button(1), button(1), button(1)]);
    const free = titled('A: not bound')!;
    expect(free).not.toHaveAttribute('role');
    expect(free).not.toHaveAttribute('tabindex');
    fireEvent.mouseEnter(free);
    fireEvent.click(free);
    expect(pointed).toHaveLength(4);
    expect(picked).toHaveLength(3);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('fills a trigger by how far it is pressed', () => {
    const { titled } = shown({ [button(7)]: { pressed: true, raw: 0.5 } });
    const fill = titled('Right trigger: not bound')?.querySelector('rect.fill');
    expect(fill).toHaveAttribute('height', '11');
  });

  it('moves a stick with its axes, lit past the dead zone, marked by a bound axis', () => {
    const { titled, container } = shown({
      [axis(0)]: { raw: 1 },
      [axis(1)]: {
        raw: -0.5,
        bindings: [binding({ type: 'axis', index: 1 })],
      },
    });
    const stick = titled('Left stick vertical → Opacity');
    expect(stick).toHaveClass('stick', 'on', 'bound');
    expect(stick?.querySelector('circle')).toHaveAttribute('cx', '114');
    const still = [...container.querySelectorAll('g.stick')].find(
      (group) => group !== stick,
    );
    expect(still).not.toHaveClass('on');
  });

  it('lights a stick or trigger only outside its own dead zone', () => {
    const wide = (control: ZonedControl) =>
      control.type === 'axis' ? 0.5 : 0.4;
    const left = (zone?: (control: ZonedControl) => number) => {
      const { container } = shown(
        { [axis(0)]: { raw: 0.3 }, [button(6)]: { raw: 0.3, pressed: true } },
        zone,
      );
      const [stick] = container.querySelectorAll('g.stick');
      const trigger = [...container.querySelectorAll('g.pad-control')].find(
        (group) => group.querySelector('text')?.textContent === 'LT',
      );
      return { stick, trigger };
    };
    const lit = left();
    expect(lit.stick).toHaveClass('on');
    expect(lit.trigger).toHaveClass('on');
    cleanup();
    const quiet = left(wide);
    expect(quiet.stick).not.toHaveClass('on');
    expect(quiet.trigger).not.toHaveClass('on');
  });
});
