import { beforeEach, describe, expect, it } from 'vitest';
import { requestFramesEarly } from '../src/renderer/src/lib/frameRequests';

/** Mirrors the parts of noVNC 1.7 that decide when a frame is requested. */
class FakeRfb {
  static sent: string[] = [];
  static messages = {
    fbUpdateRequest: (_sock: unknown, _incremental: boolean, _x: number, _y: number, width: number, height: number): void => {
      FakeRfb.sent.push(`${width}x${height}`);
    }
  };
  _sock = {};
  _fbWidth = 100;
  _fbHeight = 50;
  _enabledContinuousUpdates = false;
  _FBU = { rects: 0 };
  next: 'partial' | 'done' = 'done';

  _framebufferUpdate(): boolean {
    this._FBU.rects = this.next === 'partial' ? 1 : 0;
    return this.next === 'done';
  }

  receive(next: 'partial' | 'done'): void {
    this.next = next;
    if (this._framebufferUpdate() && !this._enabledContinuousUpdates) {
      FakeRfb.messages.fbUpdateRequest(this._sock, true, 0, 0, this._fbWidth, this._fbHeight);
    }
  }
}

describe('requestFramesEarly', () => {
  let rfb: FakeRfb;
  beforeEach(() => {
    rfb = new FakeRfb();
    expect(requestFramesEarly(rfb)).toBe(true);
    rfb.receive('done');
    FakeRfb.sent = [];
  });

  it('adds one extra request after the first frame only', () => {
    const fresh = new FakeRfb();
    requestFramesEarly(fresh);
    fresh.receive('done');
    expect(FakeRfb.sent).toHaveLength(2);
    fresh.receive('done');
    expect(FakeRfb.sent).toHaveLength(3);
  });

  it('requests when a frame starts and does not repeat it when the frame ends', () => {
    rfb.receive('partial');
    expect(FakeRfb.sent).toHaveLength(1);
    rfb.receive('partial');
    rfb.receive('done');
    expect(FakeRfb.sent).toHaveLength(1);
    rfb.receive('done');
    expect(FakeRfb.sent).toHaveLength(2);
  });

  it('requests the new area when the remote screen is resized mid-frame', () => {
    rfb.receive('partial');
    rfb._fbWidth = 200;
    rfb.receive('done');
    expect(FakeRfb.sent).toEqual(['100x50', '200x50']);
  });

  it('stays out of the way with continuous updates or unknown internals', () => {
    rfb._enabledContinuousUpdates = true;
    rfb.receive('partial');
    rfb.receive('done');
    expect(FakeRfb.sent).toHaveLength(0);
    expect(requestFramesEarly({})).toBe(false);
  });
});