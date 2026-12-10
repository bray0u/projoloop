import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { OscApi, OscSettings, OscStatus } from '../../domain/osc';
import { qrCode } from '../../domain/qr';
import type { RemoteApi, RemoteStatus } from '../../domain/remote';
import { createOscStore } from '../app/osc-store';
import { createRemoteStore } from '../app/remote-store';
import { RemoteSection } from './RemoteSection';

const ADDRESS = 'http://192.168.1.20:47820/?t=0123456789abcdefABCDEF';
const OFF: RemoteStatus = { on: false, phones: 0, address: null };
const ON: RemoteStatus = { on: true, phones: 0, address: ADDRESS };

const settle = () =>
  act(async () => {
    for (let step = 0; step < 5; step++) await Promise.resolve();
  });

const OSC_OFF_HERE: OscStatus = {
  on: false,
  port: 8000,
  state: 'off',
  address: null,
};

async function open(
  first: RemoteStatus = OFF,
  { oscFirst = OSC_OFF_HERE, onAir = false } = {},
) {
  const oscSets: OscSettings[] = [];
  const oscApi: OscApi = {
    oscStatus: () => Promise.resolve(oscFirst),
    setOsc: (settings) => {
      oscSets.push(settings);
      return Promise.resolve({ ...oscFirst, ...settings });
    },
    onOscChanged: () => () => undefined,
    onOscMessage: () => () => undefined,
  };
  let changed: ((status: RemoteStatus) => void) | undefined;
  const setRemote = vi.fn((on: boolean) => Promise.resolve(on ? ON : OFF));
  const disconnectRemotes = vi.fn(() =>
    Promise.resolve({ ...ON, address: `${ADDRESS}new` }),
  );
  const savePadRate = vi.fn(() => Promise.resolve());
  const api: RemoteApi = {
    padRate: () => Promise.resolve(45),
    savePadRate,
    remoteStatus: () => Promise.resolve(first),
    setRemote,
    disconnectRemotes,
    onRemoteChanged: (listener) => {
      changed = listener;
      return () => undefined;
    },
    onRemotePress: () => () => undefined,
    showRemote: () => undefined,
  };
  render(
    <RemoteSection
      remote={createRemoteStore(api)}
      osc={createOscStore(oscApi)}
      onAir={onAir}
    />,
  );
  await settle();
  return {
    oscSets,
    setRemote,
    disconnectRemotes,
    savePadRate,
    fromMain: (status: RemoteStatus) => {
      act(() => changed?.(status));
    },
  };
}

const button = (name: string) => screen.getByRole('button', { name });
const switchOf = (group: string) => (name: string) =>
  within(screen.getByRole('group', { name: group })).getByRole('button', {
    name,
  });
const phones = switchOf('Run from a phone');
const osc = switchOf('Listen for OSC');
const code = () =>
  screen.queryByRole('img', { name: 'Code to scan with a phone' });

describe('Settings, Remote', () => {
  it('is off by default and says nothing listens', async () => {
    await open();
    expect(phones('Off').getAttribute('aria-pressed')).toBe('true');
    expect(
      screen.getByText('Off: nothing listens on the network'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show code' })).toBeNull();
    expect(screen.queryByText('Phones')).toBeNull();
    expect(code()).toBeNull();
  });

  it('switched on, asks main and shows the phones and the actions, the code hidden', async () => {
    const { setRemote } = await open();
    fireEvent.click(phones('On'));
    await settle();
    expect(setRemote).toHaveBeenCalledWith(true);
    expect(phones('On').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Phones').nextElementSibling?.textContent).toBe(
      'None',
    );
    expect(button('Show code')).toBeTruthy();
    expect(button('Disconnect all')).toBeTruthy();
    expect(code()).toBeNull();
    expect(screen.queryByText(ADDRESS)).toBeNull();
    expect(
      screen.queryByText('Off: nothing listens on the network'),
    ).toBeNull();
  });

  it('Show code shows the code and the address, Hide code hides them', async () => {
    await open(ON);
    fireEvent.click(button('Show code'));
    expect(code()).not.toBeNull();
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(button('Hide code').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Hide code'));
    expect(code()).toBeNull();
    expect(screen.queryByText(ADDRESS)).toBeNull();
  });

  it('draws the address’s code, with the light margin a reader needs', async () => {
    await open(ON);
    fireEvent.click(button('Show code'));
    const drawn = code();
    const modules = qrCode(ADDRESS) ?? [];
    expect(drawn?.getAttribute('viewBox')).toBe('-4 -4 41 41');
    const squares = drawn
      ?.querySelector('path')
      ?.getAttribute('d')
      ?.split('M')
      .slice(1);
    expect(squares).toHaveLength(modules.flat().filter(Boolean).length);
    expect(squares?.[0]).toBe('0 0h1v1h-1z');
    expect(modules[0]?.[0]).toBe(true);
  });

  it('counts the phones, and gives the firewall help only while none is connected', async () => {
    const { fromMain } = await open(ON);
    const firewall = /Allow Projoloop on private networks/;
    expect(screen.getByText(firewall)).toBeTruthy();
    expect(screen.getByText(/Use your own network/)).toBeTruthy();
    fromMain({ ...ON, phones: 2 });
    expect(screen.getByText('Phones').nextElementSibling?.textContent).toBe(
      '2',
    );
    expect(screen.queryByText(firewall)).toBeNull();
    expect(screen.getByText(/Use your own network/)).toBeTruthy();
  });

  it('Disconnect all takes one click and shows the new code', async () => {
    const { disconnectRemotes } = await open(ON);
    fireEvent.click(button('Show code'));
    fireEvent.click(button('Disconnect all'));
    await settle();
    expect(disconnectRemotes).toHaveBeenCalledOnce();
    expect(screen.getByText(`${ADDRESS}new`)).toBeTruthy();
  });

  it('switched off, hides the code: on again, it must be asked for', async () => {
    await open(ON);
    fireEvent.click(button('Show code'));
    fireEvent.click(phones('Off'));
    await settle();
    expect(code()).toBeNull();
    fireEvent.click(phones('On'));
    await settle();
    expect(code()).toBeNull();
    expect(button('Show code')).toBeTruthy();
  });

  it('sets the pad rate from 10 to 60 places a second, kept on this computer, only while on', async () => {
    const { savePadRate } = await open();
    expect(
      screen.queryByRole('slider', { name: 'Pad rate (places/s)' }),
    ).toBeNull();
    fireEvent.click(phones('On'));
    await settle();
    const slider = screen.getByRole('slider', { name: 'Pad rate (places/s)' });
    expect(slider.getAttribute('min')).toBe('10');
    expect(slider.getAttribute('max')).toBe('60');
    expect((slider as HTMLInputElement).value).toBe('45');
    fireEvent.change(slider, { target: { value: '60' } });
    await settle();
    expect(savePadRate).toHaveBeenCalledWith(60);
    expect(
      screen.getByText(
        'How often a phone’s mouse pad sends the finger’s place',
      ),
    ).toBeTruthy();
  });

  it('refuses a typed pad rate outside 10 to 60 and says why; takes one inside', async () => {
    const { savePadRate } = await open(ON);
    const typed = screen.getByRole('textbox', { name: 'Pad rate (places/s)' });
    const type = (value: string) => {
      fireEvent.change(typed, { target: { value } });
      fireEvent.keyDown(typed, { key: 'Enter' });
    };
    const why = () => screen.queryByText('Enter a number from 10 to 60.');
    type('61');
    expect(why()).not.toBeNull();
    expect(savePadRate).not.toHaveBeenCalled();
    type('20');
    await settle();
    expect(why()).toBeNull();
    expect(savePadRate).toHaveBeenCalledWith(20);
  });

  it('on with no network, says so in place of the code', async () => {
    await open({ on: true, phones: 0, address: null });
    fireEvent.click(button('Show code'));
    expect(screen.getByText('No network')).toBeTruthy();
    expect(code()).toBeNull();
  });

  it('draws no code for an address too long for one', async () => {
    const long = `http://192.168.1.20:47820/?t=${'k'.repeat(100)}`;
    await open({ on: true, phones: 0, address: long });
    fireEvent.click(button('Show code'));
    expect(code()).toBeNull();
    expect(screen.queryByText(long)).toBeNull();
  });
});

describe('Settings, Remote, OSC', () => {
  it('holds the OSC switch and port, kept on this computer, with phones off or on', async () => {
    for (const first of [OFF, ON]) {
      const { oscSets, setRemote } = await open(first);
      expect(osc('Off').getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('textbox', { name: 'Port' })).toBeVisible();
      fireEvent.click(osc('On'));
      expect(oscSets).toEqual([{ on: true, port: 8000 }]);
      expect(setRemote).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('says where to send while OSC listens', async () => {
    await open(OFF, {
      oscFirst: {
        on: true,
        port: 9100,
        state: 'listening',
        address: '192.168.1.20',
      },
    });
    expect(screen.getByText('192.168.1.20:9100')).toBeVisible();
  });

  it('changes no OSC setting On Air, and keeps the phone switch', async () => {
    await open(OFF, { onAir: true });
    expect(osc('On')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Port' })).toBeDisabled();
    expect(phones('On')).toBeEnabled();
  });
});
