import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OscApi, OscStatus } from '../../domain/osc';
import { createOscStore } from '../app/osc-store';
import type { TestRow } from '../controls/controls-runtime';
import { OscLast, OscSettings } from './OscPanel';

async function setup(
  options: {
    status?: OscStatus;
    last?: TestRow;
    disabled?: boolean;
    part?: 'settings' | 'last';
  } = {},
) {
  const sets: unknown[] = [];
  const status: OscStatus = options.status ?? {
    on: false,
    port: 8000,
    state: 'off',
    address: null,
  };
  const api: OscApi = {
    oscStatus: () => Promise.resolve(status),
    setOsc: (settings) => {
      sets.push(settings);
      return Promise.resolve({ ...status, ...settings });
    },
    onOscChanged: () => () => undefined,
    onOscMessage: () => () => undefined,
  };
  const osc = createOscStore(api);
  await act(async () => {
    await Promise.resolve();
  });
  const view = render(
    options.part === 'last' ? (
      <OscLast osc={osc} last={options.last} />
    ) : (
      <OscSettings osc={osc} disabled={options.disabled ?? false} />
    ),
  );
  return { sets, osc, ...view };
}

const on = (port = 8000): OscStatus => ({
  on: true,
  port,
  state: 'listening',
  address: '192.168.1.20',
});

describe('the OSC settings', () => {
  it('is off by default and shows no address', async () => {
    await setup();
    expect(screen.getByRole('button', { name: 'Off' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText('Send to')).toBeNull();
    expect(screen.queryByText('Last message')).toBeNull();
  });

  it('turns on from the switch, keeping the port', async () => {
    const { sets } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'On' }));
    expect(sets).toEqual([{ on: true, port: 8000 }]);
  });

  it('turns off from the switch', async () => {
    const { sets } = await setup({ status: on() });
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(sets).toEqual([{ on: false, port: 8000 }]);
  });

  it('says where to send while listening, with the network warning', async () => {
    await setup({ status: on(9100) });
    expect(screen.getByText('Send to')).toBeVisible();
    expect(screen.getByText('192.168.1.20:9100')).toBeVisible();
    expect(
      screen.getByText(/Anyone on this network can send to this port/),
    ).toBeVisible();
    expect(screen.queryByText('Last message')).toBeNull();
  });

  it('changes the port, and refuses one out of range', async () => {
    const { sets } = await setup({ status: on() });
    const box = screen.getByRole('textbox', { name: 'Port' });
    fireEvent.change(box, { target: { value: '9000' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(sets).toEqual([{ on: true, port: 9000 }]);
    fireEvent.change(box, { target: { value: '80' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(sets).toHaveLength(1);
    expect(screen.getByRole('alert')).toBeVisible();
  });

  it('takes the first and last port, and refuses the ones beside them', async () => {
    const { sets } = await setup({ status: on() });
    const box = screen.getByRole('textbox', { name: 'Port' });
    const type = (value: string) => {
      fireEvent.change(box, { target: { value } });
      fireEvent.keyDown(box, { key: 'Enter' });
    };
    type('1024');
    type('65535');
    expect(sets).toEqual([
      { on: true, port: 1024 },
      { on: true, port: 65535 },
    ]);
    expect(screen.queryByRole('alert')).toBeNull();
    for (const refused of ['1023', '65536', '8000.5']) {
      type(refused);
      expect(screen.getByRole('alert')).toBeVisible();
    }
    expect(sets).toHaveLength(2);
  });

  it('says when the port is in use by another program', async () => {
    await setup({ status: { ...on(8000), state: 'busy', address: null } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Port 8000 is in use by another program: choose another port.',
    );
    expect(screen.queryByText('Send to')).toBeNull();
  });

  it('changes nothing On Air', async () => {
    await setup({ status: on(), disabled: true });
    expect(screen.getByRole('textbox', { name: 'Port' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled();
  });
});

describe('the OSC line in Controllers', () => {
  it('shows the last message, or that none came, and no switch', async () => {
    const { unmount } = await setup({ status: on(), part: 'last' });
    expect(screen.getByText('None yet')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'On' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Port' })).toBeNull();
    unmount();
    await setup({
      status: on(),
      part: 'last',
      last: {
        control: { type: 'osc', address: '/fader1' },
        raw: 0.5,
        pressed: true,
      },
    });
    expect(screen.getByText('/fader1 · 0.50')).toBeVisible();
  });

  it('says where to turn OSC on while it is off', async () => {
    await setup({ part: 'last' });
    expect(
      screen.getByText('Off: turn it on in Settings > Remote.'),
    ).toBeVisible();
    expect(screen.queryByText('Last message')).toBeNull();
  });
});
