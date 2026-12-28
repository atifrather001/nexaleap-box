import type { ComputerProfile } from '@shared/types';
import { zrleInflator } from './fastZrle';

/** Apple's own pointer encodings. macOS Screen Sharing sends them only to viewers that list them. */
const APPLE_POINTER_POSITION = 1100;
const APPLE_POINTER_SHAPE = 1104;
const STANDARD_POINTER_SHAPE = -239;

const MAX_SIDE = 512;
const MAX_REMEMBERED = 256;

interface Socket {
  rQwait(message: string, bytes: number, goback?: number): boolean;
  rQshift32(): number;
  rQshiftBytes(bytes: number, copy?: boolean): Uint8Array;
}

interface Inflator {
  setInput(data: Uint8Array | null): void;
  inflate(expected: number): Uint8Array;
  reset(): void;
}

type UpdateCursor = (rgba: Uint8Array, hotX: number, hotY: number, width: number, height: number) => void;
type ClientEncodings = (sock: object, encodings: number[]) => void;

interface RfbInternals {
  _sock?: object;
  _decoders?: Record<number, unknown>;
  _FBU?: { encoding: number | null };
  _updateCursor?: UpdateCursor;
}

interface Shape {
  rgba: Uint8Array;
  hotX: number;
  hotY: number;
  width: number;
  height: number;
}

/** Pixels (blue, green, red, unused, or 16-bit colour) followed by one byte of opacity per pixel. */
export function shapeToRgba(data: Uint8Array, pixels: number): Uint8Array {
  const rgba = new Uint8Array(pixels * 4);
  const bytesPerPixel = data.length / pixels - 1;
  const opacity = data.subarray(pixels * bytesPerPixel);
  let premultiplied = true;
  for (let i = 0; i < pixels; i += 1) {
    const at = i * bytesPerPixel;
    const out = i * 4;
    if (bytesPerPixel === 4) {
      rgba[out] = data[at + 2];
      rgba[out + 1] = data[at + 1];
      rgba[out + 2] = data[at];
    } else {
      const value = data[at] | (data[at + 1] << 8);
      rgba[out] = Math.round(((value >> 11) * 255) / 31);
      rgba[out + 1] = Math.round((((value >> 5) & 63) * 255) / 63);
      rgba[out + 2] = Math.round(((value & 31) * 255) / 31);
    }
    rgba[out + 3] = opacity[i];
    // 16-bit colour rounds, so allow a small excess.
    if (Math.max(rgba[out], rgba[out + 1], rgba[out + 2]) > opacity[i] + (bytesPerPixel === 4 ? 0 : 8)) premultiplied = false;
  }
  // Colours already darkened by their opacity would give soft edges a dark fringe.
  if (premultiplied) {
    for (let out = 0; out < rgba.length; out += 4) {
      const alpha = rgba[out + 3];
      if (alpha === 0 || alpha === 255) continue;
      for (let c = 0; c < 3; c += 1) rgba[out + c] = Math.min(255, Math.round((rgba[out + c] * 255) / alpha));
    }
  }
  return rgba;
}

/** Reads one Apple pointer shape: an id, a length, then the compressed shape, or nothing to reuse that id. */
export class ApplePointerDecoder {
  private readonly shapes = new Map<number, Shape>();
  private header: { id: number; length: number } | null = null;

  constructor(
    private readonly inflator: Inflator,
    private readonly show: (shape: Shape) => void
  ) {}

  decodeRect(hotX: number, hotY: number, width: number, height: number, sock: Socket): boolean {
    if (!this.header) {
      if (sock.rQwait('Apple pointer header', 8)) return false;
      this.header = { id: sock.rQshift32(), length: sock.rQshift32() };
    }
    const { id, length } = this.header;
    if (length > 0 && sock.rQwait('Apple pointer shape', length)) return false;
    this.header = null;

    if (length > 0) {
      const pixels = this.unpack(sock.rQshiftBytes(length), width, height);
      // An unreadable shape must not end the session: the previous pointer stays.
      if (!pixels) return true;
      if (this.shapes.size >= MAX_REMEMBERED && !this.shapes.has(id)) this.shapes.clear();
      this.shapes.set(id, { rgba: pixels, hotX, hotY, width, height });
    }
    const shape = this.shapes.get(id);
    if (shape) this.show(shape);
    return true;
  }

  private unpack(data: Uint8Array, width: number, height: number): Uint8Array | null {
    const pixels = width * height;
    if (pixels === 0 || width > MAX_SIDE || height > MAX_SIDE) return null;
    for (const bytesPerPixel of [4, 2]) {
      try {
        this.inflator.reset();
        this.inflator.setInput(data);
        return shapeToRgba(this.inflator.inflate(pixels * (bytesPerPixel + 1)), pixels);
      } catch {
        // Not this colour format.
      } finally {
        this.inflator.setInput(null);
      }
    }
    return null;
  }
}

const listening = new WeakSet<object>();
const patched = new WeakSet<object>();

/**
 * Shows the Mac's own pointer shapes, such as the resize arrows at a window's
 * edge. Must run before the connection opens and before requestFewerColours.
 */
export class MacPointer {
  private readonly seen = new Set<string>();
  private format = '';

  /** Returns null, and changes nothing, for other computers or if noVNC's internals are not the expected ones. */
  static install(rfb: object, profile: Pick<ComputerProfile, 'os'>): MacPointer | null {
    if (profile.os !== 'macos') return null;
    const internals = rfb as RfbInternals;
    const { messages } = rfb.constructor as unknown as { messages?: { clientEncodings?: ClientEncodings } };
    const { _sock: sock, _decoders: decoders, _FBU: rect, _updateCursor: updateCursor } = internals;
    const zrle = zrleInflator(rfb);
    if (!messages?.clientEncodings || !sock || !decoders || !rect || !updateCursor || !zrle) return null;

    if (!patched.has(messages)) {
      patched.add(messages);
      const { clientEncodings } = messages;
      messages.clientEncodings = (target, encodings) =>
        clientEncodings(target, listening.has(target) ? [...encodings, APPLE_POINTER_POSITION, APPLE_POINTER_SHAPE] : encodings);
    }
    listening.add(sock);

    const pointer = new MacPointer();
    internals._updateCursor = (rgba, hotX, hotY, width, height) => {
      pointer.record(rect.encoding, rgba, width, height);
      updateCursor.call(rfb, rgba, hotX, hotY, width, height);
    };
    // The picture's inflator carries state from one update to the next, so shapes need their own.
    const inflator = new (zrle.constructor as unknown as new () => Inflator)();
    decoders[APPLE_POINTER_SHAPE] = new ApplePointerDecoder(inflator, ({ rgba, hotX, hotY, width, height }) =>
      internals._updateCursor!(rgba, hotX, hotY, width, height)
    );
    // The position has no body, and this app follows the Windows mouse instead.
    decoders[APPLE_POINTER_POSITION] = { decodeRect: () => true };
    return pointer;
  }

  /** What the Mac has sent so far, for the stats box. */
  get summary(): string {
    if (this.seen.size === 0) return 'None from the Mac';
    return `${this.seen.size} from the Mac (${this.format})`;
  }

  private record(encoding: number | null, rgba: Uint8Array, width: number, height: number): void {
    this.format = encoding === APPLE_POINTER_SHAPE ? 'Apple' : encoding === STANDARD_POINTER_SHAPE ? 'standard' : 'other';
    if (this.seen.size >= MAX_REMEMBERED) return;
    let hash = 0;
    let visible = false;
    for (let i = 0; i < rgba.length; i += 1) {
      hash = (Math.imul(hash, 31) + rgba[i]) | 0;
      if (i % 4 === 3 && rgba[i]) visible = true;
    }
    if (visible) this.seen.add(`${width}x${height}:${hash}`);
  }
}
