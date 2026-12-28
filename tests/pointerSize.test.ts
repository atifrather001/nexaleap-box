import { describe, expect, it } from 'vitest';
import { installPointerSize, scalePointer } from '../src/renderer/src/lib/pointerSize';

function image(rows: string[]): [Uint8Array, number, number] {
  const data = rows.flatMap((row) => [...row].flatMap((pixel) => (pixel === 'o' ? [255, 255, 255, 255] : [0, 0, 0, 0])));
  return [Uint8Array.from(data), rows[0].length, rows.length];
}

describe('pointer size', () => {
  it('cuts empty margins, enlarges the shape and keeps the point that clicks', () => {
    const [rgba, width, height] = image(['.....', '.ooo.', '.ooo.', '.....']);
    const result = scalePointer(rgba, 2, 1, width, height, 2);
    expect([result.width, result.height, result.hotX, result.hotY]).toEqual([6, 4, 2, 0]);
    expect(result.rgba.every((value) => value === 255)).toBe(true);
  });

  it('keeps a click point outside the drawing, and white edges white', () => {
    const [rgba, width, height] = image(['...', '..o']);
    const result = scalePointer(rgba, 0, 0, width, height, 3);
    expect([result.width, result.height, result.hotX, result.hotY]).toEqual([9, 6, 0, 0]);
    for (let i = 0; i < result.rgba.length; i += 4) if (result.rgba[i + 3]) expect(result.rgba[i]).toBe(255);
  });

  it('never exceeds the size Chromium accepts', () => {
    const [rgba, width, height] = image(Array(100).fill('o'.repeat(50)));
    const result = scalePointer(rgba, 49, 99, width, height, 3);
    expect([result.width, result.height]).toEqual([64, 128]);
    expect(result.hotX).toBeLessThan(64);
  });

  it('leaves the original size and hidden pointers alone', () => {
    const calls: number[][] = [];
    const rfb = { _cursor: { change: (...[, ...rest]: any[]) => void calls.push(rest) } };
    let size: 'small' | 'large' = 'small';
    installPointerSize(rfb, () => size);
    const [rgba, width, height] = image(['.o']);
    rfb._cursor.change(rgba, 1, 0, width, height);
    size = 'large';
    rfb._cursor.change(rgba, 1, 0, width, height);
    rfb._cursor.change(new Uint8Array(), 0, 0, 0, 0);
    expect(calls).toEqual([[1, 0, 2, 1], [0, 0, 2, 2], [0, 0, 0, 0]]);
  });
});
