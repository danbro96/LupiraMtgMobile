import { describe, expect, it } from 'vitest';
import { brightnessFitScore, coverageScore, sharpnessScore, stabilityScore } from './scores';
import type { Quad } from './types';

const square = (x: number, y: number, size: number): Quad => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

describe('stabilityScore', () => {
  it('needs two frames of history', () => {
    expect(stabilityScore(square(0, 0, 200), [square(0, 0, 200)], 200)).toBe(0);
  });

  it('is 1 for a still quad and 0 once the drift reaches the ceiling', () => {
    const still = square(0, 0, 200);
    expect(stabilityScore(still, [still, still, still], 200)).toBe(1);
    // Ceiling = 5% of a 200 px short edge = 10 px of average corner drift.
    expect(stabilityScore(square(10, 0, 200), [still, still, square(10, 0, 200)], 200)).toBe(0);
    expect(stabilityScore(square(5, 0, 200), [still, still, square(5, 0, 200)], 200)).toBeCloseTo(0.5);
  });

  it('floors the ceiling for tiny quads', () => {
    const still = square(0, 0, 20);
    expect(stabilityScore(square(3, 0, 20), [still, square(3, 0, 20)], 20)).toBeCloseTo(0.5);
  });
});

describe('coverageScore', () => {
  it('ramps from 10% to 35% of the detection area', () => {
    expect(coverageScore(square(0, 0, 10), 100, 100)).toBe(0);
    const rect: Quad = [{ x: 0, y: 0 }, { x: 45, y: 0 }, { x: 45, y: 50 }, { x: 0, y: 50 }];
    expect(coverageScore(rect, 100, 100)).toBeCloseTo(0.5);
    expect(coverageScore(square(0, 0, 80), 100, 100)).toBe(1);
  });
});

describe('sharpnessScore', () => {
  it('normalises the raw Laplacian mean and caps at 1', () => {
    expect(sharpnessScore(0)).toBe(0);
    expect(sharpnessScore(30)).toBeCloseTo(0.5);
    expect(sharpnessScore(120)).toBe(1);
  });
});

describe('brightnessFitScore', () => {
  it('is 1 inside the soft band and ramps to 0 at the hard floors', () => {
    expect(brightnessFitScore(30)).toBe(0);
    expect(brightnessFitScore(55)).toBeCloseTo(0.5);
    expect(brightnessFitScore(140)).toBe(1);
    expect(brightnessFitScore(217.5)).toBeCloseTo(0.5);
    expect(brightnessFitScore(235)).toBe(0);
  });
});
