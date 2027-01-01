import { describe, expect, it } from 'vitest';
import { nextZoom } from '../src/renderer/src/lib/zoom';

describe('zoom steps', () => {
  it('moves to the next step from any fitted size', () => {
    expect(nextZoom(1, 'in')).toBe(1.1);
    expect(nextZoom(1, 'out')).toBe(0.9);
    expect(nextZoom(0.58, 'in')).toBe(0.67);
    expect(nextZoom(0.58, 'out')).toBe(0.5);
  });

  it('skips a step that would look the same', () => {
    expect(nextZoom(0.998, 'in')).toBe(1.1);
    expect(nextZoom(1.002, 'out')).toBe(0.9);
  });

  it('stops at both ends', () => {
    expect(nextZoom(4, 'in')).toBeNull();
    expect(nextZoom(0.25, 'out')).toBeNull();
  });
});
