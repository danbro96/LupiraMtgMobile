import type { Quad } from './types';

// --- Pure helpers (worklet-safe). Each is fully self-contained; cross-helper
// calls are forbidden because react-native-worklets does not reliably capture
// sibling helpers into the worklet runtime closure.

export function rotatedRectCorners(cx: number, cy: number, width: number, height: number, angleDeg: number): Quad {
  'worklet';
  const angleRad = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const halfW = width / 2;
  const halfH = height / 2;
  return [
    { x: cx + (-halfW) * cosA - (-halfH) * sinA, y: cy + (-halfW) * sinA + (-halfH) * cosA },
    { x: cx + halfW * cosA - (-halfH) * sinA, y: cy + halfW * sinA + (-halfH) * cosA },
    { x: cx + halfW * cosA - halfH * sinA, y: cy + halfW * sinA + halfH * cosA },
    { x: cx + (-halfW) * cosA - halfH * sinA, y: cy + (-halfW) * sinA + halfH * cosA },
  ];
}

export function orderQuadCorners(q: Quad): Quad {
  'worklet';
  // Find image-aligned TL/TR/BR/BL by sums and diffs of (x, y).
  let tlIdx = 0;
  if (q[1].x + q[1].y < q[tlIdx].x + q[tlIdx].y) tlIdx = 1;
  if (q[2].x + q[2].y < q[tlIdx].x + q[tlIdx].y) tlIdx = 2;
  if (q[3].x + q[3].y < q[tlIdx].x + q[tlIdx].y) tlIdx = 3;
  let brIdx = 0;
  if (q[1].x + q[1].y > q[brIdx].x + q[brIdx].y) brIdx = 1;
  if (q[2].x + q[2].y > q[brIdx].x + q[brIdx].y) brIdx = 2;
  if (q[3].x + q[3].y > q[brIdx].x + q[brIdx].y) brIdx = 3;
  let trIdx = 0;
  if (q[1].y - q[1].x < q[trIdx].y - q[trIdx].x) trIdx = 1;
  if (q[2].y - q[2].x < q[trIdx].y - q[trIdx].x) trIdx = 2;
  if (q[3].y - q[3].x < q[trIdx].y - q[trIdx].x) trIdx = 3;
  let blIdx = 0;
  if (q[1].y - q[1].x > q[blIdx].y - q[blIdx].x) blIdx = 1;
  if (q[2].y - q[2].x > q[blIdx].y - q[blIdx].x) blIdx = 2;
  if (q[3].y - q[3].x > q[blIdx].y - q[blIdx].x) blIdx = 3;
  const tl = q[tlIdx];
  const tr = q[trIdx];
  const br = q[brIdx];
  const bl = q[blIdx];

  // Portrait card in landscape sensor frame: image-aligned width > height
  // means the card's long axis lies along the image x-axis. Rotate the
  // corner array 90° CCW so the perspective transform downstream maps the
  // card's true top edge to the output's top edge.
  let dx = tl.x - tr.x; let dy = tl.y - tr.y;
  const widthA = Math.sqrt(dx * dx + dy * dy);
  dx = tl.x - bl.x; dy = tl.y - bl.y;
  const heightA = Math.sqrt(dx * dx + dy * dy);
  if (widthA > heightA) {
    return [bl, tl, tr, br];
  }
  return [tl, tr, br, bl];
}

/** Average of the four side lengths' shorter pair (≈ short edge of the quad). */
export function quadShortEdge(q: Quad): number {
  'worklet';
  let dx = q[0].x - q[1].x, dy = q[0].y - q[1].y;
  const top = Math.sqrt(dx * dx + dy * dy);
  dx = q[3].x - q[2].x; dy = q[3].y - q[2].y;
  const bottom = Math.sqrt(dx * dx + dy * dy);
  dx = q[0].x - q[3].x; dy = q[0].y - q[3].y;
  const left = Math.sqrt(dx * dx + dy * dy);
  dx = q[1].x - q[2].x; dy = q[1].y - q[2].y;
  const right = Math.sqrt(dx * dx + dy * dy);
  const w = (top + bottom) / 2;
  const h = (left + right) / 2;
  return Math.min(w, h);
}
