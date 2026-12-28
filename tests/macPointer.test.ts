import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ApplePointerDecoder, MacPointer, shapeToRgba } from '../src/renderer/src/lib/macPointer';

const core = new URL('../node_modules/@novnc/novnc/core/', import.meta.url).href;
const { default: Inflate } = await import(/* @vite-ignore */ `${core}inflator.js`);

function u32(...values: number[]): number[] {
  return values.flatMap((value) => [value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255]);
}

function socket(): { queue: number[]; sock: any } {
  const queue: number[] = [];
  return {
    queue,
    sock: {
      rQwait: (_: string, bytes: number) => queue.length < bytes,
      rQshift32: () => queue.splice(0, 4).reduce((value, byte) => value * 256 + byte, 0),
      rQshiftBytes: (bytes: number) => Uint8Array.from(queue.splice(0, bytes))
    }
  };
}

const packed = (bytes: number[]): number[] => [...zlib.deflateSync(Uint8Array.from(bytes))];

describe('Mac pointer shapes', () => {
  it('reads a shape that arrives in pieces, and reuses it by id', () => {
    const shown: any[] = [];
    const decoder = new ApplePointerDecoder(new Inflate(), (shape) => shown.push(shape));
    const { queue, sock } = socket();
    const body = packed([10, 20, 30, 0, 1, 2, 3, 0, 255, 0]);
    queue.push(...u32(7, body.length), ...body.slice(0, 4));
    expect(decoder.decodeRect(1, 0, 2, 1, sock)).toBe(false);
    queue.push(...body.slice(4));
    expect(decoder.decodeRect(1, 0, 2, 1, sock)).toBe(true);
    queue.push(...u32(7, 0));
    expect(decoder.decodeRect(0, 0, 0, 0, sock)).toBe(true);
    expect(queue).toEqual([]);
    expect(shown).toHaveLength(2);
    expect([...shown[1].rgba]).toEqual([30, 20, 10, 255, 3, 2, 1, 0]);
    expect(shown[1]).toMatchObject({ hotX: 1, hotY: 0, width: 2, height: 1 });
  });

  it('reads 16-bit colour, and survives a shape it cannot read', () => {
    const shown: any[] = [];
    const decoder = new ApplePointerDecoder(new Inflate(), (shape) => shown.push(shape));
    const { queue, sock } = socket();
    queue.push(...u32(1, 3), 9, 9, 9);
    expect(decoder.decodeRect(0, 0, 1, 1, sock)).toBe(true);
    expect(shown).toEqual([]);
    const body = packed([0x00, 0xf8, 255]);
    queue.push(...u32(2, body.length), ...body);
    expect(decoder.decodeRect(0, 0, 1, 1, sock)).toBe(true);
    expect([...shown[0].rgba]).toEqual([255, 0, 0, 255]);
  });

  it('keeps soft white edges white whether or not they were darkened first', () => {
    expect([...shapeToRgba(Uint8Array.from([128, 128, 128, 0, 128]), 1)]).toEqual([255, 255, 255, 128]);
    expect([...shapeToRgba(Uint8Array.from([255, 255, 255, 0, 128]), 1)]).toEqual([255, 255, 255, 128]);
  });

  it('asks only Macs for their shapes, and counts what arrives', () => {
    const sent: number[][] = [];
    class Rfb {
      static messages = { clientEncodings: (_sock: object, encodings: number[]): void => void sent.push(encodings) };
      _sock = {};
      _decoders: Record<number, any> = { 16: { _inflator: new Inflate() } };
      _FBU = { encoding: -239 };
      _updateCursor(): void {}
    }
    const rfb = new Rfb();
    const other = new Rfb();
    const pointer = MacPointer.install(rfb, { os: 'macos' })!;
    expect(MacPointer.install(other, { os: 'linux' })).toBeNull();
    Rfb.messages.clientEncodings(rfb._sock, [16]);
    Rfb.messages.clientEncodings(other._sock, [16]);
    expect(sent).toEqual([[16, 1100, 1104], [16]]);
    expect(rfb._decoders[1100].decodeRect()).toBe(true);

    expect(pointer.summary).toBe('None from the Mac');
    (rfb as any)._updateCursor(Uint8Array.from([0, 0, 0, 255]), 0, 0, 1, 1);
    expect(pointer.summary).toBe('1 from the Mac (standard)');
    expect(MacPointer.install({}, { os: 'macos' })).toBeNull();
  });
});
