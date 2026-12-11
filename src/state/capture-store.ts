import { create } from 'zustand';
import { ApiError } from '@danbro96/lupira-http/apiError';
import { toastError } from '@danbro96/lupira-expo-feedback/toast';
import { hapticSuccess } from '@danbro96/lupira-expo-feedback/haptics';
import { detach } from '@danbro96/lupira-expo-diagnostics/log';
import type { CardCandidateDto, SelectionResponse } from '../data/api/generated/models';
import { getGetSelectionQueryKey } from '../data/api/generated/selections/selections';
import { traceScan } from '../debug/scanTrace';
import {
  captureQueueReducer,
  type AddedMatch,
  type CaptureAction,
  type CaptureId,
  type CaptureRecord,
} from '../domain/captureQueue';
import { messageOf } from '../domain/errorMessage';
import { queryClient } from '../sync/queryClient';
import { describeError, uploadScan } from '../sync/scanUploader';
import {
  addToSelection,
  DEFAULT_ATTRIBUTES,
  ensureCurrentSelection,
  removeFromSelection,
  replaceInSelection,
} from './selection';

export type CaptureNotice = {
  /** Re-arms the auto-hide timer even when the message repeats. */
  nonce: number;
  message: string;
  tone: 'success' | 'info';
  action?: { label: string; onPress: () => void };
};

type CaptureStore = {
  records: CaptureRecord[];
  notice: CaptureNotice | null;
  captured: (id: CaptureId, uri: string) => Promise<void>;
  retry: (id: CaptureId) => Promise<void>;
  dismiss: (id: CaptureId) => void;
  discard: (id: CaptureId) => Promise<void>;
  pick: (id: CaptureId, candidate: CardCandidateDto, opts: { allowDuplicate: boolean }) => Promise<'added' | 'duplicate' | 'gone'>;
  markAdded: (id: CaptureId, added: AddedMatch) => void;
  hideNotice: () => void;
  reset: () => void;
};

export const useCapture = create<CaptureStore>((set, get) => {
  const dispatch = (action: CaptureAction) => set(s => ({ records: captureQueueReducer(s.records, action) }));
  const find = (id: CaptureId) => get().records.find(r => r.id === id);
  const showNotice = (notice: Omit<CaptureNotice, 'nonce'>) =>
    set(s => ({ notice: { ...notice, nonce: (s.notice?.nonce ?? 0) + 1 } }));

  const add = async (id: CaptureId, candidate: CardCandidateDto, allowDuplicate: boolean) => {
    const selectionId = await ensureCurrentSelection();
    const entry = await addToSelection(selectionId, candidate.printing.id, DEFAULT_ATTRIBUTES, {
      confidence: candidate.combinedScore,
      allowDuplicate,
    });
    dispatch({ type: 'capture/added', id, added: { printingId: candidate.printing.id, instanceId: entry.instanceId } });
    return { selectionId, instanceId: entry.instanceId };
  };

  const undoAdd = async (id: CaptureId, selectionId: string, instanceId: string) => {
    try {
      await removeFromSelection(selectionId, [instanceId]);
      dispatch({ type: 'capture/unadded', id });
    } catch (err: unknown) {
      toastError(messageOf(err));
    }
  };

  const autoAdd = async (id: CaptureId, top: CardCandidateDto) => {
    try {
      const { selectionId, instanceId } = await add(id, top, false);
      hapticSuccess();
      showNotice({
        tone: 'success',
        message: `${top.printing.name} added`,
        action: { label: 'Undo', onPress: () => detach(undoAdd(id, selectionId, instanceId), 'scan:undo') },
      });
      traceScan('add', `auto-added ${top.printing.name}`, { captureId: id });
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        traceScan('add', 'auto-add skipped: already in selection', { captureId: id, level: 'debug' });
        showNotice({
          tone: 'info',
          message: `${top.printing.name} is already in the selection`,
          action: {
            label: 'Add another',
            onPress: () => {
              add(id, top, true).then(hapticSuccess, (e: unknown) => toastError(messageOf(e)));
            },
          },
        });
        return;
      }
      traceScan('add', 'auto-add failed', { captureId: id, level: 'warning', data: describeError(err) });
    }
  };

  const recognise = async (id: CaptureId, uri: string) => {
    try {
      const response = await uploadScan(id, uri);
      dispatch({ type: 'capture/recognised', id, response });
      // Lower-confidence captures stay staged for tap-to-confirm review.
      if (find(id)?.state.kind === 'recognised' && response.confidence === 'High' && response.candidates.length > 0) {
        await autoAdd(id, response.candidates[0]);
      }
    } catch (err: unknown) {
      dispatch({ type: 'capture/error', id, message: messageOf(err) });
    }
  };

  return {
    records: [],
    notice: null,

    captured: async (id, uri) => {
      dispatch({ type: 'capture/add', id, createdAt: Date.now(), uri });
      await recognise(id, uri);
    },

    retry: async id => {
      const record = find(id);
      if (record?.state.kind !== 'error' || !record.state.uri) return;
      traceScan('upload', 'retry', { captureId: id });
      dispatch({ type: 'capture/retry', id });
      await recognise(id, record.state.uri);
    },

    dismiss: id => dispatch({ type: 'capture/dismiss', id }),

    discard: async id => {
      const record = find(id);
      const added = record?.state.kind === 'recognised' ? record.state.added : undefined;
      if (added) await removeFromSelection(await ensureCurrentSelection(), [added.instanceId]);
      dispatch({ type: 'capture/dismiss', id });
    },

    pick: async (id, candidate, { allowDuplicate }) => {
      const record = find(id);
      if (record?.state.kind !== 'recognised') return 'gone';
      const previous = record.state.added;
      if (previous) {
        const selectionId = await ensureCurrentSelection();
        // The cache can lag a just-auto-added entry, so fall back to defaults rather than skipping the swap.
        const attrs =
          queryClient
            .getQueryData<SelectionResponse>(getGetSelectionQueryKey(selectionId))
            ?.cards.find(e => e.instanceId === previous.instanceId) ?? DEFAULT_ATTRIBUTES;
        const [instanceId] = await replaceInSelection(selectionId, [previous.instanceId], candidate.printing.id, attrs);
        dispatch({ type: 'capture/added', id, added: { printingId: candidate.printing.id, instanceId } });
        return 'added';
      }
      try {
        await add(id, candidate, allowDuplicate);
        return 'added';
      } catch (err: unknown) {
        if (!allowDuplicate && err instanceof ApiError && err.status === 409) return 'duplicate';
        throw err;
      }
    },

    markAdded: (id, added) => dispatch({ type: 'capture/added', id, added }),

    hideNotice: () => set({ notice: null }),

    reset: () => set({ records: [], notice: null }),
  };
});
