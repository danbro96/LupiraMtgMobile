export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];

export type FrameSize = { width: number; height: number };

export type DetectionMetrics = {
  /** Composite soft score in [0..1]. */
  score: number;
  stability: number;
  sharpness: number;
  coverage: number;
  /** Soft brightness-fit score in [0..1] (penalty curve around [80, 200]). */
  brightnessFit: number;
  /** Raw mean luminance of the detection ROI in [0..255]. */
  brightness: number;
  detectionFps: number;
  frameSize: FrameSize;
  hasQuad: boolean;
  /** True if every per-signal hard floor is currently satisfied. */
  hardFloorPass: boolean;
  /** True if the composite score has entered the hysteresis band. */
  inHysteresis: boolean;
  /** True while the last captured card is still in view; cleared once it leaves the frame or moves away. */
  cooldownActive: boolean;
  pixelFormat: string;
  orientation: string;
  isMirrored: boolean;
  bytesPerRow: number;
  planesCount: number;
  contourCount: number;
  candidateQuadCount: number;
  /** Card-shaped contours rejected because a corner touches the guide edge (card overflows the guide). */
  clippedQuadCount: number;
  historyDepth: number;
  edgePixelCount: number;
  largeContourCount: number;
  /** Fill ratio of the largest contour as a 0-100 percentage. */
  largestContourFillPct: number;
  largestContourAspect: number;
  framesProcessed: number;
  lastBufferBytes: number;
  lastError: string;
  lastStep: string;
};

/**
 * Worklet-side snapshot taken at the instant auto-capture fired. The shared `metrics` value is overwritten
 * by the next frame, so JS must not read it back for the fire record.
 */
export type CaptureDiagnostics = {
  metrics: DetectionMetrics;
  stableFrames: number;
  sharpnessRaw: number;
  /** Quad corners in Y-plane buffer pixels — the exact source of the warp. */
  bufferQuad: Quad;
  bufferSize: FrameSize;
  roi: { x: number; y: number; width: number; height: number };
  warpMs: number;
  /** Empty unless warp/encode threw; `captureUri` is then empty too. */
  error: string;
};

/** Portrait short/long ratio of an MTG card. */
export const MTG_ASPECT = 2.5 / 3.5;

/**
 * Fraction of the buffer's *short* axis that the centred detection-ROI takes.
 * The companion display-side GuideFrame uses the same value so the on-screen
 * guide rectangle aligns with where the worklet actually looks.
 */
export const GUIDE_SHORT_FRACTION = 0.55;

// --- Decision-policy hard floors. Each signal must clear its floor every
// frame; a single failure resets the stable counter regardless of composite.
// Exported so the JS-thread debug log can derive *which* floor blocked
// without duplicating the constants.
export const HARD_FLOORS = {
  coverage: 0.2,
  stability: 0.55,
  sharpness: 0.65,
  /** Raw luminance band (0..255) the captured frame must sit inside. */
  brightnessMin: 30,
  brightnessMax: 235,
} as const;
