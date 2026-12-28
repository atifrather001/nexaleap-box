import { describe, expect, it } from 'vitest';
import { ReducedResolution, resolutionScale, setServerScaling } from '../src/renderer/src/lib/reducedResolution';
import { defaultVncOptions } from '../src/shared/profiles';

function makeRfb(): { rfb: any; sent: number[]; incremental: boolean[]; requestUpdate: () => void } {
  const sent: number[] = [];
  const incremental: boolean[] = [];
  class Rfb {
    static messages = {
      fbUpdateRequest: (_sock: object, changesOnly: boolean): void => void incremental.push(changesOnly)
    };
    _sock = { sQpushBytes: (bytes: Uint8Array) => void sent.push(...bytes), flush: () => undefined };
    _display = { absX: (x: number) => x, absY: (y: number) => y };
    size = [0, 0];
    _resize(width: number, height: number): void {
      this.size = [width, height];
    }
  }
  const rfb = new Rfb();
  return { rfb, sent, incremental, requestUpdate: () => (Rfb.messages.fbUpdateRequest as any)(rfb._sock, true, 0, 0, 1, 1) };
}

describe('reduced resolution', () => {
  it('applies only to Macs', () => {
    const vnc = { ...defaultVncOptions(), resolution: 'medium' as const };
    expect(resolutionScale({ os: 'macos', vnc })).toBe(0.5);
    expect(resolutionScale({ os: 'linux', vnc })).toBe(1);
    expect(resolutionScale({ os: 'macos', vnc: defaultVncOptions() })).toBe(1);
  });

  it('encodes the request as a big-endian 64-bit float', () => {
    expect([...setServerScaling(0.5)]).toEqual([8, 0, 0x3f, 0xe0, 0, 0, 0, 0, 0, 0]);
  });

  it('maps the pointer and asks for one whole picture once the Mac shrinks it', () => {
    const { rfb, sent, incremental, requestUpdate } = makeRfb();
    const reduced = ReducedResolution.install(rfb, 0.5)!;
    rfb._resize(3584, 2240);
    expect(sent).toEqual([]);
    reduced.request();
    expect(sent).toHaveLength(10);
    requestUpdate();
    expect(reduced.applied).toBe(false);
    expect(rfb._display.absX(100)).toBe(100);

    rfb._resize(1792, 1120);
    requestUpdate();
    requestUpdate();
    expect(rfb.size).toEqual([1792, 1120]);
    expect(reduced.applied).toBe(true);
    expect([rfb._display.absX(100), rfb._display.absY(50)]).toEqual([200, 100]);
    expect(incremental).toEqual([true, false, true]);
  });

  it('leaves the pointer alone when the Mac changes its own resolution instead', () => {
    const { rfb } = makeRfb();
    const reduced = ReducedResolution.install(rfb, 0.5)!;
    rfb._resize(3584, 2240);
    reduced.request();
    rfb._resize(2560, 1600);
    expect(reduced.applied).toBe(false);
    expect(rfb._display.absX(100)).toBe(100);
    rfb._resize(1280, 800);
    expect(reduced.applied).toBe(true);
    rfb._resize(2560, 1600);
    expect(reduced.applied).toBe(false);
  });

  it('declines when noVNC has changed', () => {
    expect(ReducedResolution.install({}, 0.5)).toBeNull();
  });
});
