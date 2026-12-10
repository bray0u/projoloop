import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCopyAction } from './CopyButton';
import { CopyIcon } from './icons';

describe('the copy action', () => {
  it('shows no check when the clipboard refuses, so the user copies again', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('Refused.')));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useCopyAction(() => 'Cost: 4 ms'));
    await act(async () => {
      result.current.onRun();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith('Cost: 4 ms');
    expect(result.current.done).toBe(false);
    expect(result.current.label).toBe('Copy');
    expect(result.current.icon).toMatchObject({ type: CopyIcon });
  });
});
