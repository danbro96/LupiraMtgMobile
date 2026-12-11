import { ApiError } from '@danbro96/lupira-http/apiError';
import { toast, toastError } from '@danbro96/lupira-expo-feedback/toast';
import { hapticSuccess } from '@danbro96/lupira-expo-feedback/haptics';
import { useMutation } from '@tanstack/react-query';
import {
  createSelection,
  getCommitSelectionMutationOptions,
  getCreateSelectionCardMutationOptions,
  getDeleteSelectionCardMutationOptions,
  getGetSelectionQueryOptions,
  useGetSelection,
} from '../data/api/generated/selections/selections';
import type { CommitSelectionResponse, SelectionEntryDto } from '../data/api/generated/models';
import type { EntryAttributes } from '../domain/selectionGroups';
import { messageOf } from '../domain/errorMessage';
import { queryClient, runMutation } from '../sync/queryClient';
import { useSelection } from './selection-store';

export const DEFAULT_ATTRIBUTES: EntryAttributes = { isFoil: false, condition: 'NM', language: 'en' };

export function useCurrentSelection() {
  const currentSelectionId = useSelection(s => s.currentSelectionId);
  return useGetSelection(currentSelectionId ?? '');
}

let ensuring: Promise<string> | null = null;

/** The current selection's id, creating one when there is none or the server has expired it (404). */
export function ensureCurrentSelection(): Promise<string> {
  ensuring ??= resolveCurrentSelection().finally(() => {
    ensuring = null;
  });
  return ensuring;
}

async function resolveCurrentSelection(): Promise<string> {
  if (!useSelection.getState().loaded) await useSelection.getState().load();
  const { currentSelectionId, setCurrent } = useSelection.getState();
  if (currentSelectionId) {
    try {
      return (await queryClient.fetchQuery({ ...getGetSelectionQueryOptions(currentSelectionId), staleTime: 0 })).id;
    } catch (e: unknown) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      await setCurrent(null);
    }
  }
  const { id } = await createSelection();
  await setCurrent(id);
  return id;
}

export function addToSelection(
  selectionId: string,
  printingId: string,
  attrs: EntryAttributes,
  opts: { confidence?: number; allowDuplicate: boolean },
): Promise<SelectionEntryDto> {
  // Picked explicitly: callers pass whole entries/groups, whose extra fields must not reach the body.
  const { isFoil, condition, language } = attrs;
  return runMutation(getCreateSelectionCardMutationOptions(queryClient), {
    selectionId,
    data: { printingId, isFoil, condition, language, ...opts },
  });
}

/** Already-gone entries (removed on another screen) count as removed. */
export async function removeFromSelection(selectionId: string, instanceIds: string[]): Promise<void> {
  for (const instanceId of instanceIds) {
    try {
      await runMutation(getDeleteSelectionCardMutationOptions(queryClient), { selectionId, instanceId });
    } catch (err: unknown) {
      if (!(err instanceof ApiError && err.status === 404)) throw err;
    }
  }
}

/**
 * The API has no entry update, so an edit re-adds each copy with the new printing/attributes and then
 * deletes the old one. Adding first means a mid-way failure leaves an extra copy rather than a lost card.
 */
export async function replaceInSelection(
  selectionId: string,
  instanceIds: string[],
  printingId: string,
  attrs: EntryAttributes,
): Promise<string[]> {
  const created: string[] = [];
  for (const oldId of instanceIds) {
    const entry = await addToSelection(selectionId, printingId, attrs, { allowDuplicate: true });
    created.push(entry.instanceId);
    await removeFromSelection(selectionId, [oldId]);
  }
  return created;
}

/** Commits the whole selection into a collection and remembers that collection as the next default. */
export function useCommitSelection(selectionId: string | null, onDone: () => void) {
  return useMutation<CommitSelectionResponse, Error, string>({
    mutationFn: collectionId => commitSelection(selectionId!, collectionId),
    onSuccess: result => {
      hapticSuccess();
      toast(`Added ${result.addedCount} card${result.addedCount === 1 ? '' : 's'} to "${result.collectionName}".`);
      onDone();
    },
    onError: e => toastError(`Commit failed: ${messageOf(e)}`),
  });
}

async function commitSelection(selectionId: string, collectionId: string): Promise<CommitSelectionResponse> {
  const result = await runMutation(getCommitSelectionMutationOptions(queryClient), {
    selectionId,
    data: { collectionId },
  });
  const { setCurrent, setLastCollection } = useSelection.getState();
  if (result.remainingCount === 0) await setCurrent(null);
  await setLastCollection(result.collectionId);
  return result;
}
