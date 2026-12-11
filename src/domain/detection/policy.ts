// --- Decision-policy hard floors. Each signal must clear its floor every
// frame; a single failure resets the stable counter regardless of composite.
export const HARD_FLOORS = {
  coverage: 0.2,
  stability: 0.55,
  sharpness: 0.65,
  /** Raw luminance band (0..255) the captured frame must sit inside. */
  brightnessMin: 30,
  brightnessMax: 235,
} as const;

/**
 * Trigger-policy constants used by the worklet.
 *
 * - HYSTERESIS_BAND: the score enters the band at `captureThreshold` and only leaves below `captureThreshold - band`
 * - COOLDOWN_CENTROID_FRACTION: after a capture, a card whose centroid is within this × shortEdge of the captured
 *   one is treated as the same card and cannot re-fire until it leaves the frame
 */
export const HYSTERESIS_BAND = 0.12;
export const COOLDOWN_CENTROID_FRACTION = 0.4;

/**
 * Categorised reason for the *current* decision-policy state. The pill renders one line per kind; the log
 * screen renders the same kind plus structured fields. Structured rather than a free-form string so
 * consumers can colour-code, sort or filter without re-parsing.
 */
type FloorName = 'coverage' | 'stability' | 'sharpness' | 'brightness';

export type DecisionReason =
  | { kind: 'no-quad'; clipped: boolean }
  | { kind: 'below-band'; composite: number; thresholdLow: number; thresholdHigh: number }
  | {
      kind: 'blocked-floor';
      floor: FloorName;
      value: number;
      threshold: number;
    }
  | { kind: 'cooldown' }
  | { kind: 'progressing'; stableFrames: number; minStableFrames: number }
  | { kind: 'fired'; quadCentroid: { x: number; y: number } };

export type DecisionInput = {
  coverage: number;
  stability: number;
  sharpness: number;
  brightnessRaw: number;
  composite: number;
  /** Upper edge of the hysteresis band; the lower edge is this minus `HYSTERESIS_BAND`. */
  thresholdHigh: number;
  wasInBand: boolean;
  cooldownActive: boolean;
  detectedThisFrame: boolean;
  stableFrames: number;
  minStableFrames: number;
  autoCaptureEnabled: boolean;
};

export type Decision = {
  reason: DecisionReason;
  hardFloorPass: boolean;
  inBand: boolean;
  stableFrames: number;
  fire: boolean;
};

export function decide(input: DecisionInput): Decision {
  'worklet';
  // Report the worst-failing hard floor (largest *relative* gap below it).
  const tooBright = input.brightnessRaw > HARD_FLOORS.brightnessMax;
  const brightnessThreshold = tooBright ? HARD_FLOORS.brightnessMax : HARD_FLOORS.brightnessMin;
  const floors: [FloorName, number, number, number][] = [
    ['coverage', input.coverage, HARD_FLOORS.coverage, HARD_FLOORS.coverage - input.coverage],
    ['stability', input.stability, HARD_FLOORS.stability, HARD_FLOORS.stability - input.stability],
    ['sharpness', input.sharpness, HARD_FLOORS.sharpness, HARD_FLOORS.sharpness - input.sharpness],
    [
      'brightness',
      input.brightnessRaw,
      brightnessThreshold,
      tooBright ? input.brightnessRaw - brightnessThreshold : brightnessThreshold - input.brightnessRaw,
    ],
  ];
  let worst: { floor: FloorName; value: number; threshold: number; gap: number } | null = null;
  for (const [floor, value, threshold, shortfall] of floors) {
    const gap = shortfall / threshold;
    if (shortfall > 0 && (!worst || gap > worst.gap)) worst = { floor, value, threshold, gap };
  }
  const hardFloorPass = worst === null;

  const thresholdLow = input.thresholdHigh - HYSTERESIS_BAND;
  let inBand = input.wasInBand;
  if (!inBand && input.composite >= input.thresholdHigh) {
    inBand = true;
  } else if (inBand && input.composite < thresholdLow) {
    inBand = false;
  }

  const passes = hardFloorPass && inBand && !input.cooldownActive;
  const stableFrames = !passes ? 0 : input.detectedThisFrame ? input.stableFrames + 1 : input.stableFrames;
  const fire = passes && input.detectedThisFrame && input.autoCaptureEnabled && stableFrames >= input.minStableFrames;

  // Ahead of the floors: once captured, "next card" is the actionable message whatever the signals do.
  let reason: DecisionReason;
  if (input.cooldownActive) {
    reason = { kind: 'cooldown' };
  } else if (worst) {
    reason = { kind: 'blocked-floor', floor: worst.floor, value: worst.value, threshold: worst.threshold };
  } else if (!inBand) {
    reason = { kind: 'below-band', composite: input.composite, thresholdHigh: input.thresholdHigh, thresholdLow };
  } else {
    reason = { kind: 'progressing', stableFrames, minStableFrames: input.minStableFrames };
  }

  return { reason, hardFloorPass, inBand, stableFrames, fire };
}
