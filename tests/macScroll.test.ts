import { describe, expect, it } from 'vitest';
import { ScrollSteps } from '../src/renderer/src/lib/macScroll';

describe('scrolling on a Mac', () => {
  it('scrolls several steps for one wheel notch, by the chosen speed', () => {
    const notch = (speed: 'slow' | 'normal' | 'fast'): number => new ScrollSteps().add(0, 100, 0, speed).y;
    expect([notch('slow'), notch('normal'), notch('fast')]).toEqual([2, 5, 10]);
    expect(new ScrollSteps().add(0, -3, 1, 'normal').y).toBe(-5);
  });

  it('adds up small touchpad movements without losing any', () => {
    const steps = new ScrollSteps();
    let total = 0;
    for (let i = 0; i < 100; i += 1) total += steps.add(0, 7, 0, 'normal').y;
    expect(total).toBe(35);
  });

  it('turns round at once and limits a hard flick', () => {
    const steps = new ScrollSteps();
    steps.add(0, 19, 0, 'normal');
    expect(steps.add(0, -20, 0, 'normal').y).toBe(-1);
    expect(steps.add(5000, 0, 0, 'normal').x).toBe(30);
  });
});
