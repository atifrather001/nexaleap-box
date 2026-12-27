type FrameRequest = (sock: unknown, incremental: boolean, x: number, y: number, width: number, height: number) => void;

/** Internals of the locked noVNC 1.7 release. If they change, noVNC keeps its own request timing. */
interface RfbInternals {
  _framebufferUpdate?: () => boolean;
  _enabledContinuousUpdates?: boolean;
  _FBU?: { rects: number };
  _sock?: object;
  _fbWidth?: number;
  _fbHeight?: number;
}

interface RfbMessages {
  fbUpdateRequest?: FrameRequest;
}

/** Connections whose next request was already sent early, so noVNC's own one is dropped. */
const alreadyRequested = new WeakSet<object>();
const patchedMessages = new WeakSet<object>();

/**
 * noVNC asks for the next frame only once the current one has been received and
 * drawn, so every frame pays for a full round trip. Ask as soon as a frame starts
 * arriving, and keep one extra request in flight. Servers that merge requests
 * simply fall back to one, and the backlog can never exceed two frames.
 */
export function requestFramesEarly(rfb: object): boolean {
  const internals = rfb as RfbInternals;
  const messages = (rfb.constructor as unknown as { messages?: RfbMessages }).messages;
  const update = internals._framebufferUpdate;
  const originalRequest = messages?.fbUpdateRequest;
  const sock = internals._sock;
  if (!messages || !originalRequest || !update || !sock || !internals._FBU) return false;

  if (!patchedMessages.has(messages)) {
    patchedMessages.add(messages);
    messages.fbUpdateRequest = (target, incremental, x, y, width, height) => {
      if (incremental && alreadyRequested.delete(target as object)) return;
      originalRequest(target, incremental, x, y, width, height);
    };
  }

  let extraSent = false;
  let early: { width: number; height: number } | null = null;
  const request = (): void => {
    messages.fbUpdateRequest?.(sock, true, 0, 0, internals._fbWidth ?? 0, internals._fbHeight ?? 0);
  };

  internals._framebufferUpdate = () => {
    const starting = internals._FBU?.rects === 0;
    const finished = update.call(rfb);
    if (internals._enabledContinuousUpdates) return finished;

    if (starting && !finished && (internals._FBU?.rects ?? 0) > 0) {
      request();
      early = { width: internals._fbWidth ?? 0, height: internals._fbHeight ?? 0 };
    }
    if (finished) {
      if (!extraSent) {
        extraSent = true;
        request();
      }
      // After a resize the early request covered the old area, so let noVNC send its own.
      if (early && early.width === internals._fbWidth && early.height === internals._fbHeight) alreadyRequested.add(sock);
      early = null;
    }
    return finished;
  };
  return true;
}