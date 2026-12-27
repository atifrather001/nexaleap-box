import { describe, expect, it } from 'vitest';
import { RGB565_TO_RGBA, Raw565Decoder, requestFewerColours, setPixelFormat565, usesFewerColours } from '../src/renderer/src/lib/fewerColours';
import { defaultVncOptions } from '../src/shared/profiles';

const RED = [0x00, 0xf8];
const GREEN = [0xe0, 0x07];
const BLUE = [0x1f, 0x00];

function makeRfb(): { rfb: any; sent: number[]; encodings: number[][]; formats: number[]; queue: number[] } {
  const sent: number[] = [];
  const encodings: number[][] = [];
  const formats: number[] = [];
  const queue: number[] = [];
  class Rfb {
    static messages = {
      pixelFormat: (_sock: object, depth: number): void => void formats.push(depth),
      clientEncodings: (_sock: object, list: number[]): void => void encodings.push(list)
    };
    _sock = {
      rQwait: (_message: string, bytes: number) => queue.length < bytes,
      rQshift32: () => 0,
      rQshiftBytes: (bytes: number) => Uint8Array.from(queue.splice(0, bytes)),
      sQpushBytes: (bytes: Uint8Array) => void sent.push(...bytes),
      flush: () => undefined
    };
    _FBU = { x: 1, y: 0, width: 2, height: 1 };
    _decoders: Record<number, unknown> = { 0: {}, 16: { _inflator: { strm: {}, inflate: () => undefined } } };
    cursor: unknown[] = [];
    _handleCursor(): boolean {
      return false;
    }
    _updateCursor(...args: unknown[]): void {
      this.cursor = args;
    }
  }
  return { rfb: new Rfb(), sent, encodings, formats, queue };
}

describe('fewer colours', () => {
  it('is used only for Macs set to Fastest', () => {
    const fast = defaultVncOptions('fast');
    expect(usesFewerColours({ os: 'macos', vnc: fast })).toBe(true);
    expect(usesFewerColours({ os: 'linux', vnc: fast })).toBe(false);
    expect(usesFewerColours({ os: 'macos', vnc: defaultVncOptions('auto') })).toBe(false);
  });

  it('maps 16-bit colours to the full range', () => {
    const rgba = (value: number): number[] => [...new Uint8Array(Uint32Array.of(RGB565_TO_RGBA[value]).buffer)];
    expect(rgba(0xffff)).toEqual([255, 255, 255, 255]);
    expect(rgba(0)).toEqual([0, 0, 0, 255]);
    expect(rgba(0xf800)).toEqual([255, 0, 0, 255]);
    expect(rgba(0x07e0)).toEqual([0, 255, 0, 255]);
    expect(rgba(0x001f)).toEqual([0, 0, 255, 255]);
  });

  it('asks for 16-bit colour and only formats it can read, for that connection alone', () => {
    const { rfb, sent, encodings, formats } = makeRfb();
    const other = new rfb.constructor();
    expect(requestFewerColours(rfb)).toBe(true);
    const list = [1, 50, 7, -260, 16, 21, 5, 2, 6, 0, -30, -223, 0x574d5664, -239, -1063131698];
    rfb.constructor.messages.pixelFormat(rfb._sock, 24, true);
    rfb.constructor.messages.clientEncodings(rfb._sock, list);
    expect(sent).toEqual([...setPixelFormat565()]);
    expect(sent).toHaveLength(20);
    expect(encodings[0]).toEqual([1, 16, 0, -30, -223, -239, -1063131698]);

    rfb.constructor.messages.pixelFormat(other._sock, 24, true);
    rfb.constructor.messages.clientEncodings(other._sock, list);
    expect(formats).toEqual([24]);
    expect(encodings[1]).toEqual(list);
  });

  it('reads the pointer and uncompressed pixels in 16-bit colour', () => {
    const { rfb, queue } = makeRfb();
    requestFewerColours(rfb);
    queue.push(...RED, ...GREEN);
    expect(rfb._handleCursor()).toBe(false);
    queue.push(0b10000000);
    expect(rfb._handleCursor()).toBe(true);
    expect(rfb.cursor).toEqual([Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 0]), 1, 0, 2, 1]);

    const rows: number[][] = [];
    const display = { blitImage: (_x: number, y: number, _w: number, _h: number, data: Uint8Array) => void rows.push([y, ...data]) };
    const decoder = new Raw565Decoder();
    queue.push(...BLUE);
    expect(decoder.decodeRect(0, 5, 1, 2, rfb._sock, display)).toBe(false);
    queue.push(...RED);
    expect(decoder.decodeRect(0, 5, 1, 2, rfb._sock, display)).toBe(true);
    expect(rows).toEqual([[5, 0, 0, 255, 255], [6, 255, 0, 0, 255]]);
  });

  it('changes nothing when noVNC internals differ', () => {
    expect(requestFewerColours({})).toBe(false);
  });
});