/**
 * A faster ZRLE decoder for noVNC 1.7. noVNC's own one calls zlib for almost
 * every byte and draws each 64 x 64 tile separately, which is slow on large
 * screens. This one unpacks an update in bulk and draws it in full-width strips.
 */
const ZRLE_ENCODING = 16;
const TILE = 64;
const INFLATE_CHUNK = 256 * 1024;
const OPAQUE = 0xff000000;

export interface NoVncInflator {
  strm: { next_out: number; output: Uint8Array; msg: string };
  setInput(data: Uint8Array): void;
  inflate(expected: number): Uint8Array;
}

interface ReceiveQueue {
  rQwait(message: string, bytes: number): boolean;
  rQshift32(): number;
  rQshiftBytes(bytes: number, copy: boolean): Uint8Array;
}

interface BlitTarget {
  blitImage(x: number, y: number, width: number, height: number, data: Uint8Array, offset: number, fromQueue: boolean): void;
}

export class FastZrleDecoder {
  private length = 0;
  private data = new Uint8Array(INFLATE_CHUNK);
  private end = 0;
  private pos = 0;
  private strip = new Uint32Array(0);
  private readonly palette = new Uint32Array(128);

  /** `colours` maps 16-bit pixels to RGBA; without it, pixels are 24-bit. */
  constructor(
    private readonly inflator: NoVncInflator,
    private readonly colours: Uint32Array | null = null
  ) {}

  decodeRect(x: number, y: number, width: number, height: number, sock: ReceiveQueue, display: BlitTarget): boolean {
    if (this.length === 0) {
      if (sock.rQwait('ZLib data length', 4)) return false;
      this.length = sock.rQshift32();
    }
    if (sock.rQwait('Zlib data', this.length)) return false;
    this.inflateAll(sock.rQshiftBytes(this.length, false));
    this.length = 0;

    if (this.strip.length < width * TILE) this.strip = new Uint32Array(width * TILE);
    for (let top = 0; top < height; top += TILE) {
      const tileHeight = Math.min(TILE, height - top);
      for (let left = 0; left < width; left += TILE) {
        this.decodeTile(left, Math.min(TILE, width - left), tileHeight, width);
      }
      display.blitImage(x, y + top, width, tileHeight, new Uint8Array(this.strip.buffer, 0, width * tileHeight * 4), 0, false);
    }
    return true;
  }

  private inflateAll(input: Uint8Array): void {
    const { inflator } = this;
    inflator.setInput(input);
    this.pos = 0;
    this.end = 0;
    for (;;) {
      try {
        inflator.inflate(INFLATE_CHUNK);
      } catch (error) {
        // noVNC also throws when the output ends early, which is normal for the
        // last chunk. zlib sets a message only when the data is really corrupt.
        if (inflator.strm.msg) throw error;
      }
      const produced = inflator.strm.next_out;
      if (this.end + produced > this.data.length) {
        const larger = new Uint8Array(Math.max(this.data.length * 2, this.end + produced));
        larger.set(this.data.subarray(0, this.end));
        this.data = larger;
      }
      this.data.set(inflator.strm.output.subarray(0, produced), this.end);
      this.end += produced;
      if (produced < INFLATE_CHUNK) return;
    }
  }

  private need(bytes: number): void {
    if (this.pos + bytes > this.end) throw new Error('Incomplete ZRLE data');
  }

  private byte(): number {
    this.need(1);
    return this.data[this.pos++];
  }

  private pixel(): number {
    this.need(this.colours ? 2 : 3);
    const { data, pos } = this;
    if (this.colours) {
      this.pos = pos + 2;
      return this.colours[data[pos] | (data[pos + 1] << 8)];
    }
    this.pos = pos + 3;
    return (data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | OPAQUE) >>> 0;
  }

  private runLength(): number {
    let length = 1;
    let value: number;
    do {
      value = this.byte();
      length += value;
    } while (value === 255);
    return length;
  }

  private readPalette(size: number): void {
    for (let i = 0; i < size; i += 1) this.palette[i] = this.pixel();
  }

  private decodeTile(left: number, width: number, height: number, stride: number): void {
    const { strip, palette, colours } = this;
    const type = this.byte();

    if (type === 0) {
      const size = colours ? 2 : 3;
      this.need(width * height * size);
      const { data } = this;
      let { pos } = this;
      for (let row = 0; row < height; row += 1) {
        let at = row * stride + left;
        for (let column = 0; column < width; column += 1, pos += size) {
          strip[at++] = colours
            ? colours[data[pos] | (data[pos + 1] << 8)]
            : data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16) | OPAQUE;
        }
      }
      this.pos = pos;
    } else if (type === 1) {
      const colour = this.pixel();
      for (let row = 0; row < height; row += 1) {
        strip.fill(colour, row * stride + left, row * stride + left + width);
      }
    } else if (type <= 16) {
      this.readPalette(type);
      const bits = type <= 2 ? 1 : type <= 4 ? 2 : 4;
      const mask = (1 << bits) - 1;
      this.need(Math.ceil((width * bits) / 8) * height);
      const { data } = this;
      let { pos } = this;
      for (let row = 0; row < height; row += 1) {
        let at = row * stride + left;
        let shift = -1;
        let packed = 0;
        for (let column = 0; column < width; column += 1) {
          if (shift < 0) {
            packed = data[pos++];
            shift = 8 - bits;
          }
          strip[at++] = palette[(packed >> shift) & mask];
          shift -= bits;
        }
      }
      this.pos = pos;
    } else if (type === 128 || type >= 130) {
      const paletteSize = type - 128;
      this.readPalette(paletteSize);
      let row = 0;
      let column = 0;
      while (row < height) {
        let colour: number;
        let run = 1;
        if (paletteSize === 0) {
          colour = this.pixel();
          run = this.runLength();
        } else {
          let index = this.byte();
          if (index >= 128) {
            index -= 128;
            run = this.runLength();
          }
          if (index >= paletteSize) throw new Error('ZRLE palette index out of range');
          colour = palette[index];
        }
        if (run > (height - row) * width - column) throw new Error('ZRLE run is too long');
        while (run > 0) {
          const part = Math.min(run, width - column);
          const at = row * stride + left + column;
          strip.fill(colour, at, at + part);
          run -= part;
          column += part;
          if (column === width) {
            column = 0;
            row += 1;
          }
        }
      }
    } else {
      throw new Error(`Unknown ZRLE tile type: ${type}`);
    }
  }
}

/** The zlib state inside noVNC's own ZRLE decoder, or null if noVNC's internals changed. */
export function zrleInflator(rfb: object): NoVncInflator | null {
  const decoders = (rfb as { _decoders?: Record<number, unknown> })._decoders;
  const inflator = (decoders?.[ZRLE_ENCODING] as { _inflator?: NoVncInflator } | undefined)?._inflator;
  return inflator?.strm && typeof inflator.inflate === 'function' ? inflator : null;
}

/** Replace noVNC's ZRLE decoder. Must run before any data arrives; does nothing if noVNC's internals change. */
export function installFastZrle(rfb: object): boolean {
  const decoders = (rfb as { _decoders?: Record<number, unknown> })._decoders;
  const inflator = zrleInflator(rfb);
  if (!decoders || !inflator) return false;
  decoders[ZRLE_ENCODING] = new FastZrleDecoder(inflator);
  return true;
}