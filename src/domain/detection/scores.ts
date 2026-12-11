import { HARD_FLOORS } from './policy';
import type { Quad } from './types';

/**
 * Sharpness normalisation divisor for the mean-absolute-Laplacian metric (YUV-Y small Mat, 3×3 kernel). On
 * device, sharp sleeved-card captures measured 53–63 raw and a motion-blurred one 31 — which still OCRs to
 * mush. Dividing by 60 keeps them apart; with the 0.65 hard floor the gate sits at raw ≈ 39.
 */
const SHARPNESS_NORM_DIVISOR = 60;
/**
 * Stability ceiling as a fraction of the *quad's short edge*: 0.05 accepts up to 5% of the card's short side
 * worth of average corner displacement before stability drops to 0. Relative rather than an absolute pixel
 * ceiling, so hand-steadiness requirements scale with how big the card looks on screen.
 */
const STABILITY_CEILING_FRACTION = 0.05;
/** Minimum effective ceiling in pixels — protects against tiny / degenerate quads. */
const STABILITY_CEILING_MIN = 6;

/**
 * Stability score in [0..1] using a *relative* ceiling: the average corner displacement at which stability hits 0
 * is `STABILITY_CEILING_FRACTION` of the quad's short edge, floored at `STABILITY_CEILING_MIN`.
 */
export function stabilityScore(current: Quad, history: Quad[], shortEdge: number): number {
  'worklet';
  if (history.length < 2) return 0;
  const ceiling = Math.max(STABILITY_CEILING_MIN, shortEdge * STABILITY_CEILING_FRACTION);
  let total = 0;
  let samples = 0;
  for (let i = 0; i < history.length - 1; i += 1) {
    const prev = history[i];
    for (let c = 0; c < 4; c += 1) {
      const dx = prev[c].x - current[c].x;
      const dy = prev[c].y - current[c].y;
      total += Math.sqrt(dx * dx + dy * dy);
      samples += 1;
    }
  }
  const avg = samples > 0 ? total / samples : ceiling;
  const ratio = 1 - avg / ceiling;
  if (!Number.isFinite(ratio)) return 0;
  if (ratio < 0) return 0;
  if (ratio > 1) return 1;
  return ratio;
}

export function coverageScore(quad: Quad, w: number, h: number): number {
  'worklet';
  // Inline shoelace formula on the 4 corners.
  const a = quad[0]; const b = quad[1]; const c = quad[2]; const d = quad[3];
  const area = Math.abs(
    a.x * b.y - b.x * a.y + (b.x * c.y - c.x * b.y) + (c.x * d.y - d.x * c.y) + (d.x * a.y - a.x * d.y),
  ) / 2;
  // No upper penalty: filling the guide is the intended framing; overflow is rejected via ROI_EDGE_MARGIN.
  const fraction = area / (w * h);
  if (fraction <= 0.1) return 0;
  if (fraction < 0.35) return (fraction - 0.1) / 0.25;
  return 1;
}

export function sharpnessScore(sharpnessRaw: number): number {
  'worklet';
  return sharpnessRaw <= 0 ? 0 : Math.min(1, sharpnessRaw / SHARPNESS_NORM_DIVISOR);
}

/** Brightness fit in [0..1]: 1.0 inside [80, 200], ramping linearly to 0 at the hard-floor edges. */
export function brightnessFitScore(meanLum: number): number {
  'worklet';
  const HARD_MIN = HARD_FLOORS.brightnessMin;
  const HARD_MAX = HARD_FLOORS.brightnessMax;
  const SOFT_MIN = 80;
  const SOFT_MAX = 200;
  if (meanLum <= HARD_MIN || meanLum >= HARD_MAX) return 0;
  if (meanLum >= SOFT_MIN && meanLum <= SOFT_MAX) return 1;
  if (meanLum < SOFT_MIN) {
    return (meanLum - HARD_MIN) / (SOFT_MIN - HARD_MIN);
  }
  // meanLum > SOFT_MAX
  return 1 - (meanLum - SOFT_MAX) / (HARD_MAX - SOFT_MAX);
}
