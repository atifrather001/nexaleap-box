import { describe, expect, it } from 'vitest';
import { SessionStats } from '../src/renderer/src/lib/sessionStats';

class FakeRfb {
  _fbWidth = 2560;
  _fbHeight = 1600;
  _FBU: { encoding: number | null } = { encoding: null };
  complete = true;
  _framebufferUpdate(): boolean {
    return this._handleRect();
  }
  _handleRect(): boolean {
    return this.complete;
  }
}

describe('SessionStats', () => {
  it('reports rates, screen size and encodings, then starts a new interval', () => {
    let now = 0;
    const rfb = new FakeRfb();
    const channel = new EventTarget();
    const stats = new SessionStats(rfb, channel, () => now);

    rfb._FBU.encoding = 16;
    rfb._framebufferUpdate();
    rfb._framebufferUpdate();
    rfb.complete = false;
    rfb._framebufferUpdate();
    channel.dispatchEvent(new MessageEvent('message', { data: new ArrayBuffer(250_000) }));
    now = 2000;

    expect(stats.sample()).toEqual({
      framesPerSecond: 1,
      drawMilliseconds: 0,
      megabitsPerSecond: 1,
      width: 2560,
      height: 1600,
      encodings: ['ZRLE']
    });
    now = 3000;
    expect(stats.sample()).toMatchObject({ framesPerSecond: 0, drawMilliseconds: null, megabitsPerSecond: 0, encodings: [] });
  });

  it('reports the frame rate as unavailable when noVNC internals change', () => {
    const stats = new SessionStats({}, new EventTarget());
    expect(stats.sample().framesPerSecond).toBeNull();
  });
});