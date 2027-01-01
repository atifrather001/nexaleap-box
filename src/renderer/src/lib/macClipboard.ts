/**
 * Apple's own clipboard message. macOS Screen Sharing ignores the standard VNC
 * clipboard message, so text has to be sent in the form its own viewer uses.
 */
const APPLE_PASTEBOARD = 0x1f;
const UTF8_TEXT = 'public.utf8-plain-text';

const XK_SUPER_L = 0xffeb;
const XK_V = 0x76;
const CONTROL_KEYS = { ControlLeft: 0xffe3, ControlRight: 0xffe4 } as const;

/** The Mac stores the text and handles the key press separately, so give it a moment in between. */
const STORE_MS = 150;

interface Socket {
  rQwait(message: string, bytes: number): boolean;
  rQpeekBytes(bytes: number): Uint8Array;
  sQpushBytes(bytes: Uint8Array): void;
  flush(): void;
}

interface RfbInternals {
  viewOnly: boolean;
  _sock?: Socket;
  _keyboard?: { _keyDownList?: Record<string, number> };
  _rfbConnectionState?: string;
  _negotiateProtocolVersion?: () => unknown;
  sendKey(keysym: number, code: string, down?: boolean): void;
}

function join(parts: Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

function u32(...values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, i) => view.setUint32(i * 4, value));
  return bytes;
}

/**
 * A zlib stream of uncompressed blocks that is flushed but never finished: the
 * Mac silently ignores a stream that has a final block.
 */
function openZlibStream(data: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  for (let at = 0; at < data.length; at += 0xffff) {
    const block = data.subarray(at, at + 0xffff);
    const { length } = block;
    parts.push(Uint8Array.of(0, length & 255, length >> 8, ~length & 255, (~length >> 8) & 255), block);
  }
  parts.push(Uint8Array.of(0, 0, 0, 0xff, 0xff));
  return join(parts);
}

/** One clipboard item holding plain text. All numbers are big-endian. */
export function pasteboardMessage(text: string): Uint8Array {
  const encoder = new TextEncoder();
  const type = encoder.encode(UTF8_TEXT);
  const data = encoder.encode(text.replace(/\r\n/g, '\n'));
  // formats in this item, then: name, reserved, number of tags, data
  const item = join([u32(1, type.length), type, u32(0, 0, data.length), data]);
  const packed = openZlibStream(item);
  return join([Uint8Array.of(APPLE_PASTEBOARD, 0, 0, 0), u32(0, item.length, packed.length), packed]);
}

/** Keeps the Mac's clipboard up to date with the Windows one, and makes Ctrl+V paste on the Mac. */
export class MacClipboard {
  private apple = false;
  private last: string | null = null;
  private sentAt = -Infinity;
  private syncing: Promise<void> | null = null;

  private constructor(
    private readonly rfb: RfbInternals,
    private readonly sock: Socket,
    private readonly readWindows: () => Promise<string>,
    private readonly enabled: () => boolean
  ) {}

  /** Must run before the connection opens. Returns null if noVNC's internals are not the expected ones. */
  static install(rfb: object, readWindows: () => Promise<string>, enabled: () => boolean): MacClipboard | null {
    const internals = rfb as RfbInternals;
    const { _sock: sock, _negotiateProtocolVersion: negotiate } = internals;
    if (!sock?.rQpeekBytes || !negotiate) return null;
    const clipboard = new MacClipboard(internals, sock, readWindows, enabled);
    internals._negotiateProtocolVersion = () => {
      // Only Apple's server uses this version. Others may close the connection on an unknown message.
      if (!sock.rQwait('version', 12)) {
        clipboard.apple = new TextDecoder().decode(sock.rQpeekBytes(12)).startsWith('RFB 003.889');
      }
      return negotiate.call(rfb);
    };
    return clipboard;
  }

  /** True when connected to macOS Screen Sharing and allowed to control it. */
  get available(): boolean {
    return this.apple && this.rfb._rfbConnectionState === 'connected' && !this.rfb.viewOnly;
  }

  send(text: string): void {
    this.last = text;
    this.sentAt = performance.now();
    this.sock.sQpushBytes(pasteboardMessage(text));
    this.sock.flush();
  }

  /** Text that came from the Mac must not be sent back to it. */
  received(text: string): void {
    this.last = text;
  }

  /** Sends the Windows clipboard if it changed, so that something copied on the Mac since then is kept. */
  sync(): Promise<void> {
    if (!this.available || !this.enabled()) return Promise.resolve();
    this.syncing ??= this.readWindows()
      .then((text) => {
        if (text && text !== this.last && this.available) this.send(text);
      })
      .catch(() => undefined)
      .finally(() => {
        this.syncing = null;
      });
    return this.syncing;
  }

  /** Call for each key press, before noVNC sees it. */
  handleKeyDown(event: KeyboardEvent): void {
    if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
    if (event.key.toLowerCase() !== 'v' || !this.available || !this.enabled()) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) void this.paste();
  }

  private async paste(): Promise<void> {
    await this.sync();
    const wait = this.sentAt + STORE_MS - performance.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (!this.available) return;

    // The Mac pastes with Command, and must not see Control held down with it.
    const { rfb } = this;
    const held = Object.entries(CONTROL_KEYS).filter(([code]) => code in (rfb._keyboard?._keyDownList ?? {}));
    for (const [code, keysym] of held) rfb.sendKey(keysym, code, false);
    rfb.sendKey(XK_SUPER_L, 'MetaLeft', true);
    rfb.sendKey(XK_V, 'KeyV');
    rfb.sendKey(XK_SUPER_L, 'MetaLeft', false);
    for (const [code, keysym] of held) rfb.sendKey(keysym, code, true);
  }
}
