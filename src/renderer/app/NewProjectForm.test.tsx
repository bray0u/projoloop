import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PlaceCheck, ProjectPlace } from '../../domain/bridge';
import type { PlaceApi } from './app-controller';
import { NewProjectForm } from './NewProjectForm';

const settle = () =>
  act(async () => {
    for (let step = 0; step < 10; step++) await Promise.resolve();
  });

function fakePlaces(answers: Record<string, PlaceCheck> = {}) {
  const chosen: (string | null)[] = [];
  const asked: string[] = [];
  const places: PlaceApi = {
    placeStart: () =>
      Promise.resolve({ name: 'My project', location: 'D:\\Shows' }),
    checkPlace(place) {
      asked.push(`${place.location} | ${place.name}`);
      return Promise.resolve(
        answers[place.name] ?? {
          ok: true,
          folder: `${place.location}\\${place.name}`,
          makesLocation: false,
        },
      );
    },
    chooseLocation(from) {
      asked.push(`choose from ${from}`);
      return Promise.resolve(chosen.shift() ?? null);
    },
  };
  return { places, chosen, asked };
}

async function setup(answers: Record<string, PlaceCheck> = {}) {
  const fake = fakePlaces(answers);
  const created: ProjectPlace[] = [];
  let closed = 0;
  render(
    <NewProjectForm
      places={fake.places}
      onCreate={(place) => created.push(place)}
      onClose={() => {
        closed++;
      }}
    />,
  );
  await settle();
  const name = () => screen.getByRole('textbox', { name: 'Name' });
  const location = () => screen.getByRole('textbox', { name: 'Location' });
  const create = () => screen.getByRole('button', { name: 'Create' });
  const type = async (field: HTMLElement, value: string) => {
    fireEvent.change(field, { target: { value } });
    await settle();
  };
  return {
    ...fake,
    created,
    closed: () => closed,
    name,
    location,
    create,
    type,
  };
}

describe('the New project form', () => {
  it('opens on main’s first place, the name selected so typing replaces it', async () => {
    const { name, location } = await setup();
    expect(screen.getByRole('dialog', { name: 'New project' })).toBeVisible();
    expect(name()).toHaveValue('My project');
    expect(name()).toHaveFocus();
    const input = name() as HTMLInputElement;
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 10]);
    expect(location()).toHaveValue('D:\\Shows');
  });

  it('shows the folder Create makes, and Create makes it', async () => {
    const { name, type, create, created } = await setup();
    await type(name(), 'Summer tour');
    expect(screen.getByText(/^Creates/)).toHaveTextContent(
      'Creates D:\\Shows\\Summer tour',
    );
    fireEvent.click(create());
    expect(created).toEqual([{ name: 'Summer tour', location: 'D:\\Shows' }]);
  });

  it('says when the location will be made too', async () => {
    const { name, type } = await setup({
      Tour: { ok: true, folder: 'E:\\New\\Tour', makesLocation: true },
    });
    await type(name(), 'Tour');
    expect(
      screen.getByText('This location does not exist yet: Create makes it.'),
    ).toBeVisible();
  });

  it('shows one problem under the fields, marks its field, and Create is off', async () => {
    const { name, location, type, create, created } = await setup({
      'Club 12/03': {
        ok: false,
        problem: { kind: 'character', character: '/' },
      },
      Shows: { ok: false, problem: { kind: 'location' } },
    });
    await type(name(), 'Club 12/03');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A name can’t hold "/".',
    );
    expect(name()).toHaveAttribute('aria-invalid', 'true');
    expect(location()).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText(/^Creates/)).toBeNull();
    expect(create()).toBeDisabled();
    fireEvent.keyDown(name(), { key: 'Enter' });
    expect(created).toEqual([]);

    await type(name(), 'Shows');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Type a full path, like D:\\Shows.',
    );
    expect(location()).toHaveAttribute('aria-invalid', 'true');
    expect(name()).toHaveAttribute('aria-invalid', 'false');
  });

  it('creates on Enter in either field', async () => {
    const { name, location, created } = await setup();
    fireEvent.keyDown(name(), { key: 'Enter' });
    fireEvent.keyDown(location(), { key: 'Enter' });
    expect(created).toHaveLength(2);
  });

  it('checks a typed location', async () => {
    const { location, type, asked } = await setup();
    await type(location(), 'E:\\Tour');
    expect(asked.at(-1)).toBe('E:\\Tour | My project');
    expect(screen.getByText(/^Creates/)).toHaveTextContent(
      'Creates E:\\Tour\\My project',
    );
  });

  it('keeps the focus in Location while typing there: the name is selected only when the form opens', async () => {
    const { location, type } = await setup();
    act(() => {
      location().focus();
    });
    await type(location(), 'E:\\Tour');
    expect(location()).toHaveValue('E:\\Tour');
    expect(location()).toHaveFocus();
  });

  it('Choose… starts in the typed location and puts the chosen folder in the field', async () => {
    const { location, chosen, asked } = await setup();
    chosen.push('F:\\Gigs');
    fireEvent.click(screen.getByRole('button', { name: 'Choose…' }));
    await settle();
    expect(asked).toContain('choose from D:\\Shows');
    expect(location()).toHaveValue('F:\\Gigs');
  });

  it('keeps the location when Choose… is canceled', async () => {
    const { location } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Choose…' }));
    await settle();
    expect(location()).toHaveValue('D:\\Shows');
  });

  it('Cancel and Escape close with nothing made; a press outside does not', async () => {
    const { closed, created } = await setup();
    fireEvent.mouseDown(document.querySelector('.modal-backdrop')!);
    expect(closed()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(closed()).toBe(2);
    expect(created).toEqual([]);
  });

  it('shows the answer for what is typed now, not a late answer for older text', async () => {
    const late: ((check: PlaceCheck) => void)[] = [];
    const fake = fakePlaces();
    const places: PlaceApi = {
      ...fake.places,
      checkPlace: (place) =>
        place.name === 'Slow'
          ? new Promise((resolve) => late.push(resolve))
          : fake.places.checkPlace(place),
    };
    render(
      <NewProjectForm
        places={places}
        onCreate={() => undefined}
        onClose={() => undefined}
      />,
    );
    await settle();
    const name = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Slow' } });
    await settle();
    fireEvent.change(name, { target: { value: 'Fast' } });
    await settle();
    await act(async () => {
      late[0]?.({ ok: false, problem: { kind: 'empty' } });
      await Promise.resolve();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/^Creates/)).toHaveTextContent('D:\\Shows\\Fast');
  });

  it('shows the first place of the main it has now, not a late one from before', async () => {
    let late: (place: ProjectPlace) => void = () => undefined;
    const old: PlaceApi = {
      ...fakePlaces().places,
      placeStart: () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    };
    const view = render(
      <NewProjectForm
        places={old}
        onCreate={() => undefined}
        onClose={() => undefined}
      />,
    );
    view.rerender(
      <NewProjectForm
        places={fakePlaces().places}
        onCreate={() => undefined}
        onClose={() => undefined}
      />,
    );
    await settle();
    await act(async () => {
      late({ name: 'Old', location: 'Z:\\Old' });
      await Promise.resolve();
    });
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'My project',
    );
  });
});
