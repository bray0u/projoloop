import { describe, expect, it, vi } from 'vitest';
import { inOrder } from './kept-store';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('inOrder', () => {
  it('starts each call once the one before settles, a failed one too', async () => {
    const send = inOrder();
    const first = Promise.withResolvers<undefined>();
    const second = Promise.withResolvers<undefined>();
    const calls = {
      first: vi.fn(() => first.promise),
      second: vi.fn(() => second.promise),
      third: vi.fn(() => Promise.resolve()),
    };
    send(calls.first);
    send(calls.second);
    send(calls.third);
    await settle();
    expect(calls.first).toHaveBeenCalledOnce();
    expect(calls.second).not.toHaveBeenCalled();
    first.resolve(undefined);
    await settle();
    expect(calls.second).toHaveBeenCalledOnce();
    expect(calls.third).not.toHaveBeenCalled();
    second.reject(new Error('disk full'));
    await settle();
    expect(calls.third).toHaveBeenCalledOnce();
  });
});
