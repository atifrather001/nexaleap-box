import { VNC_RESOLUTION_SCALES } from '@shared/profiles';
import type { ComputerProfile } from '@shared/types';

/** Apple's SetServerScaling message, which macOS Screen Sharing's own viewer sends. */
const SET_SERVER_SCALING = 8;

interface Socket {
  sQpushBytes(bytes: Uint8Array): void;
  flush(): void;
}

interface Display {
  absX(x: number): number;
  absY(y: number): number;
}

type UpdateRequest = (sock: object, incremental: boolean, x: number, y: number, width: number, height: number) => void;

interface RfbInternals {
  _sock?: Socket;
  _display?: Display;
  _resize?: (width: number, height: number) => void;
}

/** The share of the Mac's own resolution to ask for, or 1 to leave the picture alone. */
export function resolutionScale(profile: Pick<ComputerProfile, 'os' | 'vnc'>): number {
  return profile.os === 'macos' ? VNC_RESOLUTION_SCALES[profile.vnc.resolution] : 1;
}

export function setServerScaling(scale: number): Uint8Array {
  // type, 1 padding, scale as a big-endian 64-bit float
  const message = new Uint8Array(10);
  message[0] = SET_SERVER_SCALING;
  new DataView(message.buffer).setFloat64(2, scale);
  return message;
}

const redrawAfterResize = new WeakSet<object>();
const patched = new WeakSet<object>();

function patchMessages(messages: { fbUpdateRequest: UpdateRequest }): void {
  if (patched.has(messages)) return;
  patched.add(messages);
  const { fbUpdateRequest } = messages;
  messages.fbUpdateRequest = (sock, incremental, ...area) => {
    // noVNC would ask only for changes. A new size needs the whole picture once.
    const redraw = redrawAfterResize.delete(sock);
    fbUpdateRequest(sock, incremental && !redraw, ...area);
  };
}

/**
 * Asks the Mac to shrink the picture before sending it. The Mac's own screen
 * keeps its resolution. A Mac that agrees announces the smaller size; one that
 * does not keeps sending the full size, and nothing changes here.
 */
export class ReducedResolution {
  private full: { width: number; height: number } | null = null;
  private requested = false;
  private active = false;

  private constructor(
    private readonly sock: Socket,
    private readonly scale: number
  ) {}

  /** Must run before the connection opens. Returns null if noVNC's internals are not the expected ones. */
  static install(rfb: object, scale: number): ReducedResolution | null {
    const internals = rfb as RfbInternals;
    const messages = (rfb.constructor as unknown as { messages?: { fbUpdateRequest?: UpdateRequest } }).messages;
    const { _sock: sock, _display: display, _resize: resize } = internals;
    if (!sock || !display?.absX || !display.absY || !resize || !messages?.fbUpdateRequest) return null;

    patchMessages(messages as { fbUpdateRequest: UpdateRequest });
    const reduced = new ReducedResolution(sock, scale);
    internals._resize = (width, height) => {
      resize.call(rfb, width, height);
      reduced.resized(width, height);
    };
    // The Mac reads pointer positions in its own, unreduced pixels.
    const { absX, absY } = display;
    display.absX = (x) => reduced.toFull(absX.call(display, x));
    display.absY = (y) => reduced.toFull(absY.call(display, y));
    return reduced;
  }

  /** Call once connected. */
  request(): void {
    this.requested = true;
    this.sock.sQpushBytes(setServerScaling(this.scale));
    this.sock.flush();
  }

  /** True once the Mac has announced the smaller size. */
  get applied(): boolean {
    return this.active;
  }

  private resized(width: number, height: number): void {
    if (!this.requested) {
      this.full = { width, height };
      return;
    }
    redrawAfterResize.add(this.sock);
    const { full } = this;
    if (!full) return;
    if (width === full.width && height === full.height) {
      this.active = false;
    } else if (near(width, full.width * this.scale) && near(height, full.height * this.scale)) {
      this.active = true;
    } else if (!this.active) {
      // The Mac changed its own resolution without reducing the picture.
      this.full = { width, height };
    }
  }

  private toFull(position: number): number {
    return this.active ? Math.round(position / this.scale) : position;
  }
}

/** The Mac may round the smaller size, for example to a multiple of 16. */
function near(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= 16;
}
