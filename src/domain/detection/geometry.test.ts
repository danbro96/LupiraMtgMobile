import { describe, expect, it } from 'vitest';
import { orderQuadCorners, quadShortEdge, rotatedRectCorners } from './geometry';
import type { Quad } from './types';

const rounded = (q: Quad) => q.map(p => ({ x: Math.round(p.x * 1e6) / 1e6 + 0, y: Math.round(p.y * 1e6) / 1e6 + 0 }));

describe('rotatedRectCorners', () => {
  it('spans the rect around its centre when unrotated', () => {
    expect(rounded(rotatedRectCorners(50, 40, 20, 10, 0))).toEqual([
      { x: 40, y: 35 },
      { x: 60, y: 35 },
      { x: 60, y: 45 },
      { x: 40, y: 45 },
    ]);
  });

  it('turns the corners with the angle', () => {
    expect(rounded(rotatedRectCorners(0, 0, 20, 10, 90))).toEqual([
      { x: 5, y: -10 },
      { x: 5, y: 10 },
      { x: -5, y: 10 },
      { x: -5, y: -10 },
    ]);
  });
});

describe('orderQuadCorners', () => {
  it('orders a portrait quad as TL, TR, BR, BL whatever the input order', () => {
    const tl = { x: 10, y: 10 };
    const tr = { x: 60, y: 12 };
    const br = { x: 62, y: 80 };
    const bl = { x: 8, y: 78 };
    expect(orderQuadCorners([br, bl, tl, tr])).toEqual([tl, tr, br, bl]);
  });

  it('rotates a landscape quad so the card’s top edge leads', () => {
    const tl = { x: 0, y: 0 };
    const tr = { x: 100, y: 0 };
    const br = { x: 100, y: 70 };
    const bl = { x: 0, y: 70 };
    expect(orderQuadCorners([tl, tr, br, bl])).toEqual([bl, tl, tr, br]);
  });
});

describe('quadShortEdge', () => {
  it('is the shorter of the averaged side pairs', () => {
    expect(quadShortEdge([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 70 }, { x: 0, y: 70 }])).toBe(50);
  });
});
