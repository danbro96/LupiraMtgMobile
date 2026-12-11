import { describe, expect, it, vi } from 'vitest';

vi.mock('@danbro96/lupira-expo-query/online', () => ({ connectOnlineManager: vi.fn() }));

import { runMutation } from './queryClient';

describe('runMutation', () => {
  it('resolves with the result after the options onSuccess ran', async () => {
    const onSuccess = vi.fn();
    const result = await runMutation({ mutationFn: async (n: number) => n * 2, onSuccess }, 21);
    expect(result).toBe(42);
    expect(onSuccess).toHaveBeenCalledWith(42, 21, undefined, expect.anything());
  });

  it('rejects with the mutation error and skips onSuccess', async () => {
    const onSuccess = vi.fn();
    const failing = runMutation({ mutationFn: () => Promise.reject(new Error('boom')), onSuccess }, undefined);
    await expect(failing).rejects.toThrow('boom');
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
