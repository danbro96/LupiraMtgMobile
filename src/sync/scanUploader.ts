import { ApiError } from '@danbro96/lupira-http/apiError';
import { scanCard } from '../data/api/scan';
import type { ScanResponse } from '../data/api/generated/models';
import { traceScan } from '../debug/scanTrace';
import { messageOf } from '../domain/errorMessage';

// Uploads run one at a time: the OCR backend processes one image at a time, so parallel scans only
// queue there and hit its 30 s timeout. Waiting here keeps every request inside the timeout.
let chain: Promise<unknown> = Promise.resolve();
let pending = 0;

export function uploadScan(captureId: string, uri: string): Promise<ScanResponse> {
  const queuedAt = Date.now();
  const ahead = pending++;
  traceScan('upload', ahead > 0 ? `queued behind ${ahead}` : 'POST /scans', { captureId, level: 'debug' });
  const run = chain.then(() => send(captureId, uri, queuedAt));
  chain = run.catch(() => undefined);
  return run.finally(() => {
    pending--;
  });
}

async function send(captureId: string, uri: string, queuedAt: number): Promise<ScanResponse> {
  const startedAt = Date.now();
  const queueMs = startedAt - queuedAt;
  try {
    const response = await scanCard(uri);
    traceScan('result', `${response.confidence} · ${response.candidates[0]?.printing.name ?? 'no match'}`, {
      captureId,
      level: response.candidates.length === 0 ? 'warning' : 'info',
      data: { queueMs, uploadMs: Date.now() - startedAt, ...summariseScanResponse(response) },
    });
    return response;
  } catch (err: unknown) {
    traceScan('upload', 'scan request failed', {
      captureId,
      level: 'error',
      data: { queueMs, uploadMs: Date.now() - startedAt, ...describeError(err) },
    });
    throw err;
  }
}

function summariseScanResponse(r: ScanResponse): Record<string, unknown> {
  const d = r.debug;
  return {
    scanId: r.scanId,
    confidence: r.confidence,
    candidateCount: r.candidates.length,
    top: r.candidates.slice(0, 3).map((c) => ({
      name: c.printing.name,
      set: `${c.printing.setCode} #${c.printing.collectorNumber}`,
      combined: c.combinedScore,
      ocr: c.ocrAggregateScore,
      nameScore: c.nameScore,
      hamming: c.hammingDistance,
      byPHash: c.matchedByPHash,
      byName: c.matchedByName,
    })),
    ocrName: `${d.zones.name} (${d.zones.nameConfidence.toFixed(2)})`,
    ocrTypeLine: `${d.zones.typeLine} (${d.zones.typeLineConfidence.toFixed(2)})`,
    ocrBottom: `${d.zones.bottomMetadata} (${d.zones.bottomMetadataConfidence.toFixed(2)})`,
    setSymbol: d.setSymbol ? `${d.setSymbol.setCode} hd=${d.setSymbol.hammingDistance} s=${d.setSymbol.score.toFixed(2)}` : null,
    pHash: d.imagePHash,
    cropped: d.isCropped,
    cropConfidence: d.cropConfidence,
    cropRotated: d.cropRotated,
    rotationRetried: d.rotationRetried,
    croppedSize: `${d.croppedWidth}x${d.croppedHeight}`,
    ocrRegions: d.ocrRegionCount,
    pHashCandidates: d.pHashCandidateCount,
    ocrCandidates: d.ocrCandidateCount,
    ocrMs: d.ocrLatencyMs,
    pHashMs: d.pHashLatencyMs,
  };
}

export function describeError(err: unknown): Record<string, unknown> {
  if (err instanceof ApiError) return { status: err.status, error: err.message.slice(0, 500) };
  return { error: messageOf(err) };
}
