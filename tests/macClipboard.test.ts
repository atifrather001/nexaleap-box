import { constants, inflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { MacClipboard, pasteboardMessage } from '../src/renderer/src/lib/macClipboard';

function readText(message: Uint8Array): string {
  const buffer = Buffer.from(message);
  expect([...buffer.subarray(0, 8)]).toEqual([0x1f, 0, 0, 0, 0, 0, 0, 0]);
  expect(buffer.readUInt32BE(12)).toBe(buffer.length - 16);
  // A finished stream would be ignored by the Mac.
  expect(() => inflateSync(buffer.subarray(16))).toThrow();
  const item = inflateSync(buffer.subarray(16), { finishFlush: constants.Z_SYNC_FLUSH });
  expect(buffer.readUInt32BE(8)).toBe(item.length);
  expect(item.readUInt32BE(0)).toBe(1);
  const nameEnd = 8 + item.readUInt32BE(4);
  expect(item.subarray(8, nameEnd).toString()).toBe('public.utf8-plain-text');
  expect(item.readUInt32BE(nameEnd + 8)).toBe(item.length - nameEnd - 12);
  return item.subarray(nameEnd + 12).toString('utf8');
}

function connect(version: string, windows: { text: string }, enabled = true) {
  const sent: Uint8Array[] = [];
  const keys: string[] = [];
  const rfb = {
    viewOnly: false,
    _rfbConnectionState: 'connected',
    _keyboard: { _keyDownList: { ControlLeft: 0xffe3 } as Record<string, number> },
    _sock: {
      rQwait: () => false,
      rQpeekBytes: () => new TextEncoder().encode(version),
      sQpushBytes: (bytes: Uint8Array) => sent.push(bytes),
      flush: () => undefined
    },
    _negotiateProtocolVersion: vi.fn(),
    sendKey: (keysym: number, _code: string, down?: boolean) =>
      keys.push((down === undefined ? '' : down ? '+' : '-') + keysym.toString(16))
  };
  const negotiate = rfb._negotiateProtocolVersion;
  const clipboard = MacClipboard.install(rfb, async () => windows.text, () => enabled)!;
  rfb._negotiateProtocolVersion();
  expect(negotiate).toHaveBeenCalledOnce();
  return { clipboard, rfb, sent, keys };
}

function ctrlV(extra = {}) {
  const event = { key: 'v', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, repeat: false, ...extra };
  return { ...event, preventDefault: vi.fn(), stopPropagation: vi.fn() };
}

const MAC = 'RFB 003.889\n';

describe('Mac clipboard', () => {
  it('packs text of any language and size, with Mac line endings', () => {
    expect(readText(pasteboardMessage('Grüße, سلام 👋\r\nline 2'))).toBe('Grüße, سلام 👋\nline 2');
    const long = 'abcdefg'.repeat(30_000);
    expect(readText(pasteboardMessage(long))).toBe(long);
  });

  it('sends the Windows clipboard only when it changed', async () => {
    const windows = { text: 'one' };
    const { clipboard, sent } = connect(MAC, windows);
    await clipboard.sync();
    await clipboard.sync();
    expect(sent.map(readText)).toEqual(['one']);
    windows.text = 'from the Mac';
    clipboard.received('from the Mac');
    await clipboard.sync();
    expect(sent).toHaveLength(1);
    windows.text = 'two';
    await clipboard.sync();
    expect(sent.map(readText)).toEqual(['one', 'two']);
  });

  it('turns Ctrl+V into Command+V after sending the text', async () => {
    const { clipboard, sent, keys } = connect(MAC, { text: 'hello' });
    const event = ctrlV();
    clipboard.handleKeyDown(event as unknown as KeyboardEvent);
    expect(event.stopPropagation).toHaveBeenCalled();
    await vi.waitFor(() => expect(keys).toEqual(['-ffe3', '+ffeb', '76', '-ffeb', '+ffe3']));
    expect(sent.map(readText)).toEqual(['hello']);
  });

  it('leaves other servers, other keys, view-only sessions and a switched-off setting alone', async () => {
    const other = connect('RFB 003.008\n', { text: 'x' });
    const off = connect(MAC, { text: 'x' }, false);
    const viewOnly = connect(MAC, { text: 'x' });
    viewOnly.rfb.viewOnly = true;
    for (const { clipboard, sent } of [other, off, viewOnly]) {
      const event = ctrlV();
      clipboard.handleKeyDown(event as unknown as KeyboardEvent);
      await clipboard.sync();
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(sent).toHaveLength(0);
    }
    const event = ctrlV({ altKey: true });
    connect(MAC, { text: 'x' }).clipboard.handleKeyDown(event as unknown as KeyboardEvent);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
