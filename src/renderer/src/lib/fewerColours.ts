import type { ComputerProfile } from '@shared/types';
import { FastZrleDecoder, zrleInflator } from './fastZrle';

const RAW = 0;
const COPY_RECT = 1;
const ZRLE = 16;

/** RGB565 as sent on the wire (little-endian) to the RGBA value a canvas uses. */
export const RGB565_TO_RGBA: Uint32Array = (() => {
  const table = new Uint32Array(65536);
  for (let value = 0; value < table.length; value += 1) {
    const red = value >> 11;
    const green = (value >> 5) & 63;
    const blue = value & 31;
    table[value] =
      ((red << 3) | (red >> 2)) | (((green << 2) | (green >> 4)) << 8) | (((blue << 3) | (blue >> 2)) << 16) | 0xff000000;
  }
  return table;
})();

interface Socket {
  rQwait(message: string, bytes: number): boolean;
  rQshift32(): number;
  rQshiftBytes(bytes: number, copy?: boolean): Uint8Array;
  sQpushBytes(bytes: Uint8Array): void;
  flush(): void;
}

interface Display {
  blitImage(x: number, y: number, width: number, height: number, data: Uint8Array, offset: number, fromQueue: boolean): void;
}

interface Messages {
  pixelFormat?: (sock: object, depth: number, trueColour: boolean) => void;
  clientEncodings?: (sock: object, encodings: number[]) => void;
}

interface RfbInternals {
  _sock?: Socket;
  _decoders?: Record<number, unknown>;
  _FBU?: { x: number; y: number; width: number; height: number };
  _handleCursor?: () => boolean;
  _updateCursor?: (rgba: Uint8Array, hotX: number, hotY: number, width: number, height: number) => void;
}

/** noVNC ignores the picture quality on Macs, which use neither Tight nor JPEG. */
export function usesFewerColours(profile: Pick<ComputerProfile, 'os' | 'vnc'>): boolean {
  return profile.os === 'macos' && profile.vnc.quality === 'fast';
}

export function setPixelFormat565(): Uint8Array {
  // type, 3 padding, 16 bits per pixel, depth 16, little-endian, true colour,
  // red/green/blue maximum, red/green/blue shift, 3 padding
  return Uint8Array.from([0, 0, 0, 0, 16, 16, 0, 1, 0, 31, 0, 63, 0, 31, 11, 5, 0, 0, 0, 0]);
}

/** Uncompressed pixels, which a server may send even when it was not asked to. */
export class Raw565Decoder {
  private row = 0;

  decodeRect(x: number, y: number, width: number, height: number, sock: Socket, display: Display): boolean {
    if (width === 0 || height === 0) return true;
    while (this.row < height) {
      if (sock.rQwait('RAW', width * 2)) return false;
      const rgba = expand565(sock.rQshiftBytes(width * 2, false), width);
      display.blitImage(x, y + this.row, width, 1, rgba, 0, false);
      this.row += 1;
    }
    this.row = 0;
    return true;
  }
}

function expand565(bytes: Uint8Array, pixels: number): Uint8Array {
  const rgba = new Uint32Array(pixels);
  for (let i = 0; i < pixels; i += 1) rgba[i] = RGB565_TO_RGBA[bytes[i * 2] | (bytes[i * 2 + 1] << 8)];
  return new Uint8Array(rgba.buffer);
}

const reduced = new WeakSet<object>();
const patched = new WeakSet<object>();

function patchMessages(messages: Required<Messages>): void {
  if (patched.has(messages)) return;
  patched.add(messages);
  const { pixelFormat, clientEncodings } = messages;
  messages.pixelFormat = (sock, depth, trueColour) => {
    if (!reduced.has(sock)) return pixelFormat(sock, depth, trueColour);
    (sock as Socket).sQpushBytes(setPixelFormat565());
    (sock as Socket).flush();
  };
  messages.clientEncodings = (sock, encodings) => {
    // Offer only the picture formats that can be read in 16-bit colour here.
    // Everything outside 0-255 is an option, not a picture format, apart from
    // TightPNG (-260) and the VMware pointer, whose pixels would not match.
    const usable = (encoding: number): boolean =>
      encoding === RAW || encoding === COPY_RECT || encoding === ZRLE ||
      ((encoding < 0 || encoding > 255) && encoding !== -260 && encoding !== 0x574d5664);
    clientEncodings(sock, reduced.has(sock) ? encodings.filter(usable) : encodings);
  };
}

/**
 * Ask the server for 16-bit instead of 24-bit colour, which more than halves
 * the data for video. Must run before the connection opens. Returns false, and
 * changes nothing, if noVNC's internals are not the ones this was written for.
 */
export function requestFewerColours(rfb: object): boolean {
  const internals = rfb as RfbInternals;
  const messages = (rfb.constructor as unknown as { messages?: Messages }).messages;
  const { _sock: sock, _decoders: decoders, _FBU: rect, _updateCursor: updateCursor } = internals;
  const inflator = zrleInflator(rfb);
  if (!messages?.pixelFormat || !messages.clientEncodings || !sock || !decoders || !rect || !inflator) return false;
  if (!internals._handleCursor || !updateCursor) return false;

  patchMessages(messages as Required<Messages>);
  reduced.add(sock);
  decoders[ZRLE] = new FastZrleDecoder(inflator, RGB565_TO_RGBA);
  decoders[RAW] = new Raw565Decoder();

  // The pointer's pixels use the same colour format as the screen.
  internals._handleCursor = () => {
    const { x: hotX, y: hotY, width, height } = rect;
    const rowBytes = Math.ceil(width / 8);
    const pixelBytes = width * height * 2;
    if (sock.rQwait('cursor encoding', pixelBytes + rowBytes * height)) return false;
    const rgba = expand565(sock.rQshiftBytes(pixelBytes), width * height);
    const mask = sock.rQshiftBytes(rowBytes * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!((mask[y * rowBytes + (x >> 3)] << (x & 7)) & 0x80)) rgba[(y * width + x) * 4 + 3] = 0;
      }
    }
    updateCursor.call(rfb, rgba, hotX, hotY, width, height);
    return true;
  };
  return true;
}