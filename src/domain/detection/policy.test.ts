import { describe, expect, it } from 'vitest';
import { decide, HARD_FLOORS, HYSTERESIS_BAND, type DecisionInput } from './policy';

const passing: DecisionInput = {
  coverage: 0.8,
  stability: 0.9,
  sharpness: 0.9,
  brightnessRaw: 140,
  composite: 0.9,
  thresholdHigh: 0.78,
  wasInBand: false,
  cooldownActive: false,
  detectedThisFrame: true,
  stableFrames: 0,
  minStableFrames: 4,
  autoCaptureEnabled: true,
};

describe('decide', () => {
  it('progresses one stable frame per passing frame', () => {
    expect(decide(passing)).toEqual({
      reason: { kind: 'progressing', stableFrames: 1, minStableFrames: 4 },
      hardFloorPass: true,
      inBand: true,
      stableFrames: 1,
      fire: false,
    });
  });

  it('fires once the stable count reaches minStableFrames', () => {
    expect(decide({ ...passing, wasInBand: true, stableFrames: 2 }).fire).toBe(false);
    expect(decide({ ...passing, wasInBand: true, stableFrames: 3 })).toMatchObject({ stableFrames: 4, fire: true });
  });

  it('never fires with auto-capture off', () => {
    expect(decide({ ...passing, wasInBand: true, stableFrames: 40, autoCaptureEnabled: false })).toMatchObject({
      stableFrames: 41,
      fire: false,
    });
  });

  it('holds the count on a grace frame and never fires on one', () => {
    expect(decide({ ...passing, wasInBand: true, stableFrames: 3, detectedThisFrame: false })).toEqual({
      reason: { kind: 'progressing', stableFrames: 3, minStableFrames: 4 },
      hardFloorPass: true,
      inBand: true,
      stableFrames: 3,
      fire: false,
    });
    expect(decide({ ...passing, wasInBand: true, stableFrames: 9, detectedThisFrame: false }).fire).toBe(false);
    expect(decide({ ...passing, stableFrames: 3, sharpness: 0.1, detectedThisFrame: false }).stableFrames).toBe(0);
  });

  it('reports the worst floor relative to its threshold and resets the count', () => {
    const d = decide({ ...passing, stableFrames: 3, coverage: 0.15, sharpness: 0.3 });
    expect(d).toMatchObject({ hardFloorPass: false, stableFrames: 0, fire: false });
    expect(d.reason).toEqual({ kind: 'blocked-floor', floor: 'sharpness', value: 0.3, threshold: HARD_FLOORS.sharpness });
  });

  it('measures glare against the upper brightness floor', () => {
    expect(decide({ ...passing, brightnessRaw: 250 }).reason).toEqual({
      kind: 'blocked-floor',
      floor: 'brightness',
      value: 250,
      threshold: HARD_FLOORS.brightnessMax,
    });
  });

  it('enters the band at the threshold and leaves it only below the band', () => {
    expect(decide({ ...passing, composite: 0.77 })).toMatchObject({ inBand: false, stableFrames: 0 });
    expect(decide({ ...passing, composite: 0.78 }).inBand).toBe(true);
    expect(decide({ ...passing, wasInBand: true, composite: 0.78 - HYSTERESIS_BAND + 0.01 }).inBand).toBe(true);
    expect(decide({ ...passing, wasInBand: true, composite: 0.78 - HYSTERESIS_BAND - 0.01 }).inBand).toBe(false);
  });

  it('reports below-band with both edges', () => {
    expect(decide({ ...passing, composite: 0.5 }).reason).toEqual({
      kind: 'below-band',
      composite: 0.5,
      thresholdHigh: 0.78,
      thresholdLow: 0.78 - HYSTERESIS_BAND,
    });
  });

  it('blocks during cooldown ahead of any floor', () => {
    const d = decide({ ...passing, wasInBand: true, stableFrames: 3, cooldownActive: true, sharpness: 0.1 });
    expect(d).toMatchObject({ reason: { kind: 'cooldown' }, stableFrames: 0, fire: false });
  });
});
