import { useEffect, useLayoutEffect, useRef } from 'react';
import { File } from 'expo-file-system';
import type { Synchronizable } from 'react-native-worklets';
import type { CaptureDiagnostics, DetectionMetrics, FrameSize, Quad } from '../../domain/detection/types';
import {
  buildLogEntry,
  deriveDecisionReason,
  reasonsEqual,
  useDecisionLog,
  type DecisionReason,
} from '../../state/decision-log-store';
import { useScanSettings } from '../../state/scan-settings-store';
import { describeError } from '../../sync/scanUploader';
import { traceScan } from '../../debug/scanTrace';

export function useDetectionTelemetry({
  metrics,
  stableFrames,
  cameraActive,
  captureThreshold,
  minStableFrames,
}: {
  metrics: Synchronizable<DetectionMetrics>;
  stableFrames: Synchronizable<number>;
  cameraActive: boolean;
  captureThreshold: number;
  minStableFrames: number;
}) {
  const appendDecisionLog = useDecisionLog((s) => s.append);
  const cameraActiveRef = useRef(cameraActive);
  useLayoutEffect(() => {
    cameraActiveRef.current = cameraActive;
  });

  const lastSampledStep = useRef<string>('');
  const lastSampledError = useRef<string>('');
  const lastSampledFormat = useRef<string>('');
  const lastSampledReason = useRef<DecisionReason | undefined>(undefined);
  const stall = useRef({ frames: -1, since: 0, reported: false });
  useEffect(() => {
    const id = setInterval(() => {
      const m = metrics.getDirty();
      if (m.lastStep && m.lastStep !== lastSampledStep.current) {
        lastSampledStep.current = m.lastStep;
        // Anything other than a clean pass means frames are being skipped before contour search.
        const abnormal = m.lastStep !== 'done' && m.lastStep !== 'detection-disabled';
        traceScan('worklet', `step=${m.lastStep}`, {
          level: abnormal ? 'warning' : 'debug',
          data: { framesProcessed: m.framesProcessed, contourCount: m.contourCount, edgePixelCount: m.edgePixelCount },
        });
      }
      if (m.lastError && m.lastError !== lastSampledError.current) {
        lastSampledError.current = m.lastError;
        traceScan('worklet', 'pipeline error', {
          level: 'error',
          data: { error: m.lastError, lastStep: m.lastStep, framesProcessed: m.framesProcessed },
        });
      }
      const format = `${m.frameSize.width}x${m.frameSize.height} ${m.pixelFormat} ${m.orientation}${m.isMirrored ? ' mirrored' : ''} planes=${m.planesCount} bpr=${m.bytesPerRow}`;
      if (m.frameSize.width > 0 && format !== lastSampledFormat.current) {
        lastSampledFormat.current = format;
        traceScan('camera', `frame format ${format}`);
      }

      // Frames stopped arriving while the camera should be streaming: frame output detached or worklet hung.
      const now = Date.now();
      if (m.framesProcessed !== stall.current.frames || !cameraActiveRef.current) {
        stall.current = { frames: m.framesProcessed, since: now, reported: false };
      } else if (!stall.current.reported && now - stall.current.since > 3000) {
        stall.current.reported = true;
        traceScan('worklet', 'no frames processed for 3 s while camera active', {
          level: 'warning',
          data: { framesProcessed: m.framesProcessed, lastStep: m.lastStep },
        });
      }

      // Decision-log: derive a structured reason from the current metrics
      // and append on transitions only. `fired` events are appended
      // separately from traceCaptureFired so they're never lost between ticks.
      const reason = deriveDecisionReason(m, captureThreshold, stableFrames.getDirty(), minStableFrames);
      if (!reasonsEqual(lastSampledReason.current, reason)) {
        lastSampledReason.current = reason;
        appendDecisionLog(buildLogEntry(m, reason));
        if (__DEV__) console.log('[scan:decision]', reason);
      }
    }, 500);
    return () => clearInterval(id);
  }, [metrics, stableFrames, captureThreshold, minStableFrames, appendDecisionLog]);
}

export function traceCaptureFired(id: string, captureUri: string, quad: Quad, frameSize: FrameSize, diag: CaptureDiagnostics) {
  const m = diag.metrics;
  useDecisionLog
    .getState()
    .append(buildLogEntry(m, { kind: 'fired', quadCentroid: { x: (quad[0].x + quad[2].x) / 2, y: (quad[0].y + quad[2].y) / 2 } }));
  const s = useScanSettings.getState();
  traceScan('fire', 'auto-capture fired', {
    captureId: id,
    data: {
      score: m.score,
      stability: m.stability,
      sharpness: m.sharpness,
      sharpnessRaw: diag.sharpnessRaw,
      coverage: m.coverage,
      brightness: m.brightness,
      stableFrames: diag.stableFrames,
      fps: m.detectionFps,
      frame: `${frameSize.width}x${frameSize.height}`,
      buffer: `${diag.bufferSize.width}x${diag.bufferSize.height}`,
      roi: diag.roi,
      bufferQuad: diag.bufferQuad.map((p) => [Math.round(p.x), Math.round(p.y)]),
      orientation: m.orientation,
      mirrored: m.isMirrored,
      threshold: s.captureThreshold,
      minStableFrames: s.minStableFrames,
      weights: [s.weightStability, s.weightSharpness, s.weightCoverage, s.weightBrightness],
    },
  });

  // Empty URI = worklet's warp/save step failed. Don't surface a tile, let the next stable frame retry.
  if (!captureUri) {
    traceScan('crop', 'warp/encode failed', {
      captureId: id,
      level: 'error',
      data: { error: diag.error, warpMs: diag.warpMs },
    });
    return;
  }
  logCropFile(id, captureUri, diag.warpMs);
}

function logCropFile(captureId: string, uri: string, warpMs: number) {
  try {
    const file = new File(uri);
    const exists = file.exists;
    traceScan('crop', 'crop saved', {
      captureId,
      level: exists ? 'debug' : 'error',
      data: { uri, exists, bytes: exists ? file.size : 0, warpMs },
    });
  } catch (e: unknown) {
    traceScan('crop', 'crop stat failed', { captureId, level: 'warning', data: describeError(e) });
  }
}
