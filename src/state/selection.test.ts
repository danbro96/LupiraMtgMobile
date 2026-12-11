import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@danbro96/lupira-http/apiError';

const api = vi.hoisted(() => ({
  getSelection: vi.fn(),
  createSelection: vi.fn(),
  createSelectionCard: vi.fn(),
  deleteSelectionCard: vi.fn(),
}));
const secure = vi.hoisted(() => new Map<string, string>());

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (k: string) => secure.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => void secure.set(k, v)),
  deleteItemAsync: vi.fn(async (k: string) => void secure.delete(k)),
}));
vi.mock('@sentry/react-native', () => ({ addBreadcrumb: vi.fn() }));
vi.mock('@danbro96/lupira-expo-query/online', () => ({ connectOnlineManager: vi.fn() }));
vi.mock('@danbro96/lupira-expo-feedback/toast', () => ({ toast: vi.fn(), toastError: vi.fn() }));
vi.mock('@danbro96/lupira-expo-feedback/haptics', () => ({ hapticSuccess: vi.fn() }));
vi.mock('../data/api/generated/selections/selections', () => ({
  createSelection: api.createSelection,
  getGetSelectionQueryOptions: (id: string) => ({ queryKey: ['selections', id], queryFn: () => api.getSelection(id) }),
  getCreateSelectionCardMutationOptions: () => ({
    mutationFn: ({ selectionId, data }: { selectionId: string; data: unknown }) => api.createSelectionCard(selectionId, data),
  }),
  getDeleteSelectionCardMutationOptions: () => ({
    mutationFn: ({ selectionId, instanceId }: { selectionId: string; instanceId: string }) =>
      api.deleteSelectionCard(selectionId, instanceId),
  }),
  getCommitSelectionMutationOptions: vi.fn(),
  useGetSelection: vi.fn(),
}));

import { queryClient } from '../sync/queryClient';
import { useSelection } from './selection-store';
import { DEFAULT_ATTRIBUTES, ensureCurrentSelection, replaceInSelection } from './selection';

beforeEach(() => {
  vi.clearAllMocks();
  secure.clear();
  queryClient.clear();
  useSelection.setState({ loaded: true, currentSelectionId: null, lastCollectionId: null });
});

describe('ensureCurrentSelection', () => {
  it('creates one selection for concurrent callers', async () => {
    api.createSelection.mockResolvedValue({ id: 'sel-1' });
    const ids = await Promise.all([ensureCurrentSelection(), ensureCurrentSelection()]);
    expect(ids).toEqual(['sel-1', 'sel-1']);
    expect(api.createSelection).toHaveBeenCalledTimes(1);
    expect(useSelection.getState().currentSelectionId).toBe('sel-1');
  });

  it('restores the persisted selection before deciding', async () => {
    secure.set('lupira.mtg.currentSelectionId', 'sel-9');
    useSelection.setState({ loaded: false });
    api.getSelection.mockResolvedValue({ id: 'sel-9', cards: [] });
    await expect(ensureCurrentSelection()).resolves.toBe('sel-9');
    expect(api.createSelection).not.toHaveBeenCalled();
  });

  it('re-validates the current selection on every call', async () => {
    useSelection.setState({ currentSelectionId: 'sel-1' });
    api.getSelection.mockResolvedValue({ id: 'sel-1', cards: [] });
    await ensureCurrentSelection();
    await ensureCurrentSelection();
    expect(api.getSelection).toHaveBeenCalledTimes(2);
    expect(api.createSelection).not.toHaveBeenCalled();
  });

  it('replaces a selection the server has expired', async () => {
    useSelection.setState({ currentSelectionId: 'expired' });
    api.getSelection.mockRejectedValue(new ApiError(404, 'gone'));
    api.createSelection.mockResolvedValue({ id: 'sel-2' });
    await expect(ensureCurrentSelection()).resolves.toBe('sel-2');
    expect(useSelection.getState().currentSelectionId).toBe('sel-2');
  });
});

describe('replaceInSelection', () => {
  it('adds each new copy before deleting the old one', async () => {
    const calls: string[] = [];
    let n = 0;
    api.createSelectionCard.mockImplementation(async () => {
      calls.push('add');
      return { instanceId: `new-${++n}` };
    });
    api.deleteSelectionCard.mockImplementation(async (_: string, id: string) => void calls.push(`delete ${id}`));
    const created = await replaceInSelection('sel-1', ['old-1', 'old-2'], 'printing-9', DEFAULT_ATTRIBUTES);
    expect(created).toEqual(['new-1', 'new-2']);
    expect(calls).toEqual(['add', 'delete old-1', 'add', 'delete old-2']);
  });

  it('treats an already-deleted copy as removed', async () => {
    api.createSelectionCard.mockResolvedValue({ instanceId: 'new-1' });
    api.deleteSelectionCard.mockRejectedValue(new ApiError(404, 'gone'));
    await expect(replaceInSelection('sel-1', ['old-1'], 'printing-9', DEFAULT_ATTRIBUTES)).resolves.toEqual(['new-1']);
  });
});
