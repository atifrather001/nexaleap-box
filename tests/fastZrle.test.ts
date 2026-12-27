import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FastZrleDecoder } from '../src/renderer/src/lib/fastZrle';
import { RGB565_TO_RGBA } from '../src/renderer/src/lib/fewerColours';

const core = new URL('../node_modules/@novnc/novnc/core/', import.meta.url).href;
const { default: Inflate } = await import(/* @vite-ignore */ `${core}inflator.js`);
const { default: NoVncDecoder } = await import(/* @vite-ignore */ `${core}decoders/zrle.js`);

const SIZE = 300;

let seed = 7;
function random(limit: number): number {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return (seed >> 8) % limit;
}
let sixteenBit: 'off' | 'wire' | 'expanded' = 'off';
function pixel(): number[] {
  if (sixteenBit === 'off') return [random(256), random(256), random(256)];
  const value = random(65536);
  if (sixteenBit === 'wire') return [value & 255, value >> 8];
  const rgba = RGB565_TO_RGBA[value];
  return [rgba & 255, (rgba >> 8) & 255, (rgba >> 16) & 255];
}
function runLength(length: number): number[] {
  const bytes: number[] = [];
  let rest = length - 1;
  for (; rest >= 255; rest -= 255) bytes.push(255);
  return [...bytes, rest];
}

function tile(type: number, width: number, height: number): number[] {
  const area = width * height;
  const paletteSize = type > 128 ? type - 128 : type;
  const palette = Array.from({ length: type === 0 || type === 128 ? 0 : paletteSize }, pixel).flat();
  const out = [type, ...palette];
  if (type === 0) for (let i = 0; i < area; i += 1) out.push(...pixel());
  else if (type > 1 && type <= 16) {
    const bits = type <= 2 ? 1 : type <= 4 ? 2 : 4;
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 8 / bits) {
        let packed = 0;
        for (let i = 0; i < 8 / bits; i += 1) packed = (packed << bits) | random(type);
        out.push(packed);
      }
    }
  } else if (type >= 128) {
    for (let done = 0; done < area; ) {
      const run = Math.min(area - done, random(4) === 0 ? 1 + random(1500) : 1 + random(5));
      if (type === 128) out.push(...pixel(), ...runLength(run));
      else if (run === 1) out.push(random(paletteSize));
      else out.push(128 + random(paletteSize), ...runLength(run));
      done += run;
    }
  }
  return out;
}

class Screen {
  pixels = new Uint8Array(SIZE * SIZE * 4);
  blitImage(x: number, y: number, width: number, height: number, data: Uint8Array): void {
    for (let row = 0; row < height; row += 1) {
      this.pixels.set(data.subarray(row * width * 4, (row + 1) * width * 4), ((y + row) * SIZE + x) * 4);
    }
  }
  fillRect(x: number, y: number, width: number, height: number, [r, g, b]: number[]): void {
    for (let row = y; row < y + height; row += 1) {
      for (let column = x; column < x + width; column += 1) this.pixels.set([r, g, b, 255], (row * SIZE + column) * 4);
    }
  }
}

function socket(payload: Buffer): { rQwait: () => boolean; rQshift32: () => number; rQshiftBytes: () => Uint8Array } {
  return { rQwait: () => false, rQshift32: () => payload.length, rQshiftBytes: () => new Uint8Array(payload) };
}

/** One zlib stream shared by all updates, flushed after each, as VNC servers send it. */
async function compress(updates: number[][]): Promise<Buffer[]> {
  const stream = zlib.createDeflate();
  const result: Buffer[] = [];
  for (const update of updates) {
    const chunks: Buffer[] = [];
    const collect = (chunk: Buffer): number => chunks.push(chunk);
    stream.on('data', collect);
    stream.write(Buffer.from(update));
    await new Promise<void>((resolve) => stream.flush(zlib.constants.Z_SYNC_FLUSH, () => resolve()));
    await new Promise((resolve) => setImmediate(resolve));
    stream.off('data', collect);
    result.push(Buffer.concat(chunks));
  }
  return result;
}

describe('FastZrleDecoder', () => {
  it('draws exactly what the noVNC decoder draws, for every tile type and odd sizes', async () => {
    const types = [0, 1, 2, 3, 4, 5, 9, 16, 128, 130, 131, 144, 200, 255];
    const rects = [
      [0, 0, 300, 300],
      [13, 7, 200, 130],
      [5, 9, 1, 1],
      [100, 50, 65, 63],
      [0, 0, 300, 300]
    ];
    let next = 0;
    const updates = rects.map(([, , width, height]) => {
      const bytes: number[] = [];
      for (let top = 0; top < height; top += 64) {
        for (let left = 0; left < width; left += 64) {
          for (const value of tile(types[next++ % types.length], Math.min(64, width - left), Math.min(64, height - top))) bytes.push(value);
        }
      }
      return bytes;
    });
    const payloads = await compress(updates);

    const expected = new Screen();
    const actual = new Screen();
    const reference = new NoVncDecoder();
    const fast = new FastZrleDecoder(new Inflate());
    rects.forEach(([x, y, width, height], index) => {
      reference.decodeRect(x, y, width, height, socket(payloads[index]), expected, 24);
      expect(fast.decodeRect(x, y, width, height, socket(payloads[index]), actual)).toBe(true);
      expect(Buffer.compare(actual.pixels, expected.pixels)).toBe(0);
    });
    expect(next).toBeGreaterThan(types.length);
  });

  it('draws 16-bit updates like the same picture in 24-bit', async () => {
    const types = [0, 1, 2, 4, 9, 16, 128, 131, 200, 255];
    const build = (mode: 'wire' | 'expanded'): number[] => {
      sixteenBit = mode;
      seed = 99;
      const bytes: number[] = [];
      for (let i = 0; i < 25; i += 1) {
        for (const value of tile(types[i % types.length], i % 5 === 4 ? 44 : 64, i >= 20 ? 44 : 64)) bytes.push(value);
      }
      sixteenBit = 'off';
      return bytes;
    };
    const [wire] = await compress([build('wire')]);
    const [expanded] = await compress([build('expanded')]);
    const expected = new Screen();
    const actual = new Screen();
    new NoVncDecoder().decodeRect(0, 0, SIZE, SIZE, socket(expanded), expected, 24);
    new FastZrleDecoder(new Inflate(), RGB565_TO_RGBA).decodeRect(0, 0, SIZE, SIZE, socket(wire), actual);
    expect(Buffer.compare(actual.pixels, expected.pixels)).toBe(0);
  });

  it('unpacks updates larger than one chunk', async () => {
    const bytes: number[] = [];
    for (let i = 0; i < 25; i += 1) for (const value of tile(0, i % 5 === 4 ? 44 : 64, i >= 20 ? 44 : 64)) bytes.push(value);
    expect(bytes.length).toBeGreaterThan(256 * 1024);
    const [payload] = await compress([bytes]);
    const expected = new Screen();
    const actual = new Screen();
    new NoVncDecoder().decodeRect(0, 0, SIZE, SIZE, socket(payload), expected, 24);
    new FastZrleDecoder(new Inflate()).decodeRect(0, 0, SIZE, SIZE, socket(payload), actual);
    expect(Buffer.compare(actual.pixels, expected.pixels)).toBe(0);
  });

  it('waits for the whole update, and rejects corrupt or short data', async () => {
    const waiting = { ...socket(Buffer.alloc(0)), rQwait: () => true };
    expect(new FastZrleDecoder(new Inflate()).decodeRect(0, 0, 64, 64, waiting, new Screen())).toBe(false);
    expect(() =>
      new FastZrleDecoder(new Inflate()).decodeRect(0, 0, 64, 64, socket(Buffer.from([1, 2, 3, 4])), new Screen())
    ).toThrow();
    const [short] = await compress([[0, 1, 2, 3]]);
    expect(() => new FastZrleDecoder(new Inflate()).decodeRect(0, 0, 64, 64, socket(short), new Screen())).toThrow('Incomplete');
  });
});