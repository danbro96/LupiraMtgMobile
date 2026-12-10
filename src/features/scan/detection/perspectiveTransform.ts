import type { Quad } from './useCardDetection';

/** Row-major 3×3 homography mapping `src` onto `dst`: the 8×8 system and LU solve of cv::getPerspectiveTransform. */
export function perspectiveTransform(src: Quad, dst: Quad): number[] {
  'worklet';
  const a: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    a.push([src[i].x, src[i].y, 1, 0, 0, 0, -src[i].x * dst[i].x, -src[i].y * dst[i].x, dst[i].x]);
  }
  for (let i = 0; i < 4; i += 1) {
    a.push([0, 0, 0, src[i].x, src[i].y, 1, -src[i].x * dst[i].y, -src[i].y * dst[i].y, dst[i].y]);
  }

  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 8; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < Number.EPSILON * 100) return [0, 0, 0, 0, 0, 0, 0, 0, 1];
    const swap = a[col];
    a[col] = a[pivot];
    a[pivot] = swap;
    for (let row = col + 1; row < 8; row += 1) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k < 9; k += 1) a[row][k] -= factor * a[col][k];
    }
  }

  const h = [0, 0, 0, 0, 0, 0, 0, 0, 1];
  for (let row = 7; row >= 0; row -= 1) {
    let sum = a[row][8];
    for (let k = row + 1; k < 8; k += 1) sum -= a[row][k] * h[k];
    h[row] = sum / a[row][row];
  }
  return h;
}
