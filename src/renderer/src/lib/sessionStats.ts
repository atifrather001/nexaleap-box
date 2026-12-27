const ENCODING_NAMES: Record<number, string> = {
  0: 'Raw',
  1: 'CopyRect',
  2: 'RRE',
  5: 'Hextile',
  6: 'Zlib',
  7: 'Tight',
  16: 'ZRLE',
  21: 'JPEG',
  50: 'H.264',
  [-260]: 'TightPNG'
};

/**
 * noVNC has no public frame statistics, so these internals of the locked 1.7
 * release are observed. If a later release renames them, the stats read as
 * unavailable and the session itself is unaffected.
 */
interface RfbInternals {
  _framebufferUpdate?: () => boolean;
  _handleRect?: () => boolean;
  _FBU?: { encoding: number | null };
  _fbWidth?: number;
  _fbHeight?: number;
}

export interface SessionStatsSample {
  framesPerSecond: number | null;
  /** Average time this app spends unpacking and drawing one update. */
  drawMilliseconds: number | null;
  megabitsPerSecond: number;
  width: number;
  height: number;
  /** Picture encodings used since the previous sample. */
  encodings: string[];
}

export class SessionStats {
  private readonly internals: RfbInternals;
  private readonly framesAvailable: boolean;
  private frames = 0;
  private bytes = 0;
  private drawTime = 0;
  private encodings = new Set<number>();
  private sampledAt: number;

  constructor(
    rfb: object,
    channel: EventTarget,
    private readonly now: () => number = () => performance.now()
  ) {
    const internals = rfb as RfbInternals;
    this.internals = internals;
    this.sampledAt = now();

    channel.addEventListener('message', (event) => {
      const data = (event as MessageEvent).data;
      if (data instanceof ArrayBuffer) this.bytes += data.byteLength;
    });

    const update = internals._framebufferUpdate;
    const handleRect = internals._handleRect;
    this.framesAvailable = typeof update === 'function';
    if (update) {
      internals._framebufferUpdate = () => {
        const started = this.now();
        const finished = update.call(rfb);
        this.drawTime += this.now() - started;
        if (finished) this.frames += 1;
        return finished;
      };
    }
    if (handleRect) {
      internals._handleRect = () => {
        const encoding = internals._FBU?.encoding;
        const finished = handleRect.call(rfb);
        if (finished && typeof encoding === 'number' && encoding in ENCODING_NAMES) this.encodings.add(encoding);
        return finished;
      };
    }
  }

  /** Return the rates since the previous call and start a new interval. */
  sample(): SessionStatsSample {
    const now = this.now();
    const seconds = Math.max((now - this.sampledAt) / 1000, 0.001);
    const result: SessionStatsSample = {
      framesPerSecond: this.framesAvailable ? this.frames / seconds : null,
      drawMilliseconds: this.frames > 0 ? this.drawTime / this.frames : null,
      megabitsPerSecond: (this.bytes * 8) / 1_000_000 / seconds,
      width: this.internals._fbWidth ?? 0,
      height: this.internals._fbHeight ?? 0,
      encodings: [...this.encodings].map((encoding) => ENCODING_NAMES[encoding])
    };
    this.frames = 0;
    this.bytes = 0;
    this.drawTime = 0;
    this.encodings.clear();
    this.sampledAt = now;
    return result;
  }
}