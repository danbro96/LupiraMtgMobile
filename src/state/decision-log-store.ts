import { create } from 'zustand';
import type { DetectionMetrics } from '../domain/detection/types';
import type { DecisionReason } from '../domain/detection/policy';
import { appendCapped } from '../domain/appendCapped';

export type DecisionLogEntry = {
  ts: number;
  reason: DecisionReason;
  composite: number;
  stability: number;
  sharpness: number;
  coverage: number;
  brightness: number;
  brightnessFit: number;
  inHysteresis: boolean;
  hardFloorPass: boolean;
  cooldownActive: boolean;
  detectionFps: number;
  framesProcessed: number;
  /** Detector internals — explain `no-quad` (edges found but no contour passed the fill/aspect gates). */
  edgePixelCount: number;
  contourCount: number;
  largeContourCount: number;
  candidateQuadCount: number;
  clippedQuadCount: number;
  largestContourFillPct: number;
  largestContourAspect: number;
  lastStep: string;
  lastError: string;
};

const MAX_LOG_ENTRIES = 200;

type LogState = {
  entries: DecisionLogEntry[];
  /**
   * Mirror of the most recent reason, kept separately so the always-on status
   * pill can read it via a cheap selector without subscribing to the whole
   * `entries` array (which mutates frequently).
   */
  latest: DecisionLogEntry | null;
  append: (entry: DecisionLogEntry) => void;
  clear: () => void;
};

export const useDecisionLog = create<LogState>((set) => ({
  entries: [],
  latest: null,
  append: (entry) =>
    set((s) => ({ entries: appendCapped(s.entries, entry, MAX_LOG_ENTRIES), latest: entry })),
  clear: () => set({ entries: [], latest: null }),
}));

/**
 * Sample selector for the always-on status pill. Returns just the latest
 * entry — re-renders only when a new decision is appended (i.e. on a
 * transition), not on every internal-only change.
 */
export const selectLatestDecision = (s: LogState) => s.latest;

/**
 * Compose a `DecisionLogEntry` from a metrics snapshot + a derived reason.
 * Pure helper; safe to call from the JS-thread polling effect.
 */
export function buildLogEntry(
  m: DetectionMetrics,
  reason: DecisionReason,
): DecisionLogEntry {
  return {
    ts: Date.now(),
    reason,
    composite: m.score,
    stability: m.stability,
    sharpness: m.sharpness,
    coverage: m.coverage,
    brightness: m.brightness,
    brightnessFit: m.brightnessFit,
    inHysteresis: m.inHysteresis,
    hardFloorPass: m.hardFloorPass,
    cooldownActive: m.cooldownActive,
    detectionFps: m.detectionFps,
    framesProcessed: m.framesProcessed,
    edgePixelCount: m.edgePixelCount,
    contourCount: m.contourCount,
    largeContourCount: m.largeContourCount,
    candidateQuadCount: m.candidateQuadCount,
    clippedQuadCount: m.clippedQuadCount,
    largestContourFillPct: m.largestContourFillPct,
    largestContourAspect: m.largestContourAspect,
    lastStep: m.lastStep,
    lastError: m.lastError,
  };
}

/**
 * True if two `DecisionReason`s describe the same situation. Used to
 * de-duplicate consecutive identical entries — a long blocked-sharpness
 * stretch should appear as one entry, not 60.
 */
export function reasonsEqual(a: DecisionReason | undefined, b: DecisionReason): boolean {
  if (!a) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'blocked-floor' && b.kind === 'blocked-floor') {
    return a.floor === b.floor;
  }
  if (a.kind === 'no-quad' && b.kind === 'no-quad') {
    return a.clipped === b.clipped;
  }
  // For other kinds, kind alone is enough — the small numeric drift from
  // frame to frame doesn't constitute a meaningfully new state.
  return true;
}
