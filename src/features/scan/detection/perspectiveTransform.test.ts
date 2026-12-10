import { describe, expect, it } from 'vitest';
import { perspectiveTransform } from './perspectiveTransform';
import type { Point, Quad } from './useCardDetection';

const W = 1200;
const H = 1680;
const output: Quad = [
  { x: 0, y: 0 },
  { x: W - 1, y: 0 },
  { x: W - 1, y: H - 1 },
  { x: 0, y: H - 1 },
];

function project(h: number[], p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

describe('perspectiveTransform', () => {
  it('maps each corner of a skewed card quad onto the output corners', () => {
    const card: Quad = [
      { x: 431.37, y: 588.62 },
      { x: 418.9, y: 92.45 },
      { x: 788.14, y: 101.73 },
      { x: 802.55, y: 597.08 },
    ];
    const h = perspectiveTransform(card, output);
    for (let i = 0; i < 4; i += 1) {
      const p = project(h, card[i]);
      expect(p.x).toBeCloseTo(output[i].x, 6);
      expect(p.y).toBeCloseTo(output[i].y, 6);
    }
    expect(h[8]).toBe(1);
  });

  it('reduces an axis-aligned rectangle to scale plus translation', () => {
    const rect: Quad = [
      { x: 100, y: 50 },
      { x: 400, y: 50 },
      { x: 400, y: 470 },
      { x: 100, y: 470 },
    ];
    const h = perspectiveTransform(rect, output);
    const sx = (W - 1) / 300;
    const sy = (H - 1) / 420;
    const expected = [sx, 0, -100 * sx, 0, sy, -50 * sy, 0, 0, 1];
    expected.forEach((v, i) => expect(h[i]).toBeCloseTo(v, 9));
  });

  it('returns the identity for identical quads', () => {
    const h = perspectiveTransform(output, output);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => expect(h[i]).toBeCloseTo(v, 12));
  });

  it('returns the zero matrix with h22 = 1 for a degenerate source, as cv::solve does', () => {
    const line: Quad = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 20 },
      { x: 30, y: 30 },
    ];
    expect(perspectiveTransform(line, output)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });
});
