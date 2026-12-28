import type { PointerSize } from '@shared/types';

export const POINTER_SCALES: Record<PointerSize, number> = { small: 1, medium: 1.5, large: 2, huge: 3 };

/** Chromium ignores pointers larger than this. */
const MAX_SIDE = 128;

export interface PointerImage {
  rgba: Uint8Array;
  hotX: number;
  hotY: number;
  width: number;
  height: number;
}

type Change = (rgba: ArrayLike<number>, hotX: number, hotY: number, width: number, height: number) => void;

/**
 * Enlarges a pointer. Empty margins are cut first, because Chromium swaps large
 * pointers for the Windows arrow when their image would cross the window's edge.
 */
export function scalePointer(rgba: ArrayLike<number>, hotX: number, hotY: number, width: number, height: number, scale: number): PointerImage {
  let left = Math.min(Math.max(hotX, 0), width - 1);
  let top = Math.min(Math.max(hotY, 0), height - 1);
  let right = left;
  let bottom = top;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!rgba[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const cutWidth = right - left + 1;
  const cutHeight = bottom - top + 1;
  const factor = Math.min(scale, MAX_SIDE / cutWidth, MAX_SIDE / cutHeight);
  const outWidth = Math.max(1, Math.round(cutWidth * factor));
  const outHeight = Math.max(1, Math.round(cutHeight * factor));
  const out = new Uint8Array(outWidth * outHeight * 4);

  for (let y = 0; y < outHeight; y += 1) {
    const sourceY = Math.min(Math.max((y + 0.5) / factor - 0.5, 0), cutHeight - 1);
    const y0 = Math.floor(sourceY);
    for (let x = 0; x < outWidth; x += 1) {
      const sourceX = Math.min(Math.max((x + 0.5) / factor - 0.5, 0), cutWidth - 1);
      const x0 = Math.floor(sourceX);
      // Blend the four nearest pixels, each counted by its opacity so that empty ones add no colour.
      const sum = [0, 0, 0];
      let alpha = 0;
      for (const [px, py, weight] of [
        [x0, y0, (1 - (sourceX - x0)) * (1 - (sourceY - y0))],
        [x0 + 1, y0, (sourceX - x0) * (1 - (sourceY - y0))],
        [x0, y0 + 1, (1 - (sourceX - x0)) * (sourceY - y0)],
        [x0 + 1, y0 + 1, (sourceX - x0) * (sourceY - y0)]
      ]) {
        if (weight === 0) continue;
        const at = ((py + top) * width + px + left) * 4;
        const share = weight * rgba[at + 3];
        alpha += share;
        for (let c = 0; c < 3; c += 1) sum[c] += share * rgba[at + c];
      }
      if (alpha === 0) continue;
      const at = (y * outWidth + x) * 4;
      for (let c = 0; c < 3; c += 1) out[at + c] = Math.round(sum[c] / alpha);
      out[at + 3] = Math.round(alpha);
    }
  }
  return {
    rgba: out,
    hotX: Math.min(outWidth - 1, Math.max(0, Math.round((hotX - left) * factor))),
    hotY: Math.min(outHeight - 1, Math.max(0, Math.round((hotY - top) * factor))),
    width: outWidth,
    height: outHeight
  };
}

/** Draws every pointer of this session, the plain arrow included, at the chosen size. */
export function installPointerSize(rfb: object, size: () => PointerSize): void {
  const cursor = (rfb as { _cursor?: { change?: Change } })._cursor;
  const change = cursor?.change;
  if (!cursor || !change) return;
  cursor.change = (rgba, hotX, hotY, width, height) => {
    const scale = POINTER_SCALES[size()];
    if (scale === 1 || width === 0 || height === 0) return change.call(cursor, rgba, hotX, hotY, width, height);
    const scaled = scalePointer(rgba, hotX, hotY, width, height, scale);
    change.call(cursor, scaled.rgba, scaled.hotX, scaled.hotY, scaled.width, scaled.height);
  };
}
