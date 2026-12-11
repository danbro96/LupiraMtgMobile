import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@danbro96/lupira-http/apiError';
import type { CardCandidateDto, ScanResponse } from '../data/api/generated/models';

const uploadScan = vi.hoisted(() => vi.fn());
const selection = vi.hoisted(() => ({
  addToSelection: vi.fn(),
  removeFromSelection: vi.fn(),
  replaceInSelection: vi.fn(),
  ensureCurrentSelection: vi.fn(async () => 'sel-1'),
}));

vi.mock('../sync/scanUploader', () => ({ uploadScan, describeError: (e: unknown) => ({ e }) }));
vi.mock('../sync/queryClient', () => ({ queryClient: { getQueryData: () => undefined } }));
vi.mock('./selection', () => ({ ...selection, DEFAULT_ATTRIBUTES: { isFoil: false, condition: 'NM', language: 'en' } }));
vi.mock('../debug/scanTrace', () => ({ traceScan: vi.fn() }));
vi.mock('@danbro96/lupira-expo-feedback/toast', () => ({ toastError: vi.fn() }));
vi.mock('@danbro96/lupira-expo-feedback/haptics', () => ({ hapticSuccess: vi.fn() }));
vi.mock('@danbro96/lupira-expo-diagnostics/log', () => ({ detach: vi.fn() }));

import { needsReview } from '../domain/captureQueue';
import { useCapture } from './capture-store';

const candidate = (printingId: string, name = 'Lightning Bolt') =>
  ({ printing: { id: printingId, name }, combinedScore: 0.9 }) as CardCandidateDto;
const response = (confidence: string, candidates = [candidate('p-1')]) =>
  ({ confidence, candidates, debug: {} }) as unknown as ScanResponse;
const record = (id: string) => useCapture.getState().records.find(r => r.id === id);

beforeEach(() => {
  vi.clearAllMocks();
  useCapture.getState().reset();
});

describe('captured', () => {
  it('adds a High-confidence match and offers Undo', async () => {
    uploadScan.mockResolvedValue(response('High'));
    selection.addToSelection.mockResolvedValue({ instanceId: 'i-1' });

    await useCapture.getState().captured('c1', 'file:///c1.jpg');

    expect(record('c1')?.state).toMatchObject({ kind: 'recognised', added: { printingId: 'p-1', instanceId: 'i-1' } });
    expect(useCapture.getState().notice).toMatchObject({ tone: 'success', action: { label: 'Undo' } });
  });

  it('offers Add another when the card is already in the selection', async () => {
    uploadScan.mockResolvedValue(response('High'));
    selection.addToSelection.mockRejectedValue(new ApiError(409, 'duplicate'));

    await useCapture.getState().captured('c1', 'file:///c1.jpg');

    expect(needsReview(record('c1')!)).toBe(true);
    expect(useCapture.getState().notice).toMatchObject({ tone: 'info', action: { label: 'Add another' } });
  });

  it('stages a lower-confidence match for review without adding it', async () => {
    uploadScan.mockResolvedValue(response('Low'));

    await useCapture.getState().captured('c1', 'file:///c1.jpg');

    expect(needsReview(record('c1')!)).toBe(true);
    expect(selection.addToSelection).not.toHaveBeenCalled();
  });

  it('does not add a capture dismissed while it uploaded', async () => {
    let finish: (r: ScanResponse) => void = () => undefined;
    uploadScan.mockReturnValue(new Promise(resolve => (finish = resolve)));

    const pending = useCapture.getState().captured('c1', 'file:///c1.jpg');
    useCapture.getState().dismiss('c1');
    finish(response('High'));
    await pending;

    expect(selection.addToSelection).not.toHaveBeenCalled();
  });
});

describe('retry', () => {
  it('re-uploads a failed capture', async () => {
    uploadScan.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(response('Low'));

    await useCapture.getState().captured('c1', 'file:///c1.jpg');
    expect(record('c1')?.state).toMatchObject({ kind: 'error', message: 'timeout' });

    await useCapture.getState().retry('c1');
    expect(record('c1')?.state.kind).toBe('recognised');
    expect(uploadScan).toHaveBeenLastCalledWith('c1', 'file:///c1.jpg');
  });
});

describe('pick', () => {
  beforeEach(async () => {
    uploadScan.mockResolvedValue(response('Low'));
    await useCapture.getState().captured('c1', 'file:///c1.jpg');
  });

  it('reports a duplicate instead of adding it', async () => {
    selection.addToSelection.mockRejectedValue(new ApiError(409, 'duplicate'));
    await expect(useCapture.getState().pick('c1', candidate('p-2'), { allowDuplicate: false })).resolves.toBe('duplicate');
    expect(needsReview(record('c1')!)).toBe(true);
  });

  it('swaps the printing of an already-added capture', async () => {
    useCapture.getState().markAdded('c1', { printingId: 'p-1', instanceId: 'i-1' });
    selection.replaceInSelection.mockResolvedValue(['i-2']);

    await expect(useCapture.getState().pick('c1', candidate('p-2'), { allowDuplicate: false })).resolves.toBe('added');

    expect(selection.replaceInSelection).toHaveBeenCalledWith('sel-1', ['i-1'], 'p-2', expect.anything());
    expect(record('c1')?.state).toMatchObject({ added: { printingId: 'p-2', instanceId: 'i-2' } });
  });
});

describe('markAdded and reset', () => {
  it('marks a manually matched capture as added, and reset clears everything', async () => {
    uploadScan.mockResolvedValue(response('Low'));
    await useCapture.getState().captured('c1', 'file:///c1.jpg');

    useCapture.getState().markAdded('c1', { printingId: 'p-9', instanceId: 'i-9' });
    expect(needsReview(record('c1')!)).toBe(false);

    useCapture.getState().reset();
    expect(useCapture.getState()).toMatchObject({ records: [], notice: null });
  });
});
